// ルールの自動テスト。実行: npm test（または node --test tests/）
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules');

// テスト用の固定地形（8x8）。旧6x6の地形を左上に置き、残りは草地。
// 森(0,1)(0,4)(5,1)(5,4)／岩場(1,2)(1,3)(4,2)(4,3)／川(2,0)(3,0)(2,5)(3,5)
const TEST_TERRAIN = (() => {
  const t = Array.from({ length:8 }, () => Array(8).fill('grass'));
  for(const [r,c] of [[0,1],[0,4],[5,1],[5,4]]) t[r][c] = 'forest';
  for(const [r,c] of [[1,2],[1,3],[4,2],[4,3]]) t[r][c] = 'rock';
  for(const [r,c] of [[2,0],[3,0],[2,5],[3,5]]) t[r][c] = 'river';
  return t;
})();
// 指定した駒だけを置いた対局を作る
function gameWith(pieces, turn = 'player'){
  return {
    pieces: pieces.map(([type, owner, row, col, hp], id) => ({ ...R.makePiece(id, type, owner, row, col), ...(hp != null ? { hp } : {}) })),
    turn, ply:0, passes:0, gameOver:false, winner:null, endReason:null, terrain:TEST_TERRAIN, mines:[], heals:[], shields:[], craters:[],
  };
}
const squares = (moves) => moves.map(m => `${m.row},${m.col}${m.attack ? 'x' : ''}`).sort();

test('初期配置：8x8・各陣営16駒、王は1つずつ、新駒の弓兵とワイバーンが1体ずつ', () => {
  assert.equal(R.BOARD_SIZE, 8);
  const g = R.createGame();
  assert.equal(g.pieces.length, 32);
  for(const side of ['player', 'cpu']){
    const mine = g.pieces.filter(p => p.owner === side);
    assert.equal(mine.length, 16);
    assert.equal(mine.filter(p => p.type === 'ARCHER').length, 1);
    assert.equal(mine.filter(p => p.type === 'WYVERN').length, 1);
    assert.equal(mine.filter(p => p.type === 'PAWN').length, 8);
    assert.equal(mine.filter(p => p.type === 'KING').length, 1);
  }
  assert.equal(g.turn, 'player');
});

test('ステージ：6種類、どれも 8x8 で上下対称か点対称（両陣営が公平）。陣地の行（0〜1・6〜7）は草地か森だけ', () => {
  assert.equal(R.FIELD_KEYS.length, 6);
  for(const k of R.FIELD_KEYS){
    const m = R.FIELDS[k].map;
    assert.equal(m.length, 8);
    assert.ok(m.every(row => row.length === 8 && row.every(t => t in R.TERRAIN_LABEL)), k);
    const mirror = JSON.stringify(m) === JSON.stringify([...m].reverse());
    const point = m.every((row, r) => row.every((t, c) => t === m[7-r][7-c]));
    assert.ok(mirror || point, k);
    for(const r of [0,1,6,7]) assert.ok(m[r].every(t => t === 'grass' || t === 'forest'), k);
  }
});

test('フィールド：対局ごとにランダムに選ばれ、対局の地形になる', () => {
  const seen = new Set();
  for(let i=0; i<200; i++){
    const g = R.createGame();
    assert.ok(R.FIELD_KEYS.includes(g.field));
    assert.equal(g.terrain, R.FIELDS[g.field].map);
    seen.add(g.field);
  }
  assert.equal(seen.size, 6);
  assert.equal(R.createGame(null, 'marsh').field, 'marsh');
});

test('川：スライム以外は入れない。スライド駒は川の手前で止まる', () => {
  const g = gameWith([['ROOK','player',4,0], ['PAWN','player',4,5], ['KING','player',5,3], ['KING','cpu',0,3]]);
  const rook = g.pieces[0];
  const rookMoves = R.getLegalMoves(rook, g.pieces, g.terrain);
  assert.ok(!rookMoves.some(m => TEST_TERRAIN[m.row][m.col] === 'river'));
  assert.ok(!rookMoves.some(m => m.col === 0 && m.row < 4)); // 川(3,0)の先にも進めない
  const pawn = g.pieces[1];
  assert.ok(R.getLegalMoves(pawn, g.pieces, g.terrain).some(m => m.row===3 && m.col===5)); // スライムは川マスへ進める
});

test('川：スライム以外の跳ぶ駒・王も川マスには入れない', () => {
  const g = gameWith([['KNIGHT','player',4,2], ['KING','player',4,1], ['KING','cpu',0,3]]);
  for(const p of g.pieces.filter(p => p.owner === 'player')){
    assert.ok(!R.getLegalMoves(p, g.pieces, g.terrain).some(m => TEST_TERRAIN[m.row][m.col] === 'river'), p.type);
  }
});

test('岩場：スライド駒は岩場で止まる（通過できない）', () => {
  const g = gameWith([['ROOK','player',4,5], ['KING','player',5,0], ['KING','cpu',0,0]]);
  const moves = R.getLegalMoves(g.pieces[0], g.pieces, g.terrain);
  assert.ok(moves.some(m => m.row===4 && m.col===3));   // 岩場には入れる
  assert.ok(!moves.some(m => m.row===4 && m.col===2));  // その先の岩場には進めない
  assert.ok(!moves.some(m => m.row===4 && m.col===1));
});

test('森：被ダメージ-1、ただし最低1', () => {
  const inForest = R.makePiece(0, 'ROOK', 'player', 5, 1);
  const onGrass = R.makePiece(1, 'ROOK', 'player', 5, 0);
  assert.equal(R.damageTo(inForest, 2, TEST_TERRAIN), 1);
  assert.equal(R.damageTo(inForest, 1, TEST_TERRAIN), 1);
  assert.equal(R.damageTo(onGrass, 2, TEST_TERRAIN), 2);
});

test('戦闘：防御側が生き残ると反撃し、両者その場にとどまる', () => {
  const g = gameWith([['ROOK','player',3,2], ['QUEEN','cpu',2,2], ['KING','player',5,5], ['KING','cpu',0,5]]);
  const ev = R.applyMove(g, 0, 2, 2);
  const rook = g.pieces.find(p => p.id === 0), queen = g.pieces.find(p => p.id === 1);
  assert.equal(queen.hp, 3);         // 5 - 2
  assert.equal(rook.hp, 1);          // 3 - 2（反撃）
  assert.deepEqual([rook.row, rook.col], [3, 2]);
  assert.equal(ev.attackerMoved, false);
  assert.equal(g.turn, 'cpu');
});

test('戦闘：防御側を倒すと攻撃側がそのマスへ進む', () => {
  const g = gameWith([['ROOK','player',3,2], ['PAWN','cpu',2,2], ['KING','player',5,5], ['KING','cpu',0,5]]);
  const ev = R.applyMove(g, 0, 2, 2);
  assert.equal(g.pieces.length, 3);
  assert.deepEqual([g.pieces[0].row, g.pieces[0].col], [2, 2]);
  assert.equal(ev.defeated.id, 1);
});

test('戦闘：反撃で攻撃側が倒れることがある', () => {
  const g = gameWith([['PAWN','player',3,2], ['QUEEN','cpu',2,2], ['KING','player',5,5], ['KING','cpu',0,5]]);
  const ev = R.applyMove(g, 0, 2, 2);
  assert.equal(ev.defeated.id, 0);
  assert.ok(!g.pieces.some(p => p.id === 0));
  assert.equal(g.pieces.find(p => p.id === 1).hp, 4);
});

test('勝敗：王を倒した側の勝ち（手番は進まない）', () => {
  const g = gameWith([['ROOK','player',3,2], ['KING','cpu',2,2,1], ['KING','player',5,5]]);
  R.applyMove(g, 0, 2, 2);
  assert.equal(g.gameOver, true);
  assert.equal(g.winner, 'player');
  assert.equal(g.endReason, 'king');
});

test('勝敗：反撃で自分の王が倒れたら負け', () => {
  const g = gameWith([['KING','player',3,2,1], ['QUEEN','cpu',2,2], ['KING','cpu',0,5]]);
  R.applyMove(g, 0, 2, 2);
  assert.equal(g.winner, 'cpu');
});

test('進化：最奥列に着いたスライムは進化してHP全快', () => {
  const g = gameWith([['PAWN','player',1,0], ['KING','player',5,5], ['KING','cpu',0,5]]);
  const ev = R.applyMove(g, 0, 0, 0);
  assert.equal(ev.promoted, true);
  assert.equal(g.pieces[0].type, R.PROMOTE_TO);
  assert.equal(g.pieces[0].hp, R.PIECE_TYPES[R.PROMOTE_TO].hp);
});

test('進化：CPUのスライムは行7で進化。攻撃で最奥列に入っても進化する', () => {
  const g = gameWith([['PAWN','cpu',6,0], ['PAWN','player',7,0], ['KING','player',5,5], ['KING','cpu',0,5]], 'cpu');
  const ev = R.applyMove(g, 0, 7, 0);
  assert.equal(ev.defeated.id, 1);
  assert.equal(ev.promoted, true);
});

test('進化：最奥列でなければ進化しない', () => {
  const g = gameWith([['PAWN','player',2,0], ['KING','player',5,5], ['KING','cpu',0,5]]);
  assert.equal(R.applyMove(g, 0, 1, 0).promoted, false);
  assert.equal(g.pieces[0].type, 'PAWN');
});

test('手数上限：各陣営の上限手数に達したら引き分け', () => {
  const g = gameWith([['KING','player',5,5], ['KING','cpu',0,0]]);
  g.ply = R.MAX_PLIES - 1;
  R.applyMove(g, 0, 5, 4);
  assert.equal(g.gameOver, true);
  assert.equal(g.winner, null);
  assert.equal(g.endReason, 'turnLimit');
});

test('スライム：周囲8方向に1マス動けて、どの方向の敵も攻撃できる（将棋の王将と同じ）', () => {
  const g = gameWith([['PAWN','player',6,6], ['PAWN','cpu',7,7], ['PAWN','player',5,6], ['KING','player',7,0], ['KING','cpu',0,0]]);
  assert.deepEqual(squares(R.getLegalMoves(g.pieces[0], g.pieces, g.terrain)),
    ['5,5','5,7','6,5','6,7','7,5','7,6','7,7x'].sort());
});

test('パス：動かせる駒がない側は手番を渡す。両陣営とも動けなければ引き分け', () => {
  // 隅のゴブリンの跳び先が両方とも川（入れない）＝動ける手がない状態を作る
  const g = gameWith([['KNIGHT','player',0,0], ['KING','cpu',4,7]]);
  g.terrain = TEST_TERRAIN.map(r => r.slice());
  g.terrain[1][2] = 'river'; g.terrain[2][1] = 'river';
  assert.equal(R.hasAnyLegalMove(g.pieces, 'player', g.terrain), false);
  assert.equal(R.hasAnyLegalMove(g.pieces, 'cpu', g.terrain), true);
  R.passTurn(g);
  assert.equal(g.turn, 'cpu');
  assert.equal(g.gameOver, false);
  R.passTurn(g);
  assert.equal(g.gameOver, true);
  assert.equal(g.endReason, 'stalemate');
});

test('パス：間に普通の手が入れば連続パスの数え直し', () => {
  const g = gameWith([['KING','player',5,5], ['KING','cpu',0,0]]);
  R.passTurn(g);
  R.applyMove(g, 1, 0, 1);
  R.passTurn(g);
  assert.equal(g.gameOver, false);
});

test('cloneGame：複製を変えても元の対局は変わらない', () => {
  const g = R.createGame();
  const c = R.cloneGame(g);
  c.pieces[0].hp = 0;
  c.pieces[0].row = 3;
  assert.notEqual(g.pieces[0].hp, 0);
  assert.equal(g.pieces[0].row, 0);
});

// ---- 地雷 ----
function seqRng(){ let x = 0.123; return () => (x = (x * 9301 + 0.49297) % 1); }

test('地雷：各陣営のエリアに決まった数ずつ、開始時に駒がいない川以外のマスに置かれる', () => {
  for(let k=0; k<30; k++){
    const g = R.createGame();
    assert.equal(g.mines.length, R.MINES_PER_HALF * 2);
    assert.equal(g.mines.filter(m => m.row < 4).length, R.MINES_PER_HALF);
    assert.equal(g.mines.filter(m => m.row >= 4).length, R.MINES_PER_HALF);
    for(const m of g.mines){
      assert.notEqual(g.terrain[m.row][m.col], 'river');
      assert.equal(R.pieceAt(g.pieces, m.row, m.col), null);
    }
    assert.equal(new Set(g.mines.map(m => m.row+','+m.col)).size, g.mines.length); // 重複なし
  }
});

test('地雷：同じ乱数なら同じ配置、毎回の対局では配置が変わる', () => {
  const a = R.createGame(seqRng()), b = R.createGame(seqRng());
  assert.deepEqual(a.mines, b.mines);
  const layouts = new Set(Array.from({ length:20 }, () => JSON.stringify(R.createGame().mines)));
  assert.ok(layouts.size > 1);
});

test('地雷：止まったマスで爆発して2ダメージ、地雷は消えて跡が残る', () => {
  const g = gameWith([['ROOK','player',4,4], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g.mines = [{ row:2, col:4 }];
  const ev = R.applyMove(g, 0, 2, 4);
  assert.deepEqual(ev.mine, { row:2, col:4, damage:2, killed:false });
  assert.equal(g.pieces[0].hp, 1);
  assert.deepEqual([g.pieces[0].row, g.pieces[0].col], [2, 4]);
  assert.deepEqual(g.mines, []);
  assert.deepEqual(g.craters, [{ row:2, col:4 }]);
  assert.equal(g.turn, 'cpu');
});

test('地雷：森でも軽減されない', () => {
  const g = gameWith([['QUEEN','player',4,1], ['KING','player',5,5], ['KING','cpu',0,5]]);
  g.mines = [{ row:5, col:1 }]; // (5,1) は森
  R.applyMove(g, 0, 5, 1);
  assert.equal(g.pieces[0].hp, 3);
});

test('地雷：スライドで通り過ぎただけでは爆発しない', () => {
  const g = gameWith([['ROOK','player',4,4], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g.mines = [{ row:3, col:4 }];
  const ev = R.applyMove(g, 0, 2, 4);
  assert.equal(ev.mine, null);
  assert.equal(g.pieces[0].hp, 3);
  assert.equal(g.mines.length, 1);
});

test('地雷：HPが尽きたら撃破。王なら負け', () => {
  const g = gameWith([['KNIGHT','player',4,2], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g.mines = [{ row:2, col:3 }];
  const ev = R.applyMove(g, 0, 2, 3);
  assert.equal(ev.mine.killed, true);
  assert.equal(ev.defeated.id, 0);
  assert.equal(g.pieces.length, 2);

  const g2 = gameWith([['KING','player',3,3,2], ['KING','cpu',0,0]]);
  g2.mines = [{ row:2, col:3 }];
  R.applyMove(g2, 0, 2, 3);
  assert.equal(g2.gameOver, true);
  assert.equal(g2.winner, 'cpu');
});

test('地雷：CPU の駒も踏めば爆発する', () => {
  const g = gameWith([['ROOK','cpu',1,4], ['KING','player',5,0], ['KING','cpu',0,0]], 'cpu');
  g.mines = [{ row:3, col:4 }];
  R.applyMove(g, 0, 3, 4);
  assert.equal(g.pieces[0].hp, 1);
});

test('cloneGame：地雷・爆発跡も複製され、元の対局に影響しない', () => {
  const g = R.createGame(seqRng());
  const c = R.cloneGame(g);
  c.mines.pop(); c.craters.push({ row:0, col:0 });
  assert.equal(g.mines.length, R.MINES_PER_HALF * 2);
  assert.equal(g.craters.length, 0);
});

// ---- 回復アイテム ----
test('回復：各エリアに1個ずつ、地雷と重ならず、駒のいない川以外のマス', () => {
  for(let k=0; k<30; k++){
    const g = R.createGame();
    assert.equal(g.heals.length, R.HEALS_PER_HALF * 2);
    assert.equal(g.heals.filter(h => h.row < 4).length, R.HEALS_PER_HALF);
    const mineKeys = new Set(g.mines.map(m => m.row+','+m.col));
    for(const h of g.heals){
      assert.ok(!mineKeys.has(h.row+','+h.col));
      assert.notEqual(g.terrain[h.row][h.col], 'river');
      assert.equal(R.pieceAt(g.pieces, h.row, h.col), null);
    }
  }
});

test('回復：止まると2回復して消える。最大HPは超えない', () => {
  const g = gameWith([['ROOK','player',4,4,1], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g.heals = [{ row:2, col:4 }];
  const ev = R.applyMove(g, 0, 2, 4);
  assert.deepEqual(ev.heal, { row:2, col:4, amount:2 });
  assert.equal(g.pieces[0].hp, 3);
  assert.deepEqual(g.heals, []);

  const g2 = gameWith([['ROOK','player',4,4,2], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g2.heals = [{ row:2, col:4 }];
  assert.equal(R.applyMove(g2, 0, 2, 4).heal.amount, 1);
  assert.equal(g2.pieces[0].hp, 3);
});

test('回復：通り過ぎるだけでは拾わない。HP満タンでも止まれば消費される', () => {
  const g = gameWith([['ROOK','player',4,4], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g.heals = [{ row:3, col:4 }];
  assert.equal(R.applyMove(g, 0, 2, 4).heal, null);
  assert.equal(g.heals.length, 1);
  const g2 = gameWith([['ROOK','player',4,4], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g2.heals = [{ row:3, col:4 }];
  assert.equal(R.applyMove(g2, 0, 3, 4).heal.amount, 0);
  assert.equal(g2.heals.length, 0);
});

// ---- シールドアイテム ----
test('シールド：各エリアに1個ずつ、地雷・回復と重ならない', () => {
  for(let k=0; k<30; k++){
    const g = R.createGame();
    assert.equal(g.shields.length, R.SHIELDS_PER_HALF * 2);
    const keys = [...g.mines, ...g.heals, ...g.shields].map(m => m.row+','+m.col);
    assert.equal(new Set(keys).size, keys.length);
  }
});

test('シールド：拾うと駒がシールドを持つ（重ねて持てない）', () => {
  const g = gameWith([['ROOK','player',4,4], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g.shields = [{ row:2, col:4 }];
  const ev = R.applyMove(g, 0, 2, 4);
  assert.deepEqual(ev.shieldGot, { row:2, col:4, already:false });
  assert.equal(g.pieces[0].shield, true);
  assert.deepEqual(g.shields, []);
});

test('シールド：攻撃を1回だけ防ぎ、防いだ後は消える。生き残ったので反撃もする', () => {
  const g = gameWith([['QUEEN','cpu',2,2], ['ROOK','player',3,2], ['KING','player',5,5], ['KING','cpu',0,5]], 'cpu');
  g.pieces[1].shield = true;
  const ev = R.applyMove(g, 0, 3, 2);
  assert.equal(ev.defenderBlocked, true);
  assert.equal(ev.dmgToDefender, 0);
  const rook = g.pieces.find(p => p.id === 1), queen = g.pieces.find(p => p.id === 0);
  assert.equal(rook.hp, 3);
  assert.equal(rook.shield, false);
  assert.equal(queen.hp, 3); // 反撃 2
  // 2回目は防げない
  g.turn = 'cpu';
  R.applyMove(g, 0, 3, 2);
  assert.equal(rook.hp, 1);
});

test('シールド：反撃のダメージも防ぐ', () => {
  const g = gameWith([['ROOK','player',3,2], ['QUEEN','cpu',2,2], ['KING','player',5,5], ['KING','cpu',0,5]]);
  g.pieces[0].shield = true;
  const ev = R.applyMove(g, 0, 2, 2);
  assert.equal(ev.attackerBlocked, true);
  assert.equal(g.pieces[0].hp, 3);
  assert.equal(g.pieces[0].shield, false);
});

test('シールド：地雷は防げない', () => {
  const g = gameWith([['ROOK','player',4,4], ['KING','player',5,0], ['KING','cpu',0,0]]);
  g.pieces[0].shield = true;
  g.mines = [{ row:2, col:4 }];
  R.applyMove(g, 0, 2, 4);
  assert.equal(g.pieces[0].hp, 1);
  assert.equal(g.pieces[0].shield, true);
});

test('シールド：王のシールドで王の撃破を1回防ぐ', () => {
  const g = gameWith([['ROOK','cpu',2,2], ['KING','player',3,2,1], ['KING','cpu',0,5]], 'cpu');
  g.pieces[1].shield = true;
  R.applyMove(g, 0, 3, 2);
  assert.equal(g.gameOver, false);
  assert.equal(g.pieces.find(p => p.id === 1).hp, 1);
});

test('隠し仕掛け：各エリアで左右どちらかに偏らない（差は最大1）', () => {
  for(let k=0; k<50; k++){
    const g = R.createGame();
    for(const top of [true, false]){
      const items = [...g.mines, ...g.heals, ...g.shields].filter(m => (m.row < 4) === top);
      const left = items.filter(m => m.col < 4).length;
      assert.ok(Math.abs(left - (items.length - left)) <= 1);
    }
  }
});

// ---- 沼 ----
test('沼：上にいる駒の与えるダメージ-1（最低1）。反撃にも効く', () => {
  const t = TEST_TERRAIN.map(r => r.slice()); t[3][6] = 'swamp';
  const g = gameWith([['ROOK','player',3,6], ['QUEEN','cpu',2,6], ['KING','player',7,7], ['KING','cpu',0,7]]);
  g.terrain = t;
  const ev = R.applyMove(g, 0, 2, 6);
  assert.equal(ev.dmgToDefender, 1);  // 戦士ATK2 → 沼で1
  assert.equal(ev.dmgToAttacker, 2);  // 大魔法使いは草地から反撃
  const g2 = gameWith([['QUEEN','cpu',2,6], ['ROOK','player',3,6], ['KING','player',7,7], ['KING','cpu',0,7]], 'cpu');
  g2.terrain = t;
  const ev2 = R.applyMove(g2, 0, 3, 6);
  assert.equal(ev2.dmgToAttacker, 1); // 沼の上の戦士の反撃も-1
  assert.equal(R.attackDamage(R.makePiece(9,'PAWN','player',3,6), R.makePiece(8,'PAWN','cpu',2,6), t), 1); // 最低1
});

// ---- 弓兵 ----
test('弓兵：縦横1マスに移動、縦横ちょうど2マス先の敵を射撃（間の駒は関係なし）', () => {
  const g = gameWith([['ARCHER','player',5,6], ['PAWN','cpu',3,6], ['PAWN','player',4,6], ['PAWN','cpu',5,7], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ms = R.getLegalMoves(g.pieces[0], g.pieces, g.terrain);
  assert.deepEqual(squares(ms), ['3,6x','5,5','6,6']); // (4,6)は味方、(5,7)は隣の敵＝攻撃できない
  assert.ok(ms.find(m => m.row===3).ranged);
});

test('弓兵：射撃は反撃を受けず、倒しても動かない', () => {
  const g = gameWith([['ARCHER','player',5,6], ['QUEEN','cpu',3,6], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev = R.applyMove(g, 0, 3, 6);
  assert.equal(ev.ranged, true);
  assert.equal(ev.dmgToAttacker, 0);
  assert.equal(g.pieces[0].hp, 2);
  assert.equal(g.pieces.find(p => p.id === 1).hp, 4);
  const g2 = gameWith([['ARCHER','player',5,6], ['PAWN','cpu',3,6], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev2 = R.applyMove(g2, 0, 3, 6);
  assert.equal(ev2.defeated.id, 1);
  assert.deepEqual([g2.pieces[0].row, g2.pieces[0].col], [5, 6]);
  assert.equal(g2.turn, 'cpu');
});

test('弓兵：射撃で王を倒せば勝ち', () => {
  const g = gameWith([['ARCHER','player',5,6], ['KING','cpu',5,4,1], ['KING','player',7,7]]);
  R.applyMove(g, 0, 5, 4);
  assert.equal(g.winner, 'player');
});

// ---- ワイバーン ----
test('ワイバーン：8方向に1〜2マス、駒や岩場を飛び越える。川には着地できない', () => {
  // (3,2)から：上下左右斜めに1〜2マス。(2,2)の駒・(4,2)の岩場は飛び越え、川(2,0)(3,0)には降りない
  const g = gameWith([['WYVERN','player',3,2], ['PAWN','player',2,2], ['PAWN','cpu',1,2], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const got = squares(R.getLegalMoves(g.pieces[0], g.pieces, g.terrain));
  assert.deepEqual(got, ['1,0','1,2x','1,4','2,1','2,3','3,1','3,3','3,4','4,1','4,2','4,3','5,0','5,2','5,4'].sort());
});

test('ワイバーン：攻撃は通常どおり（反撃あり）', () => {
  const g = gameWith([['WYVERN','player',3,6], ['QUEEN','cpu',1,6], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev = R.applyMove(g, 0, 1, 6);
  assert.equal(ev.dmgToDefender, 2);
  assert.equal(ev.dmgToAttacker, 2);
  assert.equal(g.pieces[0].hp, 1);
});

test('ステージ：6つとも地形の並びが違い、それぞれ別の仕掛けがある', () => {
  const maps = R.FIELD_KEYS.map(k => JSON.stringify(R.FIELDS[k].map));
  assert.equal(new Set(maps).size, 6);
  const count = (k, t) => R.FIELDS[k].map.flat().filter(x => x === t).length;
  const special = { canyon:'river', fortress:'lava', ruins:'warp', ice:'ice', marsh:'swamp', temple:'spring' };
  for(const [k, t] of Object.entries(special)){
    assert.ok(count(k, t) >= 4, k);
    for(const [k2, t2] of Object.entries(special)) if(k2 !== k) assert.equal(count(k, t2), 0, k + 'に' + t2);
  }
  // ワープ魔法陣の組は、どれも魔法陣のマス同士
  for(const [a, b] of R.FIELDS.ruins.warps){
    assert.equal(R.FIELDS.ruins.map[a[0]][a[1]], 'warp');
    assert.equal(R.FIELDS.ruins.map[b[0]][b[1]], 'warp');
  }
});

test('隠し仕掛けは川・溶岩・魔法陣・氷・泉のマスには置かれない', () => {
  for(const k of R.FIELD_KEYS) for(let i=0; i<20; i++){
    const g = R.createGame(null, k);
    for(const m of [...g.mines, ...g.heals, ...g.shields]) assert.ok(!R.NO_HIDDEN_ON.includes(g.terrain[m.row][m.col]), k);
  }
});

// ---- ステージの仕掛け ----
function stage(key, pieces, turn){ const g = gameWith(pieces, turn); g.terrain = R.FIELDS[key].map; g.warps = R.FIELDS[key].warps || []; return g; }

test('溶岩：止まると1ダメージ（森の軽減なし）、通過は平気、シールドで防げる', () => {
  // 火山の要塞：溶岩(3,0)。戦士(6,0)→(3,0)
  const g = stage('fortress', [['ROOK','player',6,0], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev = R.applyMove(g, 0, 3, 0);
  assert.equal(ev.lava.damage, 1);
  assert.equal(g.pieces[0].hp, 2);
  const g2 = stage('fortress', [['ROOK','player',6,0], ['KING','player',7,7], ['KING','cpu',0,7]]);
  R.applyMove(g2, 0, 2, 0); // (3,0)(4,0)の溶岩を通過して(2,0)へ
  assert.equal(g2.pieces[0].hp, 3);
  const g3 = stage('fortress', [['ROOK','player',6,0], ['KING','player',7,7], ['KING','cpu',0,7]]);
  g3.pieces[0].shield = true;
  const ev3 = R.applyMove(g3, 0, 3, 0);
  assert.equal(ev3.lava.blocked, true);
  assert.equal(g3.pieces[0].hp, 3);
  assert.equal(g3.pieces[0].shield, false);
});

test('溶岩：HP1の駒は倒れる。王なら負け', () => {
  const g = stage('fortress', [['KING','player',4,1,1], ['KING','cpu',0,7]]);
  R.applyMove(g, 0, 3, 0);
  assert.equal(g.winner, 'cpu');
});

test('ワープ：魔法陣に止まると対の魔法陣へ移動。移動先に駒がいれば移動しない', () => {
  const g = stage('ruins', [['ROOK','player',6,1], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev = R.applyMove(g, 0, 5, 1);
  assert.deepEqual(ev.warp.to, { row:2, col:6 });
  assert.deepEqual([g.pieces[0].row, g.pieces[0].col], [2, 6]);
  assert.deepEqual(ev.end, { row:2, col:6 });
  const g2 = stage('ruins', [['ROOK','player',6,1], ['PAWN','cpu',2,6], ['KING','player',7,7], ['KING','cpu',0,7]]);
  assert.equal(R.applyMove(g2, 0, 5, 1).warp, null);
  assert.deepEqual([g2.pieces[0].row, g2.pieces[0].col], [5, 1]);
});

test('氷：止まると同じ向きにもう1マス滑る。先がふさがっていれば滑らない', () => {
  const g = stage('ice', [['ROOK','player',6,3], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev = R.applyMove(g, 0, 4, 3); // (4,3)氷 → (3,3)へ滑る
  assert.deepEqual(ev.slide.to, { row:3, col:3 });
  assert.deepEqual([g.pieces[0].row, g.pieces[0].col], [3, 3]);
  const g2 = stage('ice', [['ROOK','player',6,3], ['PAWN','player',3,3], ['KING','player',7,7], ['KING','cpu',0,7]]);
  assert.equal(R.applyMove(g2, 0, 4, 3).slide, null);
  assert.deepEqual([g2.pieces[0].row, g2.pieces[0].col], [4, 3]);
});

test('沼：止まると次の自分の手番に動けず、その次の手番から動ける。はまっていても反撃はする', () => {
  // 湿地の森：沼(5,1)
  const g = stage('marsh', [['ROOK','player',6,1], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev = R.applyMove(g, 0, 5, 1);
  assert.ok(ev.stuck);
  R.applyMove(g, 2, 0, 6);                                    // CPU の手番
  assert.deepEqual(R.getLegalMoves(g.pieces[0], g.pieces, g.terrain), []); // 次の自分の手番は動けない
  R.applyMove(g, 1, 7, 6);                                    // ほかの駒（王）を動かす
  R.applyMove(g, 2, 0, 7);                                    // CPU
  assert.ok(R.getLegalMoves(g.pieces[0], g.pieces, g.terrain).length > 0); // その次からは動ける
  const g2 = stage('marsh', [['ROOK','player',5,1], ['QUEEN','cpu',4,1], ['KING','player',7,7], ['KING','cpu',0,7]], 'cpu');
  g2.pieces[0].stuck = 1;
  assert.equal(R.applyMove(g2, 1, 5, 1).dmgToAttacker, 1); // 反撃する（沼の上なので2-1=1）
});

test('回復の泉：手番の終わりに泉の上の自分の駒が HP+1（最大HPまで）', () => {
  // 聖なる神殿：泉(4,1)
  const g = stage('temple', [['ROOK','player',5,1,1], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev = R.applyMove(g, 0, 4, 1);
  assert.deepEqual(ev.springs, [{ id:0, row:4, col:1, amount:1 }]);
  assert.equal(g.pieces[0].hp, 2);
  R.applyMove(g, 2, 0, 6);          // CPU の手番の終わりには、プレイヤーの駒は回復しない
  assert.equal(g.pieces[0].hp, 2);
  R.applyMove(g, 1, 7, 6);          // 次の自分の手番の終わりにまた回復
  assert.equal(g.pieces[0].hp, 3);
  R.applyMove(g, 2, 0, 7);
  R.applyMove(g, 1, 7, 7);
  assert.equal(g.pieces[0].hp, 3);  // 最大HPを超えない
});

test('格闘家：縦横に1〜2マス。駒は飛び越えられず、岩場で止まる', () => {
  const g = gameWith([['FIGHTER','player',4,4], ['PAWN','player',3,4], ['PAWN','cpu',4,5], ['KING','player',7,7], ['KING','cpu',0,0]]);
  const ms = R.getLegalMoves(g.pieces[0], g.pieces, g.terrain).map(m => m.row+','+m.col+(m.attack?'!':'')).sort();
  assert.deepEqual(ms, ['4,3', '4,5!', '5,4', '6,4'].sort()); // (4,3)は岩場なのでそこで止まる
});

test('初期配置：複数体いるのはスライムだけ', () => {
  const g = R.createGame(null, 'canyon');
  const count = {};
  for(const p of g.pieces.filter(p => p.owner === 'player')) count[p.type] = (count[p.type] || 0) + 1;
  for(const [t, n] of Object.entries(count)) assert.equal(n, t === 'PAWN' ? 8 : 1, t);
});

test('地雷で動いた駒が倒れても、手番は正しく相手に移り、ほかの駒の手番終わりの処理も動く', () => {
  const g = stage('temple', [['PAWN','player',5,1], ['ROOK','player',4,1,1], ['KING','player',7,7], ['KING','cpu',0,7]]);
  g.mines = [{ row:6, col:1 }];
  const ev = R.applyMove(g, 0, 6, 1);
  assert.equal(ev.mine.killed, true);
  assert.equal(ev.end, null);
  assert.equal(g.turn, 'cpu');
  assert.equal(g.gameOver, false);
  assert.equal(g.pieces.find(p => p.id === 1).hp, 2); // 泉の上の戦士は手番の終わりに回復している
});

test('格闘家の押し出し：相手が生き残れば攻撃した向きに1マス押し出す。押し先がふさがっていれば押さない', () => {
  const g = gameWith([['FIGHTER','player',6,6], ['ROOK','cpu',5,6], ['KING','player',7,0], ['KING','cpu',0,0]]);
  const ev = R.applyMove(g, 0, 5, 6);
  assert.equal(ev.dmgToDefender, 2);
  assert.deepEqual(ev.push.to, { row:4, col:6 });
  assert.deepEqual([g.pieces[1].row, g.pieces[1].col], [4, 6]);
  assert.deepEqual([g.pieces[0].row, g.pieces[0].col], [6, 6]); // 格闘家はその場
  const g2 = gameWith([['FIGHTER','player',6,6], ['ROOK','cpu',5,6], ['PAWN','cpu',4,6], ['KING','player',7,0], ['KING','cpu',0,0]]);
  assert.equal(R.applyMove(g2, 0, 5, 6).push, null);
});

test('格闘家の押し出し：押し出された駒も溶岩のダメージを受ける。沼なら次の自分の手番に動けない', () => {
  // 火山の要塞：(3,0)溶岩・(3,1)草地・(3,2)岩場。岩場の格闘家が左の戦士(HP3)を攻撃 → HP1 → 溶岩へ押し出されて倒れる
  const g = stage('fortress', [['FIGHTER','player',3,2], ['ROOK','cpu',3,1], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev = R.applyMove(g, 0, 3, 1);
  assert.deepEqual(ev.push.to, { row:3, col:0 });
  assert.equal(ev.push.lava.killed, true);
  assert.equal(g.pieces.find(p => p.id === 1), undefined);
  assert.equal(ev.defeated.id, 1);
  // 湿地の森：(2,1)沼・(2,2)草地・(2,3)森。草地の戦士を左の沼へ押し出す
  const g2 = stage('marsh', [['FIGHTER','player',2,3], ['ROOK','cpu',2,2], ['KING','player',7,7], ['KING','cpu',0,7]]);
  const ev2 = R.applyMove(g2, 0, 2, 2);
  assert.ok(ev2.push.stuck);
  const pushed = g2.pieces.find(p => p.id === 1);
  assert.deepEqual(R.getLegalMoves(pushed, g2.pieces, g2.terrain), []); // CPUの次の手番は動けない
  R.applyMove(g2, 3, 0, 6);  // CPUはほかの駒を動かす
  R.applyMove(g2, 2, 7, 6);
  assert.ok(R.getLegalMoves(pushed, g2.pieces, g2.terrain).length > 0); // その次からは動ける
});
