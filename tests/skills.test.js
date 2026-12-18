// 必殺技・軍団編成・冒険の自動テスト。実行: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules');
const AI = require('../js/ai');
const C = require('../js/campaign');

const GRASS = Array.from({ length:8 }, () => Array(8).fill('grass'));
// 指定した駒だけを置いた対局（必殺ゲージは満タン）
function gameWith(pieces, opts = {}){
  const terrain = opts.terrain || GRASS;
  return {
    pieces: pieces.map(([type, owner, row, col, hp], id) => ({ ...R.makePiece(id, type, owner, row, col), ...(hp != null ? { hp } : {}) })),
    turn: opts.turn || 'player', ply:0, passes:0, gameOver:false, winner:null, endReason:null, terrain, warps:[],
    mines: opts.mines || [], heals:[], shields:[], craters:[],
    sp:{ player:R.SP_MAX, cpu:R.SP_MAX }, nextId:pieces.length,
  };
}
const hp = (g, id) => (g.pieces.find(p => p.id === id) || { hp:0 }).hp;
const alive = (g, id) => g.pieces.some(p => p.id === id);

test('必殺ゲージ：自分の手番を終えると+1、駒を倒されると+1、最大で止まる', () => {
  const g = R.createGame(() => 0.5, 'canyon');
  assert.deepEqual(g.sp, { player:0, cpu:0 });
  const slime = g.pieces.find(p => p.owner === 'player' && p.type === 'PAWN');
  R.applyMove(g, slime.id, slime.row - 1, slime.col);
  assert.equal(g.sp.player, 1);
  assert.equal(g.sp.cpu, 0);
  // 倒された側に+1
  const g2 = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['ROOK','player',4,0], ['PAWN','cpu',4,3]]);
  g2.sp = { player:0, cpu:0 };
  R.applyMove(g2, 2, 4, 3);
  assert.equal(g2.sp.cpu, 1);
  assert.equal(g2.sp.player, 1);
  for(let i = 0; i < 10; i++) R.gainSp(g2, 'player', 1);
  assert.equal(g2.sp.player, R.SP_MAX);
});

test('必殺技：ゲージが満タンでないと使えず、盤面も変わらない', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['FIGHTER','player',4,4], ['ROOK','cpu',3,4]]);
  g.sp.player = R.SP_MAX - 1;
  assert.equal(R.applySkill(g, 2, 3, 4), null);
  assert.equal(hp(g, 3), 3);
  assert.equal(g.turn, 'player');
});

test('必殺技：使うとゲージは0になり、その手番の+1もない。反撃は受けない', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['FIGHTER','player',4,4], ['QUEEN','cpu',3,4]]);
  const ev = R.applySkill(g, 2, 3, 4); // 百裂拳：3ダメージ
  assert.ok(ev && ev.skill);
  assert.equal(hp(g, 3), 2);
  assert.equal(hp(g, 2), 4); // 反撃なし
  assert.equal(g.sp.player, 0);
  assert.equal(g.turn, 'cpu');
});

test('必殺技：地形で軽減されない・シールドは1回防ぐ', () => {
  const t = GRASS.map(r => r.slice()); t[3][4] = 'forest';
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['FIGHTER','player',4,4], ['QUEEN','cpu',3,4], ['ROOK','cpu',4,5]], { terrain:t });
  g.pieces[4].shield = true;
  R.applySkill(g, 2, 3, 4);
  assert.equal(hp(g, 3), 2); // 森でも3ダメージ
  const g2 = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['ROOK','player',4,4], ['QUEEN','cpu',3,4], ['ROOK','cpu',4,5]]);
  g2.pieces[4].shield = true;
  const ev = R.applySkill(g2, 2, 4, 4); // 旋風斬り：周り8マスに2ダメージ
  assert.equal(hp(g2, 3), 3);
  assert.equal(hp(g2, 4), 3); // シールドで防いだ
  assert.equal(g2.pieces.find(p => p.id === 4).shield, false);
  assert.ok(ev.skill.hits.some(h => h.id === 4 && h.blocked));
});

test('必殺技：王を倒せば勝ち', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',3,4, 2], ['KNIGHT','player',5,5]]);
  R.applySkill(g, 2, 3, 4); // 爆弾投げ：桂馬跳びの位置に2ダメージ
  assert.equal(g.gameOver, true);
  assert.equal(g.winner, 'player');
});

test('必殺技：何も起きない使い方はできない（敵がいない・回復する味方がいない）', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['ROOK','player',4,4], ['ARCHER','player',5,0]]);
  assert.deepEqual(R.getSkillTargets(g.pieces[2], g), []);
  assert.deepEqual(R.getSkillTargets(g.pieces[0], g), []); // 全員満タン
  assert.deepEqual(R.getSkillTargets(g.pieces[3], g), []);
  g.pieces[0].hp = 3;
  const t = R.getSkillTargets(g.pieces[0], g);
  assert.equal(t.length, 1);
  R.applySkill(g, 0, 7, 4);
  assert.equal(hp(g, 0), 5); // 修復フィールド HP+2
});

test('必殺技：沼にはまった駒は使えない', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['FIGHTER','player',4,4], ['QUEEN','cpu',3,4]]);
  g.pieces[2].stuck = 1;
  assert.deepEqual(R.getSkillTargets(g.pieces[2], g), []);
  assert.equal(R.applySkill(g, 2, 3, 4), null);
});

test('必殺技：メテオは中心と周り8マスの敵に1ダメージ（味方は巻き込まない）', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['QUEEN','player',6,4], ['ROOK','cpu',3,3], ['ROOK','cpu',3,5], ['PAWN','player',4,4]]);
  const ev = R.applySkill(g, 2, 3, 4);
  assert.equal(hp(g, 3), 2);
  assert.equal(hp(g, 4), 2);
  assert.equal(hp(g, 5), 1);
  assert.equal(ev.skill.hits.length, 2);
  // 4マス先は届かない
  assert.ok(!R.getSkillTargets(g.pieces.find(p => p.id === 2), { ...g, turn:'player' }).some(t => t.row === 2));
});

test('必殺技：貫通突き・雨矢は間の駒に関係なく届く', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,0], ['BISHOP','player',6,1], ['PAWN','player',5,2], ['ROOK','cpu',4,3], ['ROOK','cpu',3,4]]);
  R.applySkill(g, 2, 5, 2);
  assert.equal(hp(g, 4), 1);
  assert.equal(hp(g, 5), 1); // 3マス目まで届く
  assert.equal(hp(g, 3), 1); // 味方のスライムは無傷
  const g2 = gameWith([['KING','player',7,7], ['KING','cpu',0,0], ['ARCHER','player',4,4], ['PAWN','player',3,4], ['ROOK','cpu',1,4], ['ROOK','cpu',4,0]]);
  R.applySkill(g2, 2, 4, 4);
  assert.equal(hp(g2, 4), 2);
  assert.equal(hp(g2, 5), 3); // 4マス先は届かない
});

test('必殺技：分裂は隣の空きマスにスライムを増やす（番号は重ならない）', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['PAWN','player',5,5]]);
  const ev = R.applySkill(g, 2, 4, 5);
  const baby = g.pieces.find(p => p.id === ev.skill.spawn.id);
  assert.equal(baby.type, 'PAWN');
  assert.equal(baby.owner, 'player');
  assert.deepEqual([baby.row, baby.col], [4, 5]);
  assert.equal(new Set(g.pieces.map(p => p.id)).size, g.pieces.length);
});

test('必殺技：急降下は3マス以内に着地して周りの敵に1ダメージ。着地したマスの隠し地雷は爆発する', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['WYVERN','player',6,0], ['ROOK','cpu',2,1]]);
  const ev = R.applySkill(g, 2, 3, 1);
  assert.deepEqual([g.pieces.find(p => p.id === 2).row, g.pieces.find(p => p.id === 2).col], [3, 1]);
  assert.equal(hp(g, 3), 2);
  assert.ok(ev.attackerMoved);
  const g2 = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['WYVERN','player',6,0, 2], ['ROOK','cpu',2,1]], { mines:[{ row:3, col:1 }] });
  R.applySkill(g2, 2, 3, 1);
  assert.equal(alive(g2, 2), false); // 地雷で倒れた
  assert.equal(hp(g2, 3), 3);        // 攻撃は起きない
  // 川には着地できない
  const t = GRASS.map(r => r.slice()); t[3][1] = 'river';
  const g3 = gameWith([['KING','player',7,4], ['KING','cpu',0,4], ['WYVERN','player',6,0], ['ROOK','cpu',2,1]], { terrain:t });
  assert.ok(!R.getSkillTargets(g3.pieces[2], g3).some(x => x.row === 3 && x.col === 1));
});

test('必殺技：使ったあとの盤面を1手戻すために cloneGame がゲージも写す', () => {
  const g = gameWith([['KING','player',7,4], ['KING','cpu',0,4]]);
  const c = R.cloneGame(g);
  c.sp.player = 0;
  assert.equal(g.sp.player, R.SP_MAX);
});

test('CPU：ゲージが満タンなら必殺技も候補に入れ、王を倒せる技を選ぶ', () => {
  const g = gameWith([['KING','cpu',0,4], ['KING','player',7,7], ['ARCHER','cpu',0,0], ['PAWN','player',2,0]], { turn:'cpu' });
  assert.ok(AI.allMoves(g).some(m => m.skill));
  g.sp.cpu = R.SP_MAX - 1;
  assert.ok(!AI.allMoves(g).some(m => m.skill));
  const g2 = gameWith([['KING','cpu',0,4], ['KING','player',3,4, 1], ['QUEEN','cpu',0,0]], { turn:'cpu' });
  const m2 = AI.chooseMove(g2, 'normal', () => 0);
  const c = R.cloneGame(g2);
  if(m2.skill) R.applySkill(c, m2.pieceId, m2.row, m2.col); else R.applyMove(c, m2.pieceId, m2.row, m2.col);
  assert.equal(c.winner, 'cpu');
});

test('軍団編成：王は1体必須、王とスライム以外は1体まで、スライムは8体まで、予算を超えない', () => {
  assert.equal(R.armyProblem(['KING', 'PAWN'], 16), null);
  assert.ok(R.armyProblem(['PAWN'], 16));
  assert.ok(R.armyProblem(['KING', 'KING'], 16));
  assert.ok(R.armyProblem(['KING', 'ROOK', 'ROOK'], 16));
  assert.ok(R.armyProblem(['KING'].concat(Array(9).fill('PAWN')), 16));
  const just = ['KING', 'QUEEN', 'ROOK', 'FIGHTER', 'WYVERN', 'PAWN', 'PAWN']; // 5+3+3+3+1+1 = 16
  assert.equal(R.armyCost(just), 16);
  assert.equal(R.armyProblem(just, 16), null);
  assert.ok(R.armyProblem(just.concat(['PAWN']), 16)); // 17 は予算オーバー
  assert.equal(R.armyProblem(R.CLASSIC_ARMY), null); // 予算を見なければクラシックもOK
});

test('軍団編成：ランダムな軍団はいつも正しく、予算と使える駒を守る', () => {
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for(let i = 0; i < 200; i++){
    const budget = 8 + (i % 12);
    const allowed = i % 2 ? C.START_UNLOCKED : null;
    const a = R.randomArmy(budget, rng, allowed, 3);
    assert.equal(R.armyProblem(a, budget), null);
    if(allowed) assert.ok(a.every(t => allowed.includes(t)));
  }
});

test('軍団編成：決まった列に並ぶ（スライム以外は奥の列、スライムは手前の列に中央から）', () => {
  const g = R.createGame(() => 0.3, 'canyon', { armies:{ player:['KING', 'ARCHER', 'PAWN', 'PAWN', 'PAWN'], cpu:['KING', 'QUEEN', 'PAWN'] } });
  const pl = g.pieces.filter(p => p.owner === 'player');
  assert.equal(pl.length, 5);
  assert.deepEqual(pl.filter(p => p.type === 'PAWN').map(p => p.col).sort(), [2, 3, 4]);
  assert.ok(pl.filter(p => p.type === 'PAWN').every(p => p.row === 6));
  const king = pl.find(p => p.type === 'KING'), archer = pl.find(p => p.type === 'ARCHER');
  assert.deepEqual([king.row, king.col], [7, R.BACK_ROW.indexOf('KING')]);
  assert.deepEqual([archer.row, archer.col], [7, R.BACK_ROW.indexOf('ARCHER')]);
  const cp = g.pieces.filter(p => p.owner === 'cpu');
  assert.equal(cp.length, 3);
  assert.equal(new Set(g.pieces.map(p => p.id)).size, g.pieces.length);
  assert.equal(g.nextId, g.pieces.length);
  // 軍団を渡さなければクラシック（全16体ずつ）
  assert.equal(R.createGame(() => 0.3, 'canyon').pieces.length, 32);
});

test('冒険：6章。敵の軍団はどれも正しい。クリアで仲間と軍資金が増える', () => {
  assert.equal(C.CHAPTERS.length, 6);
  for(const ch of C.CHAPTERS){
    assert.ok(R.FIELDS[ch.field], ch.title);
    assert.ok(AI.LEVELS[ch.level], ch.title);
    assert.equal(R.armyProblem(ch.enemy), null, ch.title);
  }
  const s0 = C.stateAfter(0), s3 = C.stateAfter(3), s6 = C.stateAfter(6);
  assert.equal(s0.budget, C.START_BUDGET);
  assert.ok(!s0.unlocked.includes('QUEEN'));
  assert.ok(s3.unlocked.includes('QUEEN') && s3.unlocked.includes('WYVERN') && s3.unlocked.includes('FIGHTER'));
  assert.ok(s6.budget > s3.budget && s3.budget > s0.budget);
  // 最初の予算と駒で、正しい軍団が組める
  assert.equal(R.armyProblem(R.randomArmy(s0.budget, () => 0.5, s0.unlocked, 4), s0.budget), null);
});
