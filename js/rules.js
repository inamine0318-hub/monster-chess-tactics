// ゲームルール（画面に依存しない純粋なロジック）。
// ブラウザでは window.Rules、Node（テスト）では require('./js/rules') で使う。
(function (root) {
  'use strict';

  const BOARD_SIZE = 6;

  // atk：専務推奨案「駒ごとの固定攻撃力1〜2、乱数なし」に基づく仮設定
  const PIECE_TYPES = {
    KING:   { hp:5, atk:2, label:'古代ロボット', special:true, moveType:'king',   moveText:'周囲8方向に1マス' },
    QUEEN:  { hp:5, atk:2, label:'大魔法使い',   special:true, moveType:'queen',  moveText:'縦横斜めに何マスでも' },
    ROOK:   { hp:3, atk:2, label:'戦士',         moveType:'rook',   moveText:'縦横に何マスでも' },
    BISHOP: { hp:3, atk:1, label:'槍使い',       moveType:'bishop', moveText:'斜めに何マスでも' },
    KNIGHT: { hp:2, atk:1, label:'ガーゴイル',   moveType:'knight', moveText:'桂馬跳び（L字・駒を飛び越える）' },
    PAWN:   { hp:1, atk:1, label:'スライム',     moveType:'pawn',   moveText:'前に1マス（前の敵を攻撃）・川を渡れる' },
  };

  const TERRAIN_LABEL = { grass:'草地', forest:'森', rock:'岩場', river:'川' };
  const TERRAIN_EFFECT = {
    grass:'効果なし',
    forest:'この上の駒は受けるダメージ-1（最低1）',
    rock:'スライド移動の駒はここで止まる（通過不可）',
    river:'スライムのみ進入可',
  };

  // CPU思考用の駒価値（社長未確認の部長提案値）
  const PIECE_VALUE = { KING:100, QUEEN:9, ROOK:5, BISHOP:3, KNIGHT:3, PAWN:1 };

  // 6x6 固定の地形マップ（上下対称）。川マスの通行制限は社長確定仕様（RIVER_CROSSERS参照）。
  // 森・岩場の効果は仮設定（TERRAIN_EFFECT参照）：森=被ダメージ-1（最低1）、岩場=スライド駒が停止
  const TERRAIN_MAP = [
    ['grass','forest','grass','grass','forest','grass'],
    ['grass','grass','rock','rock','grass','grass'],
    ['river','river','grass','grass','river','river'],
    ['river','river','grass','grass','river','river'],
    ['grass','grass','rock','rock','grass','grass'],
    ['grass','forest','grass','grass','forest','grass'],
  ];

  // 6x6盤・各陣営10駒（対称配置案）
  const BACK_ROW  = ['ROOK','KNIGHT','QUEEN','KING','KNIGHT','ROOK'];
  const FRONT_ROW = [null,'BISHOP','PAWN','PAWN','BISHOP',null];

  // 川マスを通行できる駒タイプ（社長確定：小型モンスター＝pawnのみ）
  const RIVER_CROSSERS = ['pawn'];

  // 【仮ルール・要社長確認】敵陣の最奥列に着いたスライムは、この駒に進化する（HPは進化後の最大値）
  const PROMOTE_TO = 'ROOK';
  // 【仮ルール・要社長確認】各陣営この手数に達しても王が倒れなければ引き分け
  const MAX_TURNS_PER_SIDE = 60;
  const MAX_PLIES = MAX_TURNS_PER_SIDE * 2;

  const SLIDE_DIRS = {
    rook:   [[-1,0],[1,0],[0,-1],[0,1]],
    bishop: [[-1,-1],[-1,1],[1,-1],[1,1]],
    queen:  [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]],
  };
  const KNIGHT_OFFSETS = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KING_OFFSETS   = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];

  function makePiece(id, type, owner, row, col){
    return { id, type, owner, row, col, hp:PIECE_TYPES[type].hp };
  }

  function buildInitialPieces(){
    let id = 0;
    const pieces = [];
    const last = BOARD_SIZE - 1;
    BACK_ROW.forEach((type, col) => pieces.push(makePiece(id++, type, 'cpu', 0, col)));
    FRONT_ROW.forEach((type, col) => { if(type) pieces.push(makePiece(id++, type, 'cpu', 1, col)); });
    BACK_ROW.forEach((type, col) => pieces.push(makePiece(id++, type, 'player', last, col)));
    FRONT_ROW.forEach((type, col) => { if(type) pieces.push(makePiece(id++, type, 'player', last - 1, col)); });
    return pieces;
  }

  // 対局の状態。winner は 'player' / 'cpu' / null（引き分け or 継続中）
  function createGame(){
    return { pieces:buildInitialPieces(), turn:'player', ply:0, passes:0, gameOver:false, winner:null, endReason:null };
  }

  function cloneGame(g){
    return { ...g, pieces:g.pieces.map(p => ({ ...p })) };
  }

  function other(side){ return side === 'player' ? 'cpu' : 'player'; }
  function inBounds(r,c){ return r>=0 && r<BOARD_SIZE && c>=0 && c<BOARD_SIZE; }
  function pieceAt(pieces, row, col){ return pieces.find(p => p.row===row && p.col===col) || null; }
  function isRiver(r,c){ return TERRAIN_MAP[r][c] === 'river'; }
  function isRock(r,c){ return TERRAIN_MAP[r][c] === 'rock'; }
  // 各陣営の前進方向（プレイヤーは行番号が減る方向、CPUは増える方向）と最奥列
  function forwardDir(owner){ return owner === 'player' ? -1 : 1; }
  function promotionRow(owner){ return owner === 'player' ? 0 : BOARD_SIZE - 1; }

  // 森マスにいる駒への被ダメージは1軽減（最低1）
  function damageTo(piece, atk){
    return TERRAIN_MAP[piece.row][piece.col] === 'forest' ? Math.max(1, atk - 1) : atk;
  }

  // 駒種別ごとの合法手（部長提案・未確定）：
  // king/knight=1マスの跳躍、rook/bishop/queen=スライド（最初に当たった駒で止まる）、
  // pawn=前方1マスのみ（移動・攻撃を兼ねる）
  // 川マス：小型モンスター（pawn）のみ進入・通過可。他の駒は川マスに入れず、スライド駒は川の手前で止まる（社長確定）。
  function getLegalMoves(piece, pieces){
    const moves = [];
    const def = PIECE_TYPES[piece.type];
    const canCross = RIVER_CROSSERS.includes(def.moveType);
    const add = (r,c) => {
      if(!inBounds(r,c)) return;
      if(!canCross && isRiver(r,c)) return;
      const target = pieceAt(pieces, r, c);
      if(target && target.owner === piece.owner) return;
      moves.push({ row:r, col:c, attack: !!target });
    };

    if(def.moveType === 'king'){
      KING_OFFSETS.forEach(([dr,dc]) => add(piece.row+dr, piece.col+dc));
    } else if(def.moveType === 'knight'){
      KNIGHT_OFFSETS.forEach(([dr,dc]) => add(piece.row+dr, piece.col+dc));
    } else if(def.moveType === 'pawn'){
      add(piece.row + forwardDir(piece.owner), piece.col);
    } else {
      SLIDE_DIRS[def.moveType].forEach(([dr,dc]) => {
        let r = piece.row+dr, c = piece.col+dc;
        while(inBounds(r,c)){
          if(!canCross && isRiver(r,c)) break; // 川の手前で止まる
          const target = pieceAt(pieces, r, c);
          if(target){
            if(target.owner !== piece.owner) moves.push({ row:r, col:c, attack:true });
            break; // 駒に当たったらそこで止まる
          }
          moves.push({ row:r, col:c, attack:false });
          if(isRock(r,c)) break; // 岩場に入ったらそこで止まる
          r += dr; c += dc;
        }
      });
    }
    return moves;
  }

  function hasAnyLegalMove(pieces, owner){
    return pieces.some(p => p.owner === owner && getLegalMoves(p, pieces).length > 0);
  }

  function endGame(g, winner, reason){
    g.gameOver = true; g.winner = winner; g.endReason = reason;
  }

  // 手番を進め、手数上限の引き分けを判定する
  function finishTurn(g){
    g.turn = other(g.turn);
    g.ply += 1;
    if(!g.gameOver && g.ply >= MAX_PLIES) endGame(g, null, 'turnLimit');
  }

  // 駒を (row,col) へ動かす（攻撃を含む）。g を書き換え、演出用の出来事を返す。
  // 戦闘：攻撃側が先制 → 生存した防御側のみ反撃 → 防御側撃破時のみ攻撃側が移動
  function applyMove(g, pieceId, row, col){
    const attacker = g.pieces.find(p => p.id === pieceId);
    const ev = {
      attackerId:pieceId, owner:attacker.owner,
      from:{ row:attacker.row, col:attacker.col }, to:{ row, col },
      attack:false, defenderId:null, dmgToDefender:0, dmgToAttacker:0,
      defeated:null, attackerMoved:false, promoted:false,
    };
    g.passes = 0;
    const defender = pieceAt(g.pieces, row, col);

    const moveAttacker = () => {
      attacker.row = row; attacker.col = col;
      ev.attackerMoved = true;
      if(attacker.type === 'PAWN' && row === promotionRow(attacker.owner)){
        attacker.type = PROMOTE_TO;
        attacker.hp = PIECE_TYPES[PROMOTE_TO].hp;
        ev.promoted = true;
      }
    };
    const removePiece = (p) => {
      ev.defeated = { id:p.id, type:p.type, owner:p.owner, row:p.row, col:p.col };
      g.pieces = g.pieces.filter(x => x.id !== p.id);
      if(p.type === 'KING') endGame(g, other(p.owner), 'king');
    };

    if(!defender){
      moveAttacker();
      finishTurn(g);
      return ev;
    }

    ev.attack = true;
    ev.defenderId = defender.id;
    ev.dmgToDefender = damageTo(defender, PIECE_TYPES[attacker.type].atk);
    defender.hp -= ev.dmgToDefender;
    if(defender.hp <= 0){
      removePiece(defender);
      moveAttacker();
    } else {
      ev.dmgToAttacker = damageTo(attacker, PIECE_TYPES[defender.type].atk);
      attacker.hp -= ev.dmgToAttacker;
      if(attacker.hp <= 0) removePiece(attacker);
      // 両者生存：どちらも移動せず、その場にとどまる
    }
    if(g.gameOver) return ev;
    finishTurn(g);
    return ev;
  }

  // 【仮ルール・要社長確認】動かせる駒が1つもない側は手番をパスする。両陣営が続けてパスしたら引き分け。
  function passTurn(g){
    g.passes += 1;
    if(g.passes >= 2){ endGame(g, null, 'stalemate'); return; }
    finishTurn(g);
  }

  const api = {
    BOARD_SIZE, PIECE_TYPES, TERRAIN_LABEL, TERRAIN_EFFECT, PIECE_VALUE, TERRAIN_MAP,
    BACK_ROW, FRONT_ROW, RIVER_CROSSERS, PROMOTE_TO, MAX_TURNS_PER_SIDE, MAX_PLIES,
    makePiece, buildInitialPieces, createGame, cloneGame, other, inBounds, pieceAt,
    forwardDir, promotionRow, damageTo, getLegalMoves, hasAnyLegalMove, applyMove, passTurn,
  };
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
