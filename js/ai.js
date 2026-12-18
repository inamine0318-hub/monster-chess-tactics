// CPU の思考（画面に依存しない）。ブラウザでは window.AI、Node では require('./js/ai')。
// 方式：数手先まで読む探索（ミニマックス＋アルファベータ枝刈り）＋盤面評価。
// 【CPUの戦略方針・要社長確認】難易度ごとの読みの深さ・ゆらぎ・評価の重みは部長提案の仮設定。
(function (root) {
  'use strict';
  const R = (typeof module !== 'undefined' && module.exports) ? require('./rules') : root.Rules;

  const WIN = 100000;
  // depth=何手先まで読むか（自分の手を1と数える）、noise=手の評価に加えるゆらぎの最大値
  const LEVELS = {
    easy:   { label:'やさしい', depth:2, noise:3.0 },
    normal: { label:'ふつう',   depth:2, noise:0.3 },
    hard:   { label:'つよい',   depth:3, noise:0.1 },
  };

  // 盤面評価（side から見た点数。大きいほど side が有利）
  // 【社長指示：CPU が王を狙って攻めるように・重みは仮】駒が相手の王に近いほど加点（攻撃力が高い駒ほど大きく）。
  // 両陣営に同じ式を使うので、相手の駒が自分の王に迫るとそのぶん減点になる（王の守りも考える）
  const AGGRESSION = 0.12;

  function evaluate(g, side){
    const last = R.BOARD_SIZE - 1;
    const mid = last / 2;
    let score = 0;
    const kings = {};
    for(const p of g.pieces) if(p.type === 'KING') kings[p.owner] = p;
    for(const p of g.pieces){
      const def = R.PIECE_TYPES[p.type];
      let v;
      if(p.type === 'KING'){
        v = p.hp * 4 + (p.shield ? 4 : 0); // 王の存在そのものは勝敗で評価するので、ここでは残りHP（とシールド）だけを見る
      } else {
        v = R.PIECE_VALUE[p.type] * (0.5 + 0.5 * p.hp / def.hp);
        if(p.shield) v += 1; // シールドを持つ駒は1回分の攻撃に耐えられる
        // 位置：中央寄りを少し評価。スライムは前進するほど評価（最奥列で進化するため）
        v += 0.08 * (mid - Math.max(Math.abs(p.row - mid), Math.abs(p.col - mid)));
        if(p.type === 'PAWN'){
          const advanced = p.owner === 'player' ? (last - 1) - p.row : p.row - 1;
          v += 0.25 * advanced;
        }
        const ek = kings[R.other(p.owner)];
        if(ek){
          const d = Math.max(Math.abs(p.row - ek.row), Math.abs(p.col - ek.col));
          v += AGGRESSION * (last - d) * def.atk;
        }
      }
      score += p.owner === side ? v : -v;
    }
    // 必殺ゲージ：たまっているほど少し有利（満タンなら技を撃てる）
    if(g.sp){
      const sp = s => (g.sp[s] || 0) * 0.3 + (g.sp[s] >= R.SP_MAX ? 0.5 : 0);
      score += sp(side) - sp(R.other(side));
    }
    return score;
  }

  function allMoves(g){
    const out = [];
    for(const p of g.pieces){
      if(p.owner !== g.turn) continue;
      for(const m of R.getLegalMoves(p, g.pieces, g.terrain)) out.push({ pieceId:p.id, row:m.row, col:m.col, attack:m.attack });
    }
    // 必殺ゲージが満タンなら、必殺技も候補に入れる（攻撃と同じく先に調べる）
    if(R.skillReady(g, g.turn)){
      for(const p of g.pieces){
        if(p.owner !== g.turn) continue;
        for(const t of R.getSkillTargets(p, g)) out.push({ pieceId:p.id, row:t.row, col:t.col, attack:true, skill:true });
      }
    }
    // 攻撃手を先に調べると枝刈りが効きやすい
    out.sort((a,b) => (b.attack ? 1 : 0) - (a.attack ? 1 : 0));
    return out;
  }

  function play(g, m){ return m.skill ? R.applySkill(g, m.pieceId, m.row, m.col) : R.applyMove(g, m.pieceId, m.row, m.col); }

  function minimax(g, depth, alpha, beta, side, ply){
    if(g.gameOver) return g.winner === null ? 0 : (g.winner === side ? WIN - ply : -WIN + ply);
    if(depth === 0) return evaluate(g, side);
    const moves = allMoves(g);
    if(!moves.length){
      const c = R.cloneGame(g);
      R.passTurn(c);
      return minimax(c, depth - 1, alpha, beta, side, ply + 1);
    }
    const maximizing = g.turn === side;
    let best = maximizing ? -Infinity : Infinity;
    for(const m of moves){
      const c = R.cloneGame(g);
      play(c, m);
      const v = minimax(c, depth - 1, alpha, beta, side, ply + 1);
      if(maximizing){ if(v > best) best = v; if(v > alpha) alpha = v; }
      else          { if(v < best) best = v; if(v < beta) beta = v; }
      if(beta <= alpha) break;
    }
    return best;
  }

  // g.turn の側の手を選ぶ。手がなければ null（呼び出し側でパス）
  function chooseMove(g, level, rng){
    rng = rng || Math.random;
    const cfg = LEVELS[level] || LEVELS.normal;
    const side = g.turn;
    // 地雷・回復・シールドアイテムの位置は CPU にも分からない：取り除いた盤面で考える
    g = R.cloneGame(g);
    g.mines = [];
    g.heals = [];
    g.shields = [];
    let best = null, bestScore = -Infinity;
    for(const m of allMoves(g)){
      const c = R.cloneGame(g);
      play(c, m);
      const v = minimax(c, cfg.depth - 1, -Infinity, Infinity, side, 1) + rng() * cfg.noise;
      if(v > bestScore){ bestScore = v; best = m; }
    }
    return best;
  }

  const api = { LEVELS, evaluate, chooseMove, allMoves };
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AI = api;
})(typeof window !== 'undefined' ? window : globalThis);
