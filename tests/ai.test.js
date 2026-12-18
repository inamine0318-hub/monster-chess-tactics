// CPU 思考の自動テスト。実行: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules');
const AI = require('../js/ai');

const TEST_TERRAIN = (() => {
  const t = Array.from({ length:8 }, () => Array(8).fill('grass'));
  for(const [r,c] of [[0,1],[0,4],[5,1],[5,4]]) t[r][c] = 'forest';
  for(const [r,c] of [[1,2],[1,3],[4,2],[4,3]]) t[r][c] = 'rock';
  for(const [r,c] of [[2,0],[3,0],[2,5],[3,5]]) t[r][c] = 'river';
  return t;
})();
function gameWith(pieces, turn = 'cpu'){
  return {
    pieces: pieces.map(([type, owner, row, col, hp], id) => ({ ...R.makePiece(id, type, owner, row, col), ...(hp != null ? { hp } : {}) })),
    turn, ply:0, passes:0, gameOver:false, winner:null, endReason:null, terrain:TEST_TERRAIN, mines:[], heals:[], shields:[], craters:[],
  };
}
const fixedRng = () => 0.5;

for(const level of Object.keys(AI.LEVELS)){
  test(`[${level}] 選ぶ手は必ず合法手`, () => {
    const g = R.createGame();
    g.turn = 'cpu';
    const m = AI.chooseMove(g, level, fixedRng);
    const piece = g.pieces.find(p => p.id === m.pieceId);
    assert.equal(piece.owner, 'cpu');
    assert.ok(R.getLegalMoves(piece, g.pieces, g.terrain).some(x => x.row === m.row && x.col === m.col));
  });

  test(`[${level}] 倒せる相手の王は必ず倒す`, () => {
    // 戦士(0,0)から横に滑って、HP1の相手の王(0,5)を倒せる
    const g = gameWith([['ROOK','cpu',0,0], ['KING','player',0,5,1], ['PAWN','player',4,0], ['KING','cpu',1,0]]);
    const m = AI.chooseMove(g, level, fixedRng);
    assert.deepEqual([m.pieceId, m.row, m.col], [0, 0, 5]);
  });

  test(`[${level}] 自分の王が取られる手は選ばない`, () => {
    // CPUの王(0,0)はHP1で、相手の戦士(0,5)の横の筋にいる（このままだと取られる）。
    // 安全なのは (1,0)・(1,1) へ逃げる手だけ。(0,1) は森でも最低1ダメージで取られる。
    const g = gameWith([['KING','cpu',0,0,1], ['ROOK','player',0,5], ['KING','player',5,5], ['PAWN','cpu',1,4]]);
    for(let i=0; i<10; i++){
      const m = AI.chooseMove(g, level, Math.random);
      const c = R.cloneGame(g);
      R.applyMove(c, m.pieceId, m.row, m.col);
      // CPU の手の後、プレイヤーがどう指しても王を取れないこと
      const canTakeKing = c.pieces.filter(p => p.owner === 'player').some(p =>
        R.getLegalMoves(p, c.pieces, c.terrain).some(x => {
          const t = R.pieceAt(c.pieces, x.row, x.col);
          return t && t.type === 'KING' && t.owner === 'cpu' && t.hp <= R.attackDamage(p, t, c.terrain);
        }));
      assert.equal(canTakeKing, false, `危険な手を選んだ: ${JSON.stringify(m)}`);
    }
  });
}

test('動かせる手がなければ null（呼び出し側でパス）', () => {
  // 隅のゴブリンの跳び先が両方とも川＝動ける手がない
  const g = gameWith([['KNIGHT','cpu',0,0], ['KING','player',3,3]]);
  g.terrain = TEST_TERRAIN.map(r => r.slice());
  g.terrain[1][2] = 'river'; g.terrain[2][1] = 'river';
  assert.equal(AI.chooseMove(g, 'normal', fixedRng), null);
});

test('評価：駒が多い側が有利と評価される', () => {
  const g = gameWith([['KING','cpu',0,0], ['QUEEN','cpu',0,1], ['KING','player',5,5]]);
  assert.ok(AI.evaluate(g, 'cpu') > 0);
  assert.ok(AI.evaluate(g, 'player') < 0);
});

test('地雷・回復・シールドアイテムの位置は CPU の判断に使われない（あってもなくても同じ手を選ぶ）', () => {
  for(let k=0; k<10; k++){
    const g = R.createGame();
    g.turn = 'cpu';
    const without = R.cloneGame(g); without.mines = [];
    // CPU の手の先に地雷を置いても判断は変わらない
    const m0 = AI.chooseMove(without, 'normal', fixedRng);
    g.mines = [{ row:m0.row, col:m0.col }];
    const m1 = AI.chooseMove(g, 'normal', fixedRng);
    assert.deepEqual(m1, m0);
    // 回復アイテムを置いても同じ
    g.mines = []; g.heals = [{ row:m0.row, col:m0.col }];
    assert.deepEqual(AI.chooseMove(g, 'normal', fixedRng), m0);
    g.heals = []; g.shields = [{ row:m0.row, col:m0.col }];
    assert.deepEqual(AI.chooseMove(g, 'normal', fixedRng), m0);
    g.shields = [];
    g.mines = [{ row:m0.row, col:m0.col }];
    assert.equal(g.mines.length, 1); // 考えるだけで実際の地雷は消えない
  }
});

test('攻め：ほかの条件が同じなら、駒が相手の王に近いほど評価が高い（王を狙って攻める）', () => {
  const far  = gameWith([['KING','cpu',0,0], ['ROOK','cpu',1,7], ['KING','player',7,7]]);
  const near = gameWith([['KING','cpu',0,0], ['ROOK','cpu',5,7], ['KING','player',7,7]]);
  // 中央寄りの加点が同じになるよう、どちらも端の列に置いている
  assert.ok(AI.evaluate(near, 'cpu') > AI.evaluate(far, 'cpu'));
  // 相手の駒が自分の王に迫ると、相手から見て有利＝自分から見て不利
  assert.ok(AI.evaluate(near, 'player') < AI.evaluate(far, 'player'));
});
