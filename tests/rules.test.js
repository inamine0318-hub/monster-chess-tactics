// ルールの自動テスト。実行: npm test（または node --test tests/）
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules');

// 指定した駒だけを置いた対局を作る
function gameWith(pieces, turn = 'player'){
  return {
    pieces: pieces.map(([type, owner, row, col, hp], id) => ({ ...R.makePiece(id, type, owner, row, col), ...(hp != null ? { hp } : {}) })),
    turn, ply:0, passes:0, gameOver:false, winner:null, endReason:null,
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

test('川：スライム以外は入れない。スライド駒は川の手前で止まる', () => {
  const g = gameWith([['ROOK','player',4,0], ['PAWN','player',4,1], ['KING','player',5,5], ['KING','cpu',0,5]]);
  const rook = g.pieces[0];
  assert.ok(!R.getLegalMoves(rook, g.pieces).some(m => R.TERRAIN_MAP[m.row][m.col] === 'river'));
  const pawn = g.pieces[1];
  assert.deepEqual(squares(R.getLegalMoves(pawn, g.pieces)), ['3,1']); // 川マスへ前進できる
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
