// ルールの自動テスト。実行: npm test（または node --test tests/）
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules');

// 指定した駒だけを置いた対局を作る
function gameWith(pieces, turn = 'player'){
  return {
    pieces: pieces.map(([type, owner, row, col, hp], id) => ({ ...R.makePiece(id, type, owner, row, col), ...(hp != null ? { hp } : {}) })),
    turn, ply:0, passes:0, gameOver:false, winner:null, endReason:null, mines:[], heals:[], shields:[], craters:[],
  };
}
const squares = (moves) => moves.map(m => `${m.row},${m.col}${m.attack ? 'x' : ''}`).sort();

test('初期配置：各陣営10駒、王は1つずつ', () => {
  const g = R.createGame();
  assert.equal(g.pieces.length, 20);
  for(const side of ['player', 'cpu']){
    const mine = g.pieces.filter(p => p.owner === side);
    assert.equal(mine.length, 10);
    assert.equal(mine.filter(p => p.type === 'KING').length, 1);
  }
  assert.equal(g.turn, 'player');
});

test('川：4マス（左右の端の列、行2〜3）だけ', () => {
  const rivers = [];
  R.TERRAIN_MAP.forEach((row, r) => row.forEach((t, c) => { if(t === 'river') rivers.push(`${r},${c}`); }));
  assert.deepEqual(rivers.sort(), ['2,0','2,5','3,0','3,5']);
});

test('川：スライム以外は入れない。スライド駒は川の手前で止まる', () => {
  const g = gameWith([['ROOK','player',4,0], ['PAWN','player',4,5], ['KING','player',5,3], ['KING','cpu',0,3]]);
  const rook = g.pieces[0];
  const rookMoves = R.getLegalMoves(rook, g.pieces);
  assert.ok(!rookMoves.some(m => R.TERRAIN_MAP[m.row][m.col] === 'river'));
  assert.ok(!rookMoves.some(m => m.col === 0 && m.row < 4)); // 川(3,0)の先にも進めない
  const pawn = g.pieces[1];
  assert.deepEqual(squares(R.getLegalMoves(pawn, g.pieces)), ['3,5']); // スライムは川マスへ進める
});

test('川：スライム以外の跳ぶ駒・王も川マスには入れない', () => {
  const g = gameWith([['KNIGHT','player',4,2], ['KING','player',4,1], ['KING','cpu',0,3]]);
  for(const p of g.pieces.filter(p => p.owner === 'player')){
    assert.ok(!R.getLegalMoves(p, g.pieces).some(m => R.TERRAIN_MAP[m.row][m.col] === 'river'), p.type);
  }
});

test('岩場：スライド駒は岩場で止まる（通過できない）', () => {
  const g = gameWith([['ROOK','player',4,5], ['KING','player',5,0], ['KING','cpu',0,0]]);
  const moves = R.getLegalMoves(g.pieces[0], g.pieces);
  assert.ok(moves.some(m => m.row===4 && m.col===3));   // 岩場には入れる
  assert.ok(!moves.some(m => m.row===4 && m.col===2));  // その先の岩場には進めない
  assert.ok(!moves.some(m => m.row===4 && m.col===1));
});

test('森：被ダメージ-1、ただし最低1', () => {
  const inForest = R.makePiece(0, 'ROOK', 'player', 5, 1);
  const onGrass = R.makePiece(1, 'ROOK', 'player', 5, 0);
  assert.equal(R.damageTo(inForest, 2), 1);
  assert.equal(R.damageTo(inForest, 1), 1);
  assert.equal(R.damageTo(onGrass, 2), 2);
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

test('進化：CPUのスライムは行5で進化。攻撃で最奥列に入っても進化する', () => {
  const g = gameWith([['PAWN','cpu',4,0], ['PAWN','player',5,0], ['KING','player',5,5], ['KING','cpu',0,5]], 'cpu');
  const ev = R.applyMove(g, 0, 5, 0);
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

test('パス：動かせる駒がない側は手番を渡す。両陣営とも動けなければ引き分け', () => {
  // 最奥列のスライムしかない（前に進めない）状態を作る
  const g = gameWith([['PAWN','player',0,0], ['KING','cpu',2,3]]);
  assert.equal(R.hasAnyLegalMove(g.pieces, 'player'), false);
  assert.equal(R.hasAnyLegalMove(g.pieces, 'cpu'), true);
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

test('地雷：各陣営のエリアに2個ずつ、開始時に駒がいない川以外のマスに置かれる', () => {
  for(let k=0; k<30; k++){
    const g = R.createGame();
    assert.equal(g.mines.length, R.MINES_PER_HALF * 2);
    assert.equal(g.mines.filter(m => m.row < 3).length, R.MINES_PER_HALF);
    assert.equal(g.mines.filter(m => m.row >= 3).length, R.MINES_PER_HALF);
    for(const m of g.mines){
      assert.notEqual(R.TERRAIN_MAP[m.row][m.col], 'river');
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
    assert.equal(g.heals.filter(h => h.row < 3).length, R.HEALS_PER_HALF);
    const mineKeys = new Set(g.mines.map(m => m.row+','+m.col));
    for(const h of g.heals){
      assert.ok(!mineKeys.has(h.row+','+h.col));
      assert.notEqual(R.TERRAIN_MAP[h.row][h.col], 'river');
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
