// 画面表示と操作。ルールは js/rules.js、CPU の思考は js/ai.js、アイコンは js/icons.js、効果音は js/sound.js。
(function () {
  'use strict';
  const R = window.Rules;
  const N = R.BOARD_SIZE;
  const LEVEL_KEY = 'mct.level';

  let game = null; // ルール上の対局状態（rules.js の createGame）
  // 表示・操作だけに使う状態（勝敗やHPには影響しない）
  const ui = {
    selectedId:null,
    level:'normal',
    history:[],         // 「1手戻す」用：プレイヤーが着手する直前の対局状態
    cpuTimer:null,
    lastAnnouncedTurn:null,
    lastTrail:null,     // 直前の一手の軌跡
    fx:null,            // 直前の一手の演出（1回だけ再生）
    focus:{ row:N-1, col:3 }, // キーボード操作中のマス
    notice:'',
    fxSerial:0,         // 演出の通し番号（同じ見た目の演出でも再生し直すため）
  };
  try { const lv = localStorage.getItem(LEVEL_KEY); if(window.AI.LEVELS[lv]) ui.level = lv; } catch (e) {}

  const $ = (id) => document.getElementById(id);
  // HTML 文字列に埋め込む動的な文字のエスケープ
  const escapeHTML = (s) => String(s).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));

  // ---- HP 表示 ----
  // HP state → ライフエンブレムの色（満タン=緑／減少=黄／残り1=点滅赤）
  function hpColor(hp, maxHp){
    if(hp === maxHp) return { color:'#27e187', crit:false };
    if(hp === 1) return { color:'#ff3b3b', crit:true };
    return { color:'#ffd23f', crit:false };
  }

  function buildLifeBadge(p, def){
    const maxHp = def.hp;
    const st = hpColor(p.hp, maxHp);
    const dots = Array.from({ length: maxHp }, (_, i) =>
      '<span class="life-dot'+(i < p.hp ? ' lit' : '')+'"></span>'
    ).join('');
    return '<div class="life-dots">'+dots+'</div>'
      + '<div class="life-badge'+(st.crit ? ' crit' : '')+'">'
      +   '<svg viewBox="0 0 20 22"><path class="shield-fill" d="M10 1 L18 4 L18 11 C18 16.5 14.5 19.8 10 21.2 C5.5 19.8 2 16.5 2 11 L2 4 Z" fill="'+st.color+'" stroke="#141018" stroke-width="1.1"/></svg>'
      +   '<span class="life-num">'+p.hp+'</span>'
      + '</div>';
  }

  function sideName(owner){ return owner === 'player' ? '自軍' : 'CPU'; }

  // ---- 盤面の描画 ----
  // マスの要素は最初に1回だけ作って使い回し、中身（HTML）が変わったマスだけ書き換える。
  // （毎回 36 マス・約 760 要素を作り直すと、クリックのたびにスタイル再計算と描画が重くなり、
  //   駒の待機モーションも毎回最初からやり直しになるため）
  let cellEls = null;

  let boundBoard = null; // イベント委譲を付けた盤面要素

  function ensureBoard(){
    const board = $('board');
    // 作成済みのマスが今の盤面要素の中に残っていれば再利用（盤面が作り直された場合は作り直す）
    if(cellEls && cellEls.length === N*N && cellEls[0].parentNode === board && board.children.length === N*N) return;
    board.innerHTML = '';
    cellEls = [];
    for(let r=0; r<N; r++){
      for(let c=0; c<N; c++){
        const cell = document.createElement('div');
        cell.dataset.row = r; cell.dataset.col = c;
        cell.setAttribute('role', 'button');
        cell._html = null;
        board.appendChild(cell);
        cellEls.push(cell);
      }
    }
    // イベントは盤面にまとめて1つ（マスごとに付け直さない）。同じ盤面要素には二重に付けない
    if(boundBoard === board) return;
    boundBoard = board;
    const cellOf = (e) => e.target.closest && e.target.closest('#board .cell');
    board.addEventListener('click', (e) => { const cell = cellOf(e); if(cell) onCellClick(Number(cell.dataset.row), Number(cell.dataset.col)); });
    board.addEventListener('keydown', (e) => { const cell = cellOf(e); if(cell) onCellKey(e, Number(cell.dataset.row), Number(cell.dataset.col)); });
  }

  function pieceHTML(p, fx){
    const def = R.PIECE_TYPES[p.type];
    const figureAnim = p.id===fx.movedId ? 'just-landed'
      : (fx.attack && fx.attack.attackerId===p.id) ? 'lunge'
      : (fx.damagedIds.includes(p.id) ? 'figure-shake' : '');
    const cls = 'piece ' + p.owner + (def.special ? ' special' : '') + (p.id===ui.selectedId ? ' selected' : '')
      + (figureAnim ? ' '+figureAnim : '') + (fx.damagedIds.includes(p.id) ? ' hp-hit' : '')
      + ' type-' + p.type.toLowerCase();
    let style = '--bob-delay:' + (-(p.id * 0.37) % 2.4).toFixed(2) + 's';
    if(figureAnim === 'lunge') style += ';--lx:' + (fx.attack.dCol * 7) + ';--ly:' + (fx.attack.dRow * 7);
    const title = sideName(p.owner) + '：' + def.label + '（HP'+p.hp+' / ATK'+def.atk+'）';
    return '<div class="'+cls+'" data-pid="'+p.id+'" style="'+style+'" title="'+title+'">'
      + '<div class="figure-base"></div>'
      + '<div class="figure">'+ICONS[p.type]+'</div>'
      + buildLifeBadge(p, def)
      + '</div>';
  }

  const DEFEAT_FX = '<div class="defeat-fx"><div class="burst"></div>' + [0,60,120,180,240,300].map(angle =>
    '<div class="shard-wrap" style="transform:rotate('+angle+'deg)"><div class="shard"></div></div>'
  ).join('') + '</div>';

  function renderBoard(){
    ensureBoard();
    const board = $('board');
    const selected = game.pieces.find(p => p.id === ui.selectedId) || null;
    const legal = selected ? R.getLegalMoves(selected, game.pieces) : [];
    const fx = ui.fx || { movedId:null, attack:null, damagedIds:[], defeatedAt:null, hits:[] };
    const playerCanAct = game.turn === 'player' && !game.gameOver;
    // 手番の表示（台座の発光・待機モーション）は盤面のクラスで切り替える＝手番交代で駒を作り直さない
    board.classList.toggle('turn-player', playerCanAct);
    board.classList.toggle('turn-cpu', game.turn === 'cpu' && !game.gameOver);

    for(let r=0; r<N; r++){
      for(let c=0; c<N; c++){
        const cell = cellEls[r*N + c];
        const terrainKey = R.TERRAIN_MAP[r][c];
        let cls = 'cell terrain-' + terrainKey;
        let title = R.TERRAIN_LABEL[terrainKey] + '：' + R.TERRAIN_EFFECT[terrainKey];
        let aria = (r+1) + '行' + (c+1) + '列、' + R.TERRAIN_LABEL[terrainKey];
        let html = '<div class="mark">' + TERRAIN_ICONS[terrainKey] + '</div>';
        let hasFx = false;

        const p = R.pieceAt(game.pieces, r, c);
        if(p){
          const def = R.PIECE_TYPES[p.type];
          aria += '、' + sideName(p.owner) + 'の' + def.label + ' HP' + p.hp + '/' + def.hp;
        }

        const legalHere = legal.find(m => m.row===r && m.col===c);
        if(legalHere){
          if(legalHere.attack){
            const dmg = R.damageTo(p, R.PIECE_TYPES[selected.type].atk);
            cls += ' legal-attack';
            html += '<div class="legal-tag attack">⚔ 攻撃 -' + dmg + '</div>';
            title = '攻撃できます（与ダメージ' + dmg + '）／' + title;
            aria += '、攻撃できます（与ダメージ' + dmg + '）';
          } else {
            cls += ' legal-move';
            html += '<div class="legal-tag move">● 移動</div>';
            title = '移動できます／' + title;
            aria += '、移動できます';
          }
        }

        if(p){
          html += pieceHTML(p, fx);
          if(p.id===fx.movedId || fx.damagedIds.includes(p.id) || (fx.attack && fx.attack.attackerId===p.id)) hasFx = true;
          if(p.id === ui.selectedId){ cls += ' selected-cell'; aria += '、選択中'; }
          if(p.owner === 'player' && playerCanAct) cls += ' selectable';
        } else if(fx.defeatedAt && fx.defeatedAt.row===r && fx.defeatedAt.col===c){
          html += DEFEAT_FX;
          hasFx = true;
        }
        if(fx.attack && fx.attack.targetRow===r && fx.attack.targetCol===c){
          html += '<div class="impact-flash"></div>';
          hasFx = true;
        }
        const trail = ui.lastTrail;
        if(trail){
          const isFrom = trail.from.row===r && trail.from.col===c;
          const isTo = trail.to.row===r && trail.to.col===c;
          if(isFrom || isTo) html += '<div class="trail-mark ' + (isTo ? 'to ' : 'from ') + trail.owner + '"></div>';
        }
        fx.hits.filter(h => h.row===r && h.col===c).forEach(h => {
          html += '<div class="dmg-pop' + (h.kind === 'dmg' ? '' : ' ' + h.kind) + '">' + escapeHTML(h.text) + '</div>';
          hasFx = true;
        });
        // 演出は毎回再生したいので、演出のあるマスには通し番号を入れて必ず書き換える
        if(hasFx) html += '<!--fx' + ui.fxSerial + '-->';

        if(cell.className !== cls) cell.className = cls;
        if(cell.title !== title) cell.title = title;
        if(cell.getAttribute('aria-label') !== aria) cell.setAttribute('aria-label', aria);
        const tab = (r === ui.focus.row && c === ui.focus.col) ? 0 : -1;
        if(cell.tabIndex !== tab) cell.tabIndex = tab;
        if(cell._html !== html){ cell.innerHTML = html; cell._html = html; }
      }
    }
    updateTurnUI();
    updateControls();
    scheduleCpu();
  }

  function updateTurnUI(){
    const playing = !game.gameOver;
    $('tagCpu').classList.toggle('active', game.turn==='cpu' && playing);
    $('tagPlayer').classList.toggle('active', game.turn==='player' && playing);
    $('tagCpu').textContent = 'CPU陣営・残り' + game.pieces.filter(p => p.owner==='cpu').length;
    $('tagPlayer').textContent = 'プレイヤー陣営・残り' + game.pieces.filter(p => p.owner==='player').length;
    const turnNo = Math.min(R.MAX_TURNS_PER_SIDE, Math.floor(game.ply / 2) + 1);
    $('hudCenter').textContent = 'ターン ' + turnNo + ' / ' + R.MAX_TURNS_PER_SIDE + '・' + window.AI.LEVELS[ui.level].label;

    const banner = $('turn-banner');
    banner.classList.toggle('side-player', game.turn==='player' && playing);
    banner.classList.toggle('side-cpu', game.turn==='cpu' && playing);
    banner.classList.toggle('side-over', !playing);
    const announceKey = playing ? game.turn : 'over';
    if(announceKey !== ui.lastAnnouncedTurn){
      ui.lastAnnouncedTurn = announceKey;
      banner.classList.remove('turn-flash');
      void banner.offsetWidth; // リフローさせてアニメーションを再生させる
      banner.classList.add('turn-flash');
    }
    $('notice').textContent = ui.notice;

    if(!playing){ banner.textContent = '対局終了：' + resultText().title; return; }
    if(game.turn === 'cpu'){
      banner.textContent = 'CPU陣営の手番：考えています'; // 末尾の「...」は CSS で点滅表示
      return;
    }
    const sel = game.pieces.find(p => p.id === ui.selectedId);
    if(sel){
      const def = R.PIECE_TYPES[sel.type];
      banner.textContent = '選択中：'+def.label+'（HP'+sel.hp+'/'+def.hp+'・ATK'+def.atk+'・'+def.moveText+'）';
      return;
    }
    banner.textContent = 'プレイヤー陣営の手番：動かす駒を選んでください';
  }

  function updateControls(){
    $('btnUndo').disabled = ui.history.length === 0;
    const on = window.Sound.isEnabled();
    $('btnSound').setAttribute('aria-pressed', String(on));
    $('btnSound').textContent = on ? '🔊 効果音' : '🔇 効果音';
    renderBgmButtons();
  }

  function renderBgmButtons(){
    const on = window.Bgm.isEnabled();
    ['btnBgm', 'btnBgmTitle'].forEach(id => {
      $(id).setAttribute('aria-pressed', String(on));
      $(id).textContent = on ? '♪ BGM' : '♪ BGM オフ';
    });
  }

  // ---- 移動の滑らかなスライド演出（FLIP法。表示のみ） ----
  function capturePieceRect(pieceId){
    const el = document.querySelector('.piece[data-pid="'+pieceId+'"]');
    return el ? el.getBoundingClientRect() : null;
  }
  function flipAnimateMove(pieceId, oldRect){
    if(!oldRect) return;
    const el = document.querySelector('.piece[data-pid="'+pieceId+'"]');
    if(!el) return;
    const newRect = el.getBoundingClientRect();
    const dx = oldRect.left - newRect.left;
    const dy = oldRect.top - newRect.top;
    if(!dx && !dy) return;
    el.style.transition = 'none';
    el.style.transform = 'translate('+dx+'px,'+dy+'px)';
    requestAnimationFrame(() => {
      el.style.transition = 'transform .28s ease';
      el.style.transform = '';
    });
  }

  // 着手の出来事（rules.js の applyMove の戻り値）→ 演出データ
  function fxFromEvent(ev){
    const fx = { movedId: ev.attackerMoved ? ev.attackerId : null, attack:null, damagedIds:[], defeatedAt:null, hits:[] };
    if(ev.attack){
      fx.attack = {
        attackerId:ev.attackerId,
        dRow:Math.sign(ev.to.row - ev.from.row), dCol:Math.sign(ev.to.col - ev.from.col),
        targetRow:ev.to.row, targetCol:ev.to.col,
      };
      if(ev.defeated){
        fx.defeatedAt = { row:ev.defeated.row, col:ev.defeated.col };
        fx.hits.push({ row:ev.defeated.row, col:ev.defeated.col, text:'撃破', kind:'ko' });
      }
      if(!ev.defeated || ev.defeated.id !== ev.defenderId){
        fx.damagedIds.push(ev.defenderId);
        fx.hits.push({ row:ev.to.row, col:ev.to.col, text:'-' + ev.dmgToDefender, kind:'dmg' });
        if(!ev.defeated){ // 反撃を受けた攻撃側も生存
          fx.damagedIds.push(ev.attackerId);
          fx.hits.push({ row:ev.from.row, col:ev.from.col, text:'-' + ev.dmgToAttacker, kind:'dmg' });
        }
      }
    }
    if(ev.promoted) fx.hits.push({ row:ev.to.row, col:ev.to.col, text:'進化！', kind:'promo' });
    return fx;
  }

  function soundFor(ev){
    if(ev.promoted) return 'promote';
    if(ev.defeated) return 'ko';
    if(ev.attack) return 'attack';
    return 'move';
  }

  // 手番の側に動かせる駒がなければパス（両陣営とも動けなければ rules.js が引き分けにする）
  function resolveAutoPass(){
    for(let i=0; i<2 && !game.gameOver && !R.hasAnyLegalMove(game.pieces, game.turn); i++){
      const who = game.turn;
      R.passTurn(game);
      ui.notice = (who === 'player' ? 'あなた' : 'CPU') + 'は動かせる駒がないため、手番をパスしました';
      window.Sound.play('pass');
    }
  }

  function commitMove(pieceId, row, col){
    ui.notice = '';
    const oldRect = capturePieceRect(pieceId);
    const ev = R.applyMove(game, pieceId, row, col);
    ui.selectedId = null;
    ui.lastTrail = { from:ev.from, to:ev.to, owner:ev.owner };
    ui.fx = fxFromEvent(ev);
    ui.fxSerial += 1;
    window.Sound.play(soundFor(ev));
    resolveAutoPass();
    renderBoard();
    flipAnimateMove(pieceId, oldRect);
    ui.fx = null; // 演出は1回だけ再生（軌跡は次の着手まで残す）
    if(game.gameOver) onGameOver();
  }

  // ---- CPU ----
  function scheduleCpu(){
    if(game.turn !== 'cpu' || game.gameOver || ui.cpuTimer) return;
    ui.cpuTimer = setTimeout(() => { ui.cpuTimer = null; cpuTakeTurn(); }, 650);
  }
  function cancelCpu(){
    if(ui.cpuTimer){ clearTimeout(ui.cpuTimer); ui.cpuTimer = null; }
  }
  function cpuTakeTurn(){
    if(!game || game.gameOver || game.turn !== 'cpu') return;
    const move = window.AI.chooseMove(game, ui.level);
    if(!move){ resolveAutoPass(); renderBoard(); if(game.gameOver) onGameOver(); return; }
    commitMove(move.pieceId, move.row, move.col);
  }

  // ---- 操作 ----
  // 地形インフォ（表示のみ）：選んだマスの地形名と効果を盤面下に出す
  function showTerrainInfo(r, c){
    const el = $('terrain-info');
    if(r == null){
      el.classList.remove('has-effect');
      el.textContent = 'マスを選ぶと、その地形の効果を確認できます';
      return;
    }
    const key = R.TERRAIN_MAP[r][c];
    el.classList.toggle('has-effect', key !== 'grass');
    el.innerHTML = '<span class="ti-icon">'+TERRAIN_ICONS[key]+'</span><span><b>'+R.TERRAIN_LABEL[key]+'</b>：'+R.TERRAIN_EFFECT[key]+'</span>';
  }

  function onCellClick(r, c){
    if(!game || game.gameOver) return;
    ui.focus = { row:r, col:c };
    showTerrainInfo(r, c); // 表示のみ。CPU の手番中でも地形は確認できる
    if(game.turn !== 'player') return;
    const clicked = R.pieceAt(game.pieces, r, c);
    const selected = game.pieces.find(p => p.id === ui.selectedId) || null;

    if(selected){
      const target = R.getLegalMoves(selected, game.pieces).find(m => m.row===r && m.col===c);
      if(target){
        ui.history.push(R.cloneGame(game));
        commitMove(selected.id, r, c);
        return;
      }
      if(clicked && clicked.id === selected.id){
        ui.selectedId = null;
      } else if(clicked && clicked.owner === game.turn){
        ui.selectedId = clicked.id;
        window.Sound.play('select');
      } else {
        ui.selectedId = null;
      }
      renderBoard();
      return;
    }

    if(clicked && clicked.owner === game.turn){
      ui.selectedId = clicked.id;
      window.Sound.play('select');
    }
    renderBoard(); // 選択がなくてもフォーカス位置（tabindex）を更新する
  }

  function focusCell(r, c){
    ui.focus = { row:r, col:c };
    document.querySelectorAll('#board .cell').forEach(el => {
      const here = Number(el.dataset.row) === r && Number(el.dataset.col) === c;
      el.tabIndex = here ? 0 : -1;
      if(here) el.focus();
    });
  }

  const ARROWS = { ArrowUp:[-1,0], ArrowDown:[1,0], ArrowLeft:[0,-1], ArrowRight:[0,1] };
  function onCellKey(e, r, c){
    if(ARROWS[e.key]){
      e.preventDefault();
      const [dr, dc] = ARROWS[e.key];
      const nr = Math.min(N-1, Math.max(0, r+dr)), nc = Math.min(N-1, Math.max(0, c+dc));
      focusCell(nr, nc);
      showTerrainInfo(nr, nc);
    } else if(e.key === 'Enter' || e.key === ' '){
      e.preventDefault();
      onCellClick(r, c);
    }
  }

  function undo(){
    if(!ui.history.length) return;
    cancelCpu();
    game = ui.history.pop();
    ui.selectedId = null; ui.lastTrail = null; ui.fx = null; ui.notice = '';
    $('result-overlay').classList.remove('active');
    window.Bgm.play('battle');
    renderBoard();
  }

  function gameInProgress(){ return game && !game.gameOver && game.ply > 0; }

  // ---- 結果 ----
  function resultText(){
    if(game.winner === 'player'){
      return { title:'プレイヤー陣営の勝利！', desc:'CPUの古代ロボット（王）を撃破しました。' };
    }
    if(game.winner === 'cpu'){
      return { title:'CPU陣営の勝利！', desc:'あなたの古代ロボット（王）が撃破されました。' };
    }
    if(game.endReason === 'turnLimit'){
      return { title:'引き分け', desc:'各陣営 ' + R.MAX_TURNS_PER_SIDE + ' 手以内に王を撃破できなかったため、引き分けです。' };
    }
    return { title:'引き分け', desc:'両陣営とも動かせる駒がないため、引き分けです。' };
  }

  function onGameOver(){
    cancelCpu();
    const winner = game.winner;
    window.Bgm.stop();
    window.Sound.play(winner === 'player' ? 'win' : winner === 'cpu' ? 'lose' : 'draw');
    const t = resultText();
    $('resultTitle').textContent = t.title;
    $('resultDesc').textContent = t.desc;
    const overlay = $('result-overlay');
    overlay.classList.toggle('win-player', winner === 'player');
    overlay.classList.toggle('win-cpu', winner === 'cpu');
    overlay.classList.toggle('win-none', winner === null);
    overlay.classList.add('active');
    $('btnRestart').focus();
  }

  // ---- 遊び方 ----
  function renderRules(){
    const rows = Object.entries(R.PIECE_TYPES).map(([key, def]) =>
      '<tr><td class="icon"><span>'+ICONS[key]+'</span></td><td><b>'+def.label+'</b></td><td>HP'+def.hp+'・ATK'+def.atk+'</td><td>'+def.moveText+'</td></tr>'
    ).join('');
    const terrain = Object.keys(R.TERRAIN_LABEL).map(k =>
      '<li><b>'+R.TERRAIN_LABEL[k]+'</b>：'+R.TERRAIN_EFFECT[k]+'</li>'
    ).join('');
    $('rulesBody').innerHTML =
      '<h3>勝利条件</h3><ul><li>相手の<b>古代ロボット（王）</b>を撃破したら勝ち。</li></ul>'
      + '<h3>操作</h3><ul>'
      +   '<li>自分の駒を選ぶ →「● 移動」「⚔ 攻撃」のマスを選ぶ。</li>'
      +   '<li>キーボード：矢印キーでマスを移動、Enter / スペースで決定、Esc で選択解除。</li>'
      +   '<li>「↶ 1手戻す」で、自分の直前の一手（とそれに対するCPUの手）を取り消せます。</li>'
      + '</ul>'
      + '<h3>戦闘</h3><ul>'
      +   '<li>攻撃側が先に攻撃し、生き残った防御側だけが反撃します。</li>'
      +   '<li>防御側を倒したときだけ、攻撃側がそのマスへ進みます。</li>'
      + '</ul>'
      + '<h3>駒</h3><table>'+rows+'</table>'
      + '<h3>地形</h3><ul>'+terrain+'</ul>'
      + '<h3>特別ルール <span class="tentative">（仮ルール）</span></h3><ul>'
      +   '<li>スライムが敵陣の一番奥の列に着くと<b>'+R.PIECE_TYPES[R.PROMOTE_TO].label+'</b>に進化します（HP全快）。</li>'
      +   '<li>動かせる駒がない側は手番をパスします。両陣営とも動けなければ引き分け。</li>'
      +   '<li>各陣営 '+R.MAX_TURNS_PER_SIDE+' 手を過ぎても決着しなければ引き分け。</li>'
      + '</ul>'
      + '<h3>CPU の強さ</h3><ul>'
      +   '<li>やさしい：先を少し読むが、ときどき悪い手を選ぶ。</li>'
      +   '<li>ふつう：自分の手と相手の応手まで読む。</li>'
      +   '<li>つよい：さらに1手先まで読む。</li>'
      + '</ul>';
  }
  let rulesReturnFocus = null;
  function openRules(){
    rulesReturnFocus = document.activeElement;
    $('rules-overlay').classList.add('active');
    $('btnRulesClose').focus();
  }
  function closeRules(){
    $('rules-overlay').classList.remove('active');
    if(rulesReturnFocus && rulesReturnFocus.focus) rulesReturnFocus.focus();
  }

  function renderLegend(){
    $('legend').innerHTML =
      `<span class="chip"><span class="legal-tag move">● 移動</span>空きマスへ移動</span>` +
      `<span class="chip"><span class="legal-tag attack">⚔ 攻撃 -N</span>敵駒を攻撃（Nは与ダメージ）</span>` +
      Object.entries(R.PIECE_TYPES).map(([key, def]) =>
        `<span class="chip"><span class="mini">${ICONS[key]}</span>${def.label}（HP${def.hp}・ATK${def.atk}）</span>`
      ).join('');
  }

  function renderDifficulty(){
    document.querySelectorAll('#title .difficulty button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.level === ui.level));
    });
  }

  // ---- 対局の開始・画面遷移 ----
  function startGame(){
    cancelCpu();
    game = R.createGame();
    ui.selectedId = null; ui.history = []; ui.lastTrail = null; ui.fx = null; ui.notice = '';
    ui.lastAnnouncedTurn = null; ui.focus = { row:N-1, col:3 };
    $('result-overlay').classList.remove('active');
    showTerrainInfo(null);
    renderBoard();
    showScreen('board-screen');
    window.Sound.warmUp();
    window.Bgm.play('battle');
  }

  function showScreen(id){
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $(id).classList.add('active');
  }

  function spawnEmbers(){
    const layer = $('embers');
    for(let i=0; i<16; i++){
      const e = document.createElement('div');
      e.className = 'ember';
      e.style.left = Math.random()*100 + '%';
      e.style.setProperty('--drift', (Math.random()*40 - 20) + 'px');
      e.style.animationDuration = (7 + Math.random()*6) + 's';
      e.style.animationDelay = Math.random()*10 + 's';
      layer.appendChild(e);
    }
  }

  function leaveSplash(){
    if(!$('splash').classList.contains('active')) return;
    showScreen('title');
    window.Bgm.play('title');
    $('btnBoard').focus();
  }

  // ---- 初期化 ----
  spawnEmbers();
  renderLegend();
  renderRules();
  renderDifficulty();
  renderBgmButtons();
  $('splash').addEventListener('click', leaveSplash);
  $('btnBoard').addEventListener('click', startGame);
  $('btnRestart').addEventListener('click', startGame);
  $('btnViewBoard').addEventListener('click', () => {
    $('result-overlay').classList.remove('active');
    focusCell(ui.focus.row, ui.focus.col);
  });
  $('btnUndo').addEventListener('click', undo);
  $('btnNewGame').addEventListener('click', () => {
    if(gameInProgress() && !window.confirm('対局をやり直しますか？（今の対局は失われます）')) return;
    startGame();
  });
  $('btnToTitle').addEventListener('click', () => {
    if(gameInProgress() && !window.confirm('タイトルに戻りますか？（今の対局は失われます）')) return;
    cancelCpu();
    $('result-overlay').classList.remove('active');
    showScreen('title');
    window.Bgm.play('title');
    $('btnBoard').focus();
  });
  $('btnSound').addEventListener('click', () => {
    window.Sound.setEnabled(!window.Sound.isEnabled());
    updateControls();
    window.Sound.play('select');
  });
  const toggleBgm = () => { window.Bgm.setEnabled(!window.Bgm.isEnabled()); renderBgmButtons(); };
  $('btnBgm').addEventListener('click', toggleBgm);
  $('btnBgmTitle').addEventListener('click', toggleBgm);
  $('btnRules').addEventListener('click', openRules);
  $('btnRulesTitle').addEventListener('click', openRules);
  $('btnRulesClose').addEventListener('click', closeRules);
  $('rules-overlay').addEventListener('click', (e) => { if(e.target.id === 'rules-overlay') closeRules(); });
  document.querySelectorAll('#title .difficulty button').forEach(b => {
    b.addEventListener('click', () => {
      ui.level = b.dataset.level;
      try { localStorage.setItem(LEVEL_KEY, ui.level); } catch (e) {}
      renderDifficulty();
    });
  });
  document.addEventListener('keydown', (e) => {
    if($('splash').classList.contains('active') && (e.key === 'Enter' || e.key === ' ')){
      e.preventDefault();
      leaveSplash();
      return;
    }
    if(e.key === 'Escape'){
      if($('rules-overlay').classList.contains('active')){ closeRules(); return; }
      if(game && ui.selectedId != null && $('board-screen').classList.contains('active')){
        ui.selectedId = null;
        renderBoard();
      }
    }
  });
})();
