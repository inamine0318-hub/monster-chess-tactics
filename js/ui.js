// 画面表示と操作。ルールは js/rules.js、CPU の思考は js/ai.js、アイコンは js/icons.js、効果音は js/sound.js。
(function () {
  'use strict';
  const R = window.Rules;
  const N = R.BOARD_SIZE;
  const LEVEL_KEY = 'mct.level';
  const MODE_KEY = 'mct.mode';        // 'cpu'＝CPU対戦／'pvp'＝2人対戦（1台を交代で使う）
  const WINS_KEY = 'mct.wins';        // ステージ別の勝利記録 { ステージ: { easy:true, ... } }
  const TUTORIAL_KEY = 'mct.tutorialSeen';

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
    stage:'random',     // ステージ選択画面で選んだステージ（'random' ならランダム）
    mode:'cpu',         // 'cpu'＝CPU対戦／'pvp'＝2人対戦
  };
  try { const lv = localStorage.getItem(LEVEL_KEY); if(window.AI.LEVELS[lv]) ui.level = lv; } catch (e) {}
  try { if(localStorage.getItem(MODE_KEY) === 'pvp') ui.mode = 'pvp'; } catch (e) {}
  const isPvp = () => ui.mode === 'pvp';
  // 人が操作する手番か（CPU対戦ならプレイヤー側だけ、2人対戦なら両方）
  const humanTurn = () => game && !game.gameOver && (isPvp() || game.turn === 'player');

  // ステージ別の勝利記録（CPU対戦で勝ったときだけ。端末に保存）
  function loadWins(){ try { return JSON.parse(localStorage.getItem(WINS_KEY)) || {}; } catch (e) { return {}; } }
  function saveWin(field, level){
    const w = loadWins();
    w[field] = Object.assign({}, w[field], { [level]: true });
    try { localStorage.setItem(WINS_KEY, JSON.stringify(w)); } catch (e) {}
  }

  // ステージ選択のカードに添える「気をつけること」（表示のみ）
  const STAGE_TIPS = {
    canyon:'橋をふさがれると前に出られない。川を渡れるスライムで道を開こう',
    fortress:'溶岩の上で止まらないように。城壁の内側の森は守りに強い',
    ruins:'魔法陣で一気に敵陣へ。出口に駒を置いて相手のワープをふさげる',
    ice:'氷の上では1マス余分に進む。滑った先を計算してから動こう',
    marsh:'沼で止まると1手休み。格闘家で相手を沼に押し込める',
    temple:'泉の上で手番を終えると回復。泉の取り合いが勝負の分かれ目',
  };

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

  // HP 表示：駒の下端に、残りHPの数だけ小さなハート（減った分は空のハート）。フィギュアには重ねない。
  // 枠の色は残HPの割合で3段階（ミニチュア駒のライフプレートと同じ基準）：緑＝十分／琥珀＝減っている／赤＝危険（ハートが点滅）
  const HEART_PATH = 'M5 8.8 C2 6.6 0 4.7 0 2.7 C0 1.2 1.2 0 2.6 0 C3.6 0 4.4 .5 5 1.4 C5.6 .5 6.4 0 7.4 0 C8.8 0 10 1.2 10 2.7 C10 4.7 8 6.6 5 8.8 Z';
  function buildHpPlate(p, def){
    const st = window.Miniatures ? window.Miniatures.plateState(p.hp, def.hp)
      : { color: p.hp === def.hp ? '#2fe08a' : '#ffb420', crit: p.hp === 1 };
    const hearts = Array.from({ length: def.hp }, (_, i) =>
      '<svg class="heart' + (i < p.hp ? ' lit' : '') + '" viewBox="-1 -1 12 11"><path d="' + HEART_PATH + '"/></svg>'
    ).join('');
    return '<div class="hp-plate' + (st.crit ? ' crit' : '') + '" style="--plate:' + st.color + '" aria-hidden="true">' + hearts + '</div>';
  }

  function sideName(owner){
    if(isPvp()) return owner === 'player' ? '青軍' : '赤軍';
    return owner === 'player' ? '自軍' : 'CPU';
  }
  // 手番表示などに使う陣営名
  function teamName(owner){
    if(isPvp()) return owner === 'player' ? '青陣営（1P）' : '赤陣営（2P）';
    return owner === 'player' ? 'プレイヤー陣営' : 'CPU陣営';
  }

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
    const title = sideName(p.owner) + '：' + def.label + '（HP'+p.hp+' / ATK'+def.atk+'）' + (p.shield ? '・シールドあり' : '')
      + (p.stuck > 0 ? '・沼にはまって次の手番は動けない' : '');
    const shieldBadge = (p.shield ? SHIELD_BADGE : '') + (p.stuck > 0 ? '<div class="stuck-badge" aria-hidden="true"></div>' : '');
    // 【ビジュアル改修・第1段階】ミニチュア駒が用意された駒種（今は戦士のみ）は js/miniatures.js で描く。表示のみ
    if(window.Miniatures && window.Miniatures.has(p.type)){
      const plate = window.Miniatures.plateState(p.hp, def.hp);
      return '<div class="'+cls+' mini'+(plate.crit ? ' hp-crit' : '')+'" data-pid="'+p.id+'" style="'+style+';--plate:'+plate.color+'" title="'+title+'">'
        + window.Miniatures.innerHTML(p, def.hp)
        + shieldBadge
        + '</div>';
    }
    return '<div class="'+cls+'" data-pid="'+p.id+'" style="'+style+'" title="'+title+'">'
      + '<div class="figure-base"></div>'
      + '<div class="figure">'+ICONS[p.type]+'</div>'
      + buildHpPlate(p, def)
      + shieldBadge
      + '</div>';
  }

  // シールドを持っている駒の目印（光る盾）。シールドが発動すると消える
  const SHIELD_BADGE = '<div class="shield-badge" aria-hidden="true"><svg viewBox="0 0 20 22">'
    + '<path d="M10 1 L18 4 L18 11 C18 16.5 14.5 19.8 10 21.2 C5.5 19.8 2 16.5 2 11 L2 4 Z" fill="#cfe9ff" stroke="#0d2a4a" stroke-width="1.4"/>'
    + '<path d="M10 3.4 L15.8 5.6 L15.8 11 C15.8 15 13.4 17.6 10 18.8 C6.6 17.6 4.2 15 4.2 11 L4.2 5.6 Z" fill="#4aa8ff"/>'
    + '<path d="M10 5.6 L10 16.6 M5.6 9.6 L14.4 9.6" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>'
    + '<path d="M4.2 5.6 L10 3.4 L10 9 C7.6 9.4 5.6 10.4 4.2 11.6 Z" fill="#fff" opacity=".35"/>'
    + '</svg></div>';

  const DEFEAT_FX = '<div class="defeat-fx"><div class="burst"></div>' + [0,60,120,180,240,300].map(angle =>
    '<div class="shard-wrap" style="transform:rotate('+angle+'deg)"><div class="shard"></div></div>'
  ).join('') + '</div>';

  function renderBoard(){
    ensureBoard();
    const board = $('board');
    const selected = game.pieces.find(p => p.id === ui.selectedId) || null;
    const legal = selected ? R.getLegalMoves(selected, game.pieces, game.terrain) : [];
    const fx = ui.fx || { movedId:null, attack:null, damagedIds:[], defeatedAt:null, hits:[], mineAt:null, healAt:null };
    const playerCanAct = humanTurn();
    // 手番の表示（台座の発光・待機モーション）は盤面のクラスで切り替える＝手番交代で駒を作り直さない
    board.classList.toggle('turn-player', game.turn === 'player' && !game.gameOver);
    board.classList.toggle('turn-cpu', game.turn === 'cpu' && !game.gameOver);
    // フィールドごとの色合い（見た目だけ）：盤の枠に field-◯◯ クラスを付ける
    const frame = $('board-frame');
    for(const k of R.FIELD_KEYS) frame.classList.toggle('field-' + k, game.field === k);

    for(let r=0; r<N; r++){
      for(let c=0; c<N; c++){
        const cell = cellEls[r*N + c];
        const terrainKey = R.terrainOf(game)[r][c];
        let cls = 'cell terrain-' + terrainKey;
        let title = R.TERRAIN_LABEL[terrainKey] + '：' + R.TERRAIN_EFFECT[terrainKey];
        let aria = (r+1) + '行' + (c+1) + '列、' + R.TERRAIN_LABEL[terrainKey];
        let html = '<div class="mark">' + TERRAIN_ICONS[terrainKey] + '</div>';
        let hasFx = false;
        // 爆発した地雷の跡（爆発前の地雷は表示しない＝見た目では分からない）
        if((game.craters || []).some(m => m.row===r && m.col===c)) html += '<div class="crater"></div>';

        const p = R.pieceAt(game.pieces, r, c);
        if(p){
          const def = R.PIECE_TYPES[p.type];
          aria += '、' + sideName(p.owner) + 'の' + def.label + ' HP' + p.hp + '/' + def.hp + (p.shield ? '、シールドあり' : '') + (p.stuck > 0 ? '、沼にはまって動けない' : '');
        }

        const legalHere = legal.find(m => m.row===r && m.col===c);
        if(legalHere){
          if(legalHere.attack){
            const dmg = R.attackDamage(selected, p, game.terrain);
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
          if(p.owner === game.turn && playerCanAct) cls += ' selectable';
        } else if(fx.defeatedAt && fx.defeatedAt.row===r && fx.defeatedAt.col===c){
          html += DEFEAT_FX;
          hasFx = true;
        }
        if(fx.healAt && fx.healAt.row===r && fx.healAt.col===c){
          html += '<div class="heal-glow"></div>';
          hasFx = true;
        }
        if(fx.mineAt && fx.mineAt.row===r && fx.mineAt.col===c){
          html += '<div class="mine-blast"></div>';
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
    $('tagCpu').textContent = teamName('cpu') + '・残り' + game.pieces.filter(p => p.owner==='cpu').length;
    $('tagPlayer').textContent = teamName('player') + '・残り' + game.pieces.filter(p => p.owner==='player').length;
    const turnNo = Math.min(R.MAX_TURNS_PER_SIDE, Math.floor(game.ply / 2) + 1);
    const modeLabel = isPvp() ? '2人対戦' : window.AI.LEVELS[ui.level].label;
    $('hudCenter').textContent = (R.FIELDS[game.field] ? R.FIELDS[game.field].label + '・' : '') + 'ターン ' + turnNo + ' / ' + R.MAX_TURNS_PER_SIDE + '・' + modeLabel;
    // 隠しアイテムの残り数（場所は見せない）
    $('items-left').textContent = '隠しアイテム残り：💣 地雷 ' + (game.mines || []).length + '・💗 回復 ' + (game.heals || []).length + '・🛡 シールド ' + (game.shields || []).length;

    const banner = $('turn-banner');
    banner.classList.toggle('side-player', game.turn==='player' && playing);
    banner.classList.toggle('side-cpu', game.turn==='cpu' && playing);
    banner.classList.toggle('side-over', !playing);
    banner.classList.toggle('pvp', isPvp()); // 2人対戦では「考えています...」の点滅を出さない
    const announceKey = playing ? game.turn : 'over';
    if(announceKey !== ui.lastAnnouncedTurn){
      ui.lastAnnouncedTurn = announceKey;
      banner.classList.remove('turn-flash');
      void banner.offsetWidth; // リフローさせてアニメーションを再生させる
      banner.classList.add('turn-flash');
    }
    $('notice').textContent = ui.notice;

    if(!playing){ banner.textContent = '対局終了：' + resultText().title; return; }
    if(game.turn === 'cpu' && !isPvp()){
      banner.textContent = 'CPU陣営の手番：考えています'; // 末尾の「...」は CSS で点滅表示
      return;
    }
    const sel = game.pieces.find(p => p.id === ui.selectedId);
    if(sel){
      const def = R.PIECE_TYPES[sel.type];
      banner.textContent = sel.stuck > 0
        ? '選択中：'+def.label+'は沼にはまっていて、この手番は動けません'
        : '選択中：'+def.label+'（HP'+sel.hp+'/'+def.hp+'・ATK'+def.atk+'・'+def.moveText+'）';
      return;
    }
    banner.textContent = teamName(game.turn) + 'の手番：動かす駒を選んでください';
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
    const fx = { movedId: ev.attackerMoved ? ev.attackerId : null, attack:null, damagedIds:[], defeatedAt:null, hits:[], mineAt:null, healAt:null };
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
        fx.hits.push(ev.defenderBlocked
          ? { row:ev.to.row, col:ev.to.col, text:'🛡 防御！', kind:'block' }
          : { row:ev.to.row, col:ev.to.col, text:'-' + ev.dmgToDefender, kind:'dmg' });
        if(!ev.defeated && !ev.ranged){ // 反撃を受けた攻撃側も生存（弓兵の射撃は反撃なし）
          fx.damagedIds.push(ev.attackerId);
          fx.hits.push(ev.attackerBlocked
            ? { row:ev.from.row, col:ev.from.col, text:'🛡 防御！', kind:'block' }
            : { row:ev.from.row, col:ev.from.col, text:'-' + ev.dmgToAttacker, kind:'dmg' });
        }
      }
    }
    if(ev.mine){
      fx.mineAt = { row:ev.mine.row, col:ev.mine.col };
      if(ev.mine.killed){
        fx.defeatedAt = { row:ev.mine.row, col:ev.mine.col };
        fx.hits.push({ row:ev.mine.row, col:ev.mine.col, text:'地雷！撃破', kind:'ko' });
      } else {
        fx.damagedIds.push(ev.attackerId);
        fx.hits.push({ row:ev.mine.row, col:ev.mine.col, text:'地雷！ -' + ev.mine.damage, kind:'dmg' });
      }
    }
    if(ev.shieldGot){
      fx.healAt = { row:ev.shieldGot.row, col:ev.shieldGot.col };
      fx.hits.push({ row:ev.shieldGot.row, col:ev.shieldGot.col, text:'🛡 シールド', kind:'block' });
    }
    if(ev.heal){
      fx.healAt = { row:ev.heal.row, col:ev.heal.col };
      fx.hits.push({ row:ev.heal.row, col:ev.heal.col, text:'回復 +' + ev.heal.amount, kind:'heal' });
    }
    // ステージの仕掛け
    if(ev.slide) fx.hits.push({ row:ev.slide.to.row, col:ev.slide.to.col, text:'すべった！', kind:'block' });
    if(ev.warp){
      fx.healAt = { row:ev.warp.to.row, col:ev.warp.to.col };
      fx.hits.push({ row:ev.warp.to.row, col:ev.warp.to.col, text:'ワープ！', kind:'promo' });
    }
    if(ev.lava){
      const l = ev.lava;
      if(l.killed){
        fx.defeatedAt = { row:l.row, col:l.col };
        fx.hits.push({ row:l.row, col:l.col, text:'溶岩！撃破', kind:'ko' });
      } else if(l.blocked){
        fx.hits.push({ row:l.row, col:l.col, text:'🛡 防御！', kind:'block' });
      } else {
        fx.damagedIds.push(ev.attackerId);
        fx.hits.push({ row:l.row, col:l.col, text:'溶岩 -' + l.damage, kind:'dmg' });
      }
    }
    if(ev.stuck) fx.hits.push({ row:ev.stuck.row, col:ev.stuck.col, text:'はまった！', kind:'dmg' });
    for(const sp of ev.springs || []) fx.hits.push({ row:sp.row, col:sp.col, text:'泉 +' + sp.amount, kind:'heal' });
    // 格闘家の押し出し：押し出された駒の行き先の出来事
    if(ev.push){
      const pu = ev.push, at = pu.to;
      fx.hits.push({ row:at.row, col:at.col, text:'押し出し！', kind:'block' });
      const end = pu.warp ? pu.warp.to : pu.slide ? pu.slide.to : at;
      if(pu.mine) fx.mineAt = { row:pu.mine.row, col:pu.mine.col };
      if((pu.mine && pu.mine.killed) || (pu.lava && pu.lava.killed)){
        fx.defeatedAt = { row:end.row, col:end.col };
        fx.hits.push({ row:end.row, col:end.col, text:(pu.lava && pu.lava.killed ? '溶岩！' : '地雷！') + '撃破', kind:'ko' });
      } else {
        if(pu.lava && !pu.lava.blocked) fx.hits.push({ row:end.row, col:end.col, text:'溶岩 -' + pu.lava.damage, kind:'dmg' });
        if(pu.mine) fx.hits.push({ row:end.row, col:end.col, text:'地雷！ -' + pu.mine.damage, kind:'dmg' });
        if(pu.stuck) fx.hits.push({ row:end.row, col:end.col, text:'はまった！', kind:'dmg' });
        if(pu.warp) fx.hits.push({ row:end.row, col:end.col, text:'ワープ！', kind:'promo' });
      }
    }
    if(ev.promoted){ const at = ev.end || ev.to; fx.hits.push({ row:at.row, col:at.col, text:'進化！', kind:'promo' }); }
    return fx;
  }

  function soundFor(ev){
    if(ev.mine) return 'mine';
    if(ev.push && (ev.push.mine || (ev.push.lava && ev.push.lava.killed))) return 'mine';
    if(ev.lava && !ev.lava.blocked) return 'lava';
    if(ev.warp) return 'warp';
    if(ev.heal) return 'heal';
    if(ev.shieldGot) return 'shield';
    if(ev.defenderBlocked || ev.attackerBlocked) return 'block';
    if(ev.promoted) return 'promote';
    if(ev.defeated) return 'ko';
    if(ev.push) return 'push';
    if(ev.stuck) return 'stuck';
    if(ev.slide) return 'slide';
    if(ev.springs && ev.springs.length && !ev.attack) return 'spring';
    if(ev.attack) return 'attack';
    return 'move';
  }

  // 手番の側に動かせる駒がなければパス（両陣営とも動けなければ rules.js が引き分けにする）
  function resolveAutoPass(){
    for(let i=0; i<2 && !game.gameOver && !R.hasAnyLegalMove(game.pieces, game.turn, game.terrain); i++){
      const who = game.turn;
      R.passTurn(game);
      ui.notice = (isPvp() ? teamName(who) : who === 'player' ? 'あなた' : 'CPU') + 'は動かせる駒がないため、手番をパスしました';
      window.Sound.play('pass');
    }
  }

  function commitMove(pieceId, row, col){
    if(game.turn === 'player' || isPvp()) ui.notice = ''; // お知らせ（地雷など）は人が次に指すまで残す
    const oldRect = capturePieceRect(pieceId);
    const ev = R.applyMove(game, pieceId, row, col);
    ui.selectedId = null;
    ui.lastTrail = { from:ev.from, to:ev.end || ev.to, owner:ev.owner };
    ui.fx = fxFromEvent(ev);
    ui.fxSerial += 1;
    window.Sound.play(soundFor(ev));
    // 隠し仕掛けが発動したら、それより前には戻せない（試しに踏んで場所を探れないように）
    const who = isPvp() ? teamName(ev.owner) : (ev.owner === 'player' ? 'あなた' : 'CPU');
    if(ev.mine){
      ui.history = [];
      ui.notice = who + 'の駒が地雷を踏みました！（爆発より前には戻せません）';
    } else if(ev.heal){
      ui.history = [];
      ui.notice = who + 'の駒が回復アイテムを拾いました！（' + (ev.heal.amount > 0 ? 'HP+' + ev.heal.amount : 'HPは満タンだったので効果なし') + '。拾う前には戻せません）';
    } else if(ev.shieldGot){
      ui.history = [];
      ui.notice = who + 'の駒がシールドを拾いました！' + (ev.shieldGot.already ? '（すでに持っていたので効果なし）' : '（次に受ける攻撃を1回防ぎます）') + '（拾う前には戻せません）';
    } else if(ev.lava){
      ui.notice = who + 'の駒が溶岩に止まりました！' + (ev.lava.blocked ? '（シールドで防いだ）' : '（' + ev.lava.damage + 'ダメージ）');
    } else if(ev.warp){
      ui.notice = who + 'の駒がワープ魔法陣で瞬間移動しました！';
    } else if(ev.slide){
      ui.notice = who + 'の駒が氷ですべりました！';
    } else if(ev.stuck){
      ui.notice = who + 'の駒が沼にはまりました！（次の手番は動けません）';
    } else if(ev.push){
      const pu = ev.push;
      ui.notice = who + 'の格闘家が相手を押し出しました！'
        + (pu.lava ? (pu.lava.killed ? '（溶岩で撃破）' : pu.lava.blocked ? '（溶岩をシールドで防いだ）' : '（溶岩で' + pu.lava.damage + 'ダメージ）') : '')
        + (pu.mine ? '（隠し地雷が爆発）' : '') + (pu.stuck ? '（沼にはまった）' : '') + (pu.warp ? '（ワープした）' : '') + (pu.slide ? '（氷ですべった）' : '');
      if(pu.mine || pu.heal || pu.shieldGot) ui.history = [];
    }
    resolveAutoPass();
    renderBoard();
    flipAnimateMove(pieceId, oldRect);
    ui.fx = null; // 演出は1回だけ再生（軌跡は次の着手まで残す）
    if(game.gameOver) onGameOver();
  }

  // ---- CPU ----
  function scheduleCpu(){
    if(isPvp() || game.turn !== 'cpu' || game.gameOver || ui.cpuTimer) return;
    ui.cpuTimer = setTimeout(() => { ui.cpuTimer = null; cpuTakeTurn(); }, 650);
  }
  function cancelCpu(){
    if(ui.cpuTimer){ clearTimeout(ui.cpuTimer); ui.cpuTimer = null; }
  }
  function cpuTakeTurn(){
    if(!game || game.gameOver || game.turn !== 'cpu' || isPvp()) return;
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
    const key = R.terrainOf(game)[r][c];
    el.classList.toggle('has-effect', key !== 'grass');
    let html = '<span class="ti-icon">'+TERRAIN_ICONS[key]+'</span><span><b>'+R.TERRAIN_LABEL[key]+'</b>：'+R.TERRAIN_EFFECT[key]+'</span>';
    // そのマスに駒がいれば、駒の能力も出す（敵の駒も確認できる）
    const p = R.pieceAt(game.pieces, r, c);
    if(p){
      const def = R.PIECE_TYPES[p.type];
      html += '<span class="ti-piece"><b>' + sideName(p.owner) + 'の' + def.label + '</b>（HP' + p.hp + '/' + def.hp + '・ATK' + def.atk + '）：' + def.moveText
        + (p.shield ? '・シールドあり' : '') + (p.stuck > 0 ? '・沼にはまって次の手番は動けない' : '') + '</span>';
    }
    el.innerHTML = html;
  }

  function onCellClick(r, c){
    if(!game || game.gameOver) return;
    ui.focus = { row:r, col:c };
    showTerrainInfo(r, c); // 表示のみ。CPU の手番中でも地形は確認できる
    if(!humanTurn()) return;
    const clicked = R.pieceAt(game.pieces, r, c);
    const selected = game.pieces.find(p => p.id === ui.selectedId) || null;

    if(selected){
      const target = R.getLegalMoves(selected, game.pieces, game.terrain).find(m => m.row===r && m.col===c);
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
    if(isPvp() && game.winner){
      const loser = game.winner === 'player' ? 'cpu' : 'player';
      return { title:teamName(game.winner) + 'の勝利！', desc:teamName(loser) + 'の古代ロボット（王）を撃破しました。' };
    }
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
    window.Sound.play(winner === null ? 'draw' : (winner === 'player' || isPvp()) ? 'win' : 'lose');
    // CPU対戦で勝ったら、ステージ別の勝利記録に残す
    if(!isPvp() && winner === 'player'){ saveWin(game.field, ui.level); renderStageSelect(); }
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
      +   '<li>マスを選ぶと、盤の下にそのマスの地形と、いる駒の能力が出ます（相手の駒も確認できます）。</li>'
      + '</ul>'
      + '<h3>戦闘</h3><ul>'
      +   '<li>攻撃側が先に攻撃し、生き残った防御側だけが反撃します。</li>'
      +   '<li>防御側を倒したときだけ、攻撃側がそのマスへ進みます。</li>'
      +   '<li><b>弓兵</b>の射撃は離れたマスへの攻撃なので反撃を受けず、倒しても弓兵は動きません。</li>'
      + '</ul>'
      + '<h3>ステージ <span class="tentative">（地形の並び・仕掛けの数値は仮）</span></h3><ul>'
      +   R.FIELD_KEYS.map(k => '<li><b>'+R.FIELDS[k].label+'</b>：'+R.FIELDS[k].text+'</li>').join('')
      +   '<li>対局の前に「ステージを選ぶ」画面で選べます（ランダムも選べます）。</li>'
      + '</ul>'
      + '<h3>駒</h3><table>'+rows+'</table>'
      + '<h3>地形</h3><ul>'+terrain+'</ul>'
      + '<h3>隠し地雷 <span class="tentative">（細かい点は仮ルール）</span></h3><ul>'
      +   '<li>対局ごとにランダムな場所に、各陣営のエリアに'+R.MINES_PER_HALF+'個ずつ（合計'+(R.MINES_PER_HALF*2)+'個）埋まっています。見た目では分かりません。CPU にも分かりません。</li>'
      +   '<li>駒が地雷のマスで止まると爆発し、'+R.MINE_DAMAGE+'ダメージ（森でも軽減なし）。スライドで通り過ぎるだけなら爆発しません。</li>'
      +   '<li>爆発した地雷はなくなり、跡が残ります。爆発より前には「1手戻す」で戻れません。</li>'
      + '</ul>'
      + '<h3>隠し回復アイテム <span class="tentative">（細かい点は仮ルール）</span></h3><ul>'
      +   '<li>対局ごとにランダムな場所に、各陣営のエリアに'+R.HEALS_PER_HALF+'個ずつ（合計'+(R.HEALS_PER_HALF*2)+'個）隠れています。見た目では分からず、CPU にも分かりません。</li>'
      +   '<li>駒がそのマスで止まると拾って HP が'+R.HEAL_AMOUNT+'回復（最大HPまで）。拾われたアイテムはなくなります。通り過ぎるだけでは拾いません。</li>'
      + '</ul>'
      + '<h3>特別ルール <span class="tentative">（仮ルール）</span></h3><ul>'
      +   '<li>スライムが敵陣の一番奥の列に着くと<b>'+R.PIECE_TYPES[R.PROMOTE_TO].label+'</b>に進化します（HP全快）。</li>'
      +   '<li>動かせる駒がない側は手番をパスします。両陣営とも動けなければ引き分け。</li>'
      +   '<li>各陣営 '+R.MAX_TURNS_PER_SIDE+' 手を過ぎても決着しなければ引き分け。</li>'
      + '</ul>'
      + '<h3>隠しシールドアイテム <span class="tentative">（細かい点は仮ルール）</span></h3><ul>'
      +   '<li>対局ごとにランダムな場所に、各陣営のエリアに'+R.SHIELDS_PER_HALF+'個ずつ隠れています。見た目では分からず、CPU にも分かりません。</li>'
      +   '<li>拾った駒には盾のマークが付き、次に敵駒から受けるダメージ（攻撃・反撃）を1回だけ防ぎます。防ぐとマークは消えます。地雷は防げません。重ねて持つことはできません。</li>'
      + '</ul>'
      + '<h3>格闘家の押し出し <span class="tentative">（仮ルール）</span></h3><ul>'
      +   '<li>格闘家が攻撃して相手が生き残ると（反撃のあとも格闘家が生きていれば）、相手を攻撃した向きに1マス押し出します。</li>'
      +   '<li>押し先が盤の外・駒がいる・相手が入れない川のときは押し出しません。押し出された駒も、溶岩・沼・氷・ワープ・隠しアイテムの効果を受けます。</li>'
      + '</ul>'
      + '<h3>2人対戦</h3><ul>'
      +   '<li>タイトル画面で「2人対戦」を選ぶと、1台の端末を交代で使って、青陣営（1P・下側）と赤陣営（2P・上側）で対戦できます。「1手戻す」は直前の1手を取り消します。</li>'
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

  function renderMode(){
    document.querySelectorAll('#title .mode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === ui.mode)));
    $('title').classList.toggle('mode-pvp', isPvp()); // 2人対戦では CPU の強さを隠す
    $('titleNote').textContent = isPvp()
      ? '1台を交代で使います。青陣営（1P・下側）が先手、赤陣営（2P・上側）が後手です。駒をクリック（またはキーボード）で操作してください。'
      : 'CPU陣営は自動で着手します。あなた（プレイヤー陣営）は駒をクリック（またはキーボード）で操作してください。';
  }

  function renderDifficulty(){
    document.querySelectorAll('#title .difficulty button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.level === ui.level));
    });
  }

  // ---- 対局の開始・画面遷移 ----
  // ---- ステージ選択 ----
  function renderStageSelect(){
    const map = (terrain) => '<div class="stage-map" aria-hidden="true">'
      + terrain.map(row => row.map(t => '<i class="terrain-' + t + '"></i>').join('')).join('') + '</div>';
    const wins = loadWins();
    const medals = (key) => {
      const w = wins[key] || {};
      const got = ['easy', 'normal', 'hard'].filter(lv => w[lv]);
      if(!got.length) return '';
      return '<span class="stage-medals" title="CPUに勝った強さ">' + got.map(lv => '<i class="medal ' + lv + '">🏆 ' + window.AI.LEVELS[lv].label + '</i>').join('') + '</span>';
    };
    const card = (key, label, text, terrain) =>
      '<button type="button" class="stage-card field-' + key + '" data-stage="' + key + '">'
      + (terrain ? map(terrain) : '<div class="stage-map random" aria-hidden="true">？</div>')
      + '<b>' + label + '</b>' + medals(key) + '<span>' + text + '</span>'
      + (STAGE_TIPS[key] ? '<span class="stage-tip">💡 ' + STAGE_TIPS[key] + '</span>' : '') + '</button>';
    $('stageList').innerHTML = R.FIELD_KEYS.map(k => card(k, R.FIELDS[k].label, R.FIELDS[k].text, R.FIELDS[k].map)).join('')
      + card('random', 'ランダム', '6つのステージから、毎回ランダムに選ばれる', null);
  }
  function openStageSelect(){
    showScreen('stage-select');
    const cur = document.querySelector('.stage-card[data-stage="' + ui.stage + '"]') || document.querySelector('.stage-card');
    if(cur) cur.focus();
  }

  function startGame(){
    cancelCpu();
    game = R.createGame(null, ui.stage === 'random' ? undefined : ui.stage);
    ui.selectedId = null; ui.history = []; ui.lastTrail = null; ui.fx = null;
    ui.notice = 'ステージ：' + R.FIELDS[game.field].label + '（' + R.FIELDS[game.field].text + '）' + (STAGE_TIPS[game.field] ? ' 💡' + STAGE_TIPS[game.field] : '');
    ui.lastAnnouncedTurn = null; ui.focus = { row:N-1, col:4 };
    $('result-overlay').classList.remove('active');
    showTerrainInfo(null);
    renderBoard();
    showScreen('board-screen');
    window.Sound.warmUp();
    window.Bgm.play('battle');
    // 初めての対局では、遊び方の案内を出す
    let seen = false;
    try { seen = localStorage.getItem(TUTORIAL_KEY) === '1'; } catch (e) {}
    if(!seen) openTutorial();
  }

  // ---- はじめての方への案内（数ページの紙芝居） ----
  const TUTORIAL = [
    { t:'勝利条件', b:'相手の<b>古代ロボット（王・王冠の駒）</b>を倒せば勝ち。自分の王を守りながら攻めよう。' },
    { t:'動かし方', b:'自分の駒を選ぶと、動けるマスに「<b>● 移動</b>」、攻撃できる敵に「<b>⚔ 攻撃 -N</b>」が出ます。そのマスを選べば着手。<br>マスを選ぶと、盤の下に地形と駒の能力が出ます（相手の駒も確認できます）。' },
    { t:'戦闘', b:'攻撃した側が先にダメージを与え、生き残った相手は<b>反撃</b>します。駒の下のハートが残りHP。<br>弓兵の射撃は反撃されません。格闘家は相手を1マス<b>押し出します</b>。' },
    { t:'ステージと隠しアイテム', b:'ステージごとに溶岩・ワープ・氷・沼・泉などの仕掛けがあります。<br>盤には見えない<b>地雷・回復・シールド</b>が隠れています。残りの数は盤の上に出ます。' },
  ];
  let tutorialPage = 0;
  function openTutorial(){
    tutorialPage = 0;
    renderTutorial();
    $('tutorial-overlay').classList.add('active');
    $('btnTutorialNext').focus();
  }
  function renderTutorial(){
    const pg = TUTORIAL[tutorialPage];
    $('tutorialTitle').textContent = 'はじめての方へ（' + (tutorialPage + 1) + ' / ' + TUTORIAL.length + '）：' + pg.t;
    $('tutorialBody').innerHTML = pg.b;
    $('btnTutorialPrev').disabled = tutorialPage === 0;
    $('btnTutorialNext').textContent = tutorialPage === TUTORIAL.length - 1 ? 'はじめる' : '次へ';
  }
  function closeTutorial(){
    $('tutorial-overlay').classList.remove('active');
    try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch (e) {}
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
  if(window.Miniatures) document.body.insertAdjacentHTML('beforeend', window.Miniatures.DEFS); // ミニチュア駒の共有グラデーション
  spawnEmbers();
  renderLegend();
  renderRules();
  renderStageSelect();
  renderDifficulty();
  renderMode();
  renderBgmButtons();
  $('splash').addEventListener('click', leaveSplash);
  $('btnBoard').addEventListener('click', openStageSelect);
  $('stageList').addEventListener('click', (e) => {
    const card = e.target.closest && e.target.closest('.stage-card');
    if(!card) return;
    ui.stage = card.dataset.stage;
    startGame();
  });
  $('btnStageBack').addEventListener('click', () => { showScreen('title'); $('btnBoard').focus(); });
  document.querySelectorAll('#title .mode button').forEach(b => {
    b.addEventListener('click', () => {
      ui.mode = b.dataset.mode;
      try { localStorage.setItem(MODE_KEY, ui.mode); } catch (e) {}
      renderMode();
    });
  });
  $('btnTutorialTitle').addEventListener('click', openTutorial);
  $('btnTutorialPrev').addEventListener('click', () => { if(tutorialPage > 0){ tutorialPage--; renderTutorial(); } });
  $('btnTutorialNext').addEventListener('click', () => {
    if(tutorialPage < TUTORIAL.length - 1){ tutorialPage++; renderTutorial(); } else closeTutorial();
  });
  $('btnTutorialSkip').addEventListener('click', closeTutorial);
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
      if($('tutorial-overlay').classList.contains('active')){ closeTutorial(); return; }
      if(game && ui.selectedId != null && $('board-screen').classList.contains('active')){
        ui.selectedId = null;
        renderBoard();
      }
    }
  });
})();
