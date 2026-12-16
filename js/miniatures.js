// 高級ボードゲーム風ミニチュア駒（ビジュアル改修 第1段階：戦士のみの完成見本）。表示専用。
// ゲームの状態（位置・HP・手番など）は読むだけで、一切変更しない。
// ロールバック：このファイル・css/miniature.css を外し、ui.js の pieceHTML の分岐（Miniatures.has）を消せば元の描画に戻る。
(function (root) {
  'use strict';

  // 陣営色はCSS変数（.piece.player / .piece.cpu）から取る。var() は style 属性で指定する（属性値では効かないブラウザがあるため）
  const F = (v) => 'style="fill:' + v + '"';
  const S = (v, w) => 'style="stroke:' + v + ';stroke-width:' + w + '"';
  const T1 = 'var(--t1)', T2 = 'var(--t2)', T3 = 'var(--t3)';
  const M1 = 'var(--metal1)', M2 = 'var(--metal2)', M3 = 'var(--metal3)';
  const INK = '#120e14';

  // 共有のグラデーション（陣営に依存しない光と影だけ。陣営色は塗りの側で付ける）
  const DEFS = '<svg class="mini-defs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden">'
    + '<defs>'
    // 左上からの光（ハイライト）
    + '<linearGradient id="mct-hl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>'
    // 右下の影
    + '<linearGradient id="mct-sh" x1="0" y1="0" x2="1" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>'
    // 金属の照り返し（上が明るく、下が暗い）
    + '<linearGradient id="mct-metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>'
    // エナメル（盾）の艶：上部の映り込み
    + '<linearGradient id="mct-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".3" stop-color="#fff" stop-opacity=".08"/><stop offset=".31" stop-color="#fff" stop-opacity="0"/></linearGradient>'
    // 台座の側面（黒御影石の円柱：中央が明るく両端が暗い）
    + '<linearGradient id="mct-base-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#07080a"/><stop offset=".3" stop-color="#3b3f47"/><stop offset=".55" stop-color="#262930"/><stop offset="1" stop-color="#050507"/></linearGradient>'
    // 台座の上面（石）
    + '<radialGradient id="mct-base-top" cx=".42" cy=".35" r=".75"><stop offset="0" stop-color="#5a5f69"/><stop offset=".6" stop-color="#2b2e35"/><stop offset="1" stop-color="#15171b"/></radialGradient>'
    // ライフプレートの縁（真鍮）
    + '<linearGradient id="mct-brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#c99a3c"/><stop offset="1" stop-color="#6b4a12"/></linearGradient>'
    + '</defs></svg>';

  // ---- 戦士：大剣を掲げ、紋章入りのカイトシールドを構える重装騎士（羽根飾りのグレートヘルム） ----
  // viewBox 60x80、足元が y≈78。左上からの光を想定。
  const WARRIOR = '<svg viewBox="0 0 60 80" stroke-linejoin="round" stroke-linecap="round">'
    // マント（陣営色の布・背面）
    + '<path d="M20 29 C16 40 13 56 12 70 C16 73 20 71 23 73 C27 71 31 74 35 72 C39 74 43 71 47 72 C45 58 43 42 40 29 Z" '+F(T3)+' stroke="'+INK+'" stroke-width=".8"/>'
    + '<path d="M20 29 C16 40 13 56 12 70 C16 73 20 71 23 73 C27 71 31 74 35 72 C39 74 43 71 47 72 C45 58 43 42 40 29 Z" fill="url(#mct-sh)"/>'
    + '<path d="M22 32 C19 44 17 56 16.5 68" fill="none" '+S(T2, 1.4)+' opacity=".7"/>'
    // 脚（すね当て）とブーツ
    + '<path d="M23 54 L29 54 L28.6 72 L23.6 72 Z" '+F(M2)+' stroke="'+INK+'" stroke-width=".7"/>'
    + '<path d="M31 54 L37 54 L36.4 72 L31.4 72 Z" '+F(M2)+' stroke="'+INK+'" stroke-width=".7"/>'
    + '<path d="M23 54 L29 54 L28.6 72 L23.6 72 Z" fill="url(#mct-metal)"/><path d="M31 54 L37 54 L36.4 72 L31.4 72 Z" fill="url(#mct-metal)"/>'
    + '<ellipse cx="26" cy="62" rx="2.8" ry="2.1" '+F(M1)+' stroke="'+INK+'" stroke-width=".6"/><ellipse cx="34" cy="62" rx="2.8" ry="2.1" '+F(M1)+' stroke="'+INK+'" stroke-width=".6"/>'
    + '<path d="M22.6 71 L29 71 L29.4 77 C27 78.6 24 78.6 21.4 77.6 Z" fill="#2c2420" stroke="'+INK+'" stroke-width=".7"/>'
    + '<path d="M31 71 L37.4 71 L38.6 77.6 C36 78.6 33 78.6 30.6 77 Z" fill="#2c2420" stroke="'+INK+'" stroke-width=".7"/>'
    // 胸当て（磨いた金属）
    + '<path d="M19 31 C19 28 22 26 30 26 C38 26 41 28 41 31 L40 46 C39 50 35 53 30 53 C25 53 21 50 20 46 Z" '+F(M2)+' stroke="'+INK+'" stroke-width=".8"/>'
    + '<path d="M19 31 C19 28 22 26 30 26 C38 26 41 28 41 31 L40 46 C39 50 35 53 30 53 C25 53 21 50 20 46 Z" fill="url(#mct-metal)"/>'
    + '<path d="M30 27 L30 39" fill="none" '+S(M1, .9)+' opacity=".9"/>'
    // 陣営色の陣羽織（タバード）と紋章
    + '<path d="M23 40 L37 40 L38.6 62 L34 59.6 L30 63 L26 59.6 L21.4 62 Z" '+F(T2)+' stroke="'+INK+'" stroke-width=".8"/>'
    + '<path d="M23 40 L37 40 L38.6 62 L34 59.6 L30 63 L26 59.6 L21.4 62 Z" fill="url(#mct-sh)"/>'
    + '<path d="M24 41 L26.5 41 L24.8 58" fill="none" '+S(T1, 1)+' opacity=".75"/>'
    + '<path d="M30 44 L33 48.5 L30 53 L27 48.5 Z" '+F(M1)+' stroke="'+INK+'" stroke-width=".5"/>'
    // 革のベルトと金具
    + '<rect x="21" y="38.6" width="18" height="3.2" rx="1" fill="#3d2a1a" stroke="'+INK+'" stroke-width=".6"/>'
    + '<rect x="28.3" y="38.9" width="3.4" height="2.6" rx=".5" '+F(M1)+' stroke="'+INK+'" stroke-width=".5"/>'
    // 剣を掲げる右腕（籠手）
    + '<path d="M37.5 30 C40 26 42 22 44 18.6 L47.4 20.4 C45.6 24.4 43.6 28.4 41.6 32 Z" '+F(M3)+' stroke="'+INK+'" stroke-width=".7"/>'
    + '<path d="M38.6 29.4 C40.6 26 42.4 22.6 44.4 19.4" fill="none" '+S(M1, .7)+' opacity=".7"/>'
    // 大剣：柄・鍔・刀身（天に向けて掲げる＝遠目でも分かるシルエット）
    + '<path d="M44.6 19.6 L46.3 20.5 L44.8 23.6 L43.1 22.7 Z" fill="#3d2a1a" stroke="'+INK+'" stroke-width=".5"/>'
    + '<circle cx="43.5" cy="24.2" r="1.4" '+F(M1)+' stroke="'+INK+'" stroke-width=".5"/>'
    + '<circle cx="45.6" cy="19.6" r="2.3" '+F(M2)+' stroke="'+INK+'" stroke-width=".6"/>'
    + '<path d="M45.3 16.9 L54.3 0.6 L56.9 1.5 L47.9 18.3 Z" '+F(M1)+' stroke="'+INK+'" stroke-width=".7"/>'
    + '<path d="M46.5 17.4 L55.4 1.1" fill="none" '+S(M3, .55)+'/>'
    + '<path d="M45.9 17 L54.6 1" fill="none" stroke="#fff" stroke-width=".5" opacity=".85"/>'
    + '<path d="M41.8 17.4 L42.7 15.7 L50.4 19.7 L49.5 21.4 Z" '+F(M2)+' stroke="'+INK+'" stroke-width=".6"/>'
    + '<path d="M41.8 17.4 L42.7 15.7 L50.4 19.7 L49.5 21.4 Z" fill="url(#mct-metal)"/>'
    // 肩当て（重ねた装甲板）
    + '<path d="M13.6 31.4 C13.6 26.2 17.8 23.8 22.6 24.8 C24.8 25.8 25.2 29 24.2 32.2 C21 33.4 16.8 34.2 13.6 33.4 Z" '+F(M2)+' stroke="'+INK+'" stroke-width=".7"/>'
    + '<path d="M46.4 31.4 C46.4 26.2 42.2 23.8 37.4 24.8 C35.2 25.8 34.8 29 35.8 32.2 C39 33.4 43.2 34.2 46.4 33.4 Z" '+F(M2)+' stroke="'+INK+'" stroke-width=".7"/>'
    + '<path d="M13.6 31.4 C13.6 26.2 17.8 23.8 22.6 24.8 C24.8 25.8 25.2 29 24.2 32.2 C21 33.4 16.8 34.2 13.6 33.4 Z" fill="url(#mct-metal)"/>'
    + '<path d="M46.4 31.4 C46.4 26.2 42.2 23.8 37.4 24.8 C35.2 25.8 34.8 29 35.8 32.2 C39 33.4 43.2 34.2 46.4 33.4 Z" fill="url(#mct-metal)"/>'
    + '<path d="M38 29.6 C40.8 30.6 43.6 30.8 46.2 30.2" fill="none" '+S(M3, .6)+'/>'
    // 羽根飾り（陣営色・兜の後ろへなびく）
    + '<path d="M30 8 C28.6 2.6 23.4 0 17.6 1.4 C21 2.6 22.8 4.8 23.4 7.4 C21.2 7 19 8 17.8 9.8 C21.8 9.2 25.6 9.8 28.6 11 Z" '+F(T1)+' stroke="'+INK+'" stroke-width=".7"/>'
    + '<path d="M29 9 C26 6 22.6 4.4 19.4 4.2" fill="none" '+S(T2, .8)+'/>'
    // グレートヘルム（T字の覗き穴から陣営色の眼光）
    + '<path d="M24.4 14.4 C24.4 9.2 26.8 6.4 30 6.4 C33.2 6.4 35.6 9.2 35.6 14.4 L35.6 21.2 C35.6 23.8 33.4 25.4 30 25.4 C26.6 25.4 24.4 23.8 24.4 21.2 Z" '+F(M2)+' stroke="'+INK+'" stroke-width=".8"/>'
    + '<path d="M24.4 14.4 C24.4 9.2 26.8 6.4 30 6.4 C33.2 6.4 35.6 9.2 35.6 14.4 L35.6 21.2 C35.6 23.8 33.4 25.4 30 25.4 C26.6 25.4 24.4 23.8 24.4 21.2 Z" fill="url(#mct-metal)"/>'
    + '<path d="M30 6.6 L30 13.4" fill="none" '+S(M1, 1)+'/>'
    + '<rect x="25.6" y="14" width="8.8" height="1.9" rx=".5" fill="#07060a"/>'
    + '<rect x="29.25" y="14" width="1.5" height="6.6" rx=".4" fill="#07060a"/>'
    + '<rect x="26.4" y="14.5" width="2.4" height=".9" rx=".4" '+F(T1)+'/><rect x="31.2" y="14.5" width="2.4" height=".9" rx=".4" '+F(T1)+'/>'
    + '<circle cx="26" cy="21.6" r=".5" '+F(M1)+'/><circle cx="34" cy="21.6" r=".5" '+F(M1)+'/>'
    // カイトシールド（陣営色のエナメル＋金属の縁＋紋章）
    + '<path d="M7.6 31 C7.6 28.4 10.2 26.8 15.4 26.8 C20.6 26.8 23.2 28.4 23.2 31 L23.2 43 C23.2 50.2 19.6 55.2 15.4 58.4 C11.2 55.2 7.6 50.2 7.6 43 Z" '+F(T2)+' stroke="'+INK+'" stroke-width=".9"/>'
    + '<path d="M7.6 31 C7.6 28.4 10.2 26.8 15.4 26.8 C20.6 26.8 23.2 28.4 23.2 31 L23.2 43 C23.2 50.2 19.6 55.2 15.4 58.4 C11.2 55.2 7.6 50.2 7.6 43 Z" fill="url(#mct-sh)"/>'
    + '<path d="M9.2 31.4 C9.2 29.6 11.4 28.4 15.4 28.4 C19.4 28.4 21.6 29.6 21.6 31.4 L21.6 43 C21.6 49.2 18.6 53.6 15.4 56.4 C12.2 53.6 9.2 49.2 9.2 43 Z" fill="none" '+S(M2, 1.5)+'/>'
    + '<rect x="14.3" y="30" width="2.2" height="23" rx=".5" '+F(M1)+' stroke="'+INK+'" stroke-width=".5"/>'
    + '<rect x="10.2" y="36.4" width="10.4" height="2.2" rx=".5" '+F(M1)+' stroke="'+INK+'" stroke-width=".5"/>'
    + '<circle cx="15.4" cy="37.5" r="2.2" '+F(T1)+' stroke="'+INK+'" stroke-width=".6"/>'
    + '<circle cx="14.8" cy="36.9" r=".7" fill="#fff" opacity=".85"/>'
    + '<path d="M7.6 31 C7.6 28.4 10.2 26.8 15.4 26.8 C20.6 26.8 23.2 28.4 23.2 31 L23.2 43 C23.2 50.2 19.6 55.2 15.4 58.4 C11.2 55.2 7.6 50.2 7.6 43 Z" fill="url(#mct-gloss)"/>'
    + '</svg>';

  const FIGURES = { ROOK: WARRIOR };

  // 台座：黒御影石の円柱＋陣営色に発光する縁＋前面のライフプレート（残HPのセグメントと数字）
  // viewBox 100x36。上面の楕円の中心 y=10、前面（側面）は y≈19〜33。
  const HEART = 'M5 8.8 C2 6.6 0 4.7 0 2.7 C0 1.2 1.2 0 2.6 0 C3.6 0 4.4 .5 5 1.4 C5.6 .5 6.4 0 7.4 0 C8.8 0 10 1.2 10 2.7 C10 4.7 8 6.6 5 8.8 Z';
  function baseSVG(hp, maxHp){
    // ハートを横に並べる（残りHP＝赤いハート、減った分＝空のハート）
    const size = Math.min(8.6, 48 / maxHp - 1.2);           // 1個の幅（最大HPが多いほど小さく）
    const step = size + 1.2;
    const x0 = 50 - (step * maxHp - 1.2) / 2;
    const k = size / 10;
    let hearts = '';
    for(let i = 0; i < maxHp; i++){
      const lit = i < hp;
      const tx = (x0 + i * step).toFixed(2), ty = (25.6 - 4.4 * k).toFixed(2);
      hearts += '<path class="heart'+(lit ? ' lit' : '')+'" transform="translate('+tx+' '+ty+') scale('+k.toFixed(3)+')" d="'+HEART+'" '
        + (lit ? 'fill="#ff4d6d" stroke="#5a0a1a" stroke-width="1"' : 'fill="#2a2630" stroke="#6b6474" stroke-width="1"')+'/>';
    }
    return '<svg viewBox="0 0 100 36" aria-hidden="true">'
      // 側面（円柱）
      + '<path d="M4 10 L4 24 A46 9 0 0 0 96 24 L96 10 A46 9 0 0 1 4 10 Z" fill="url(#mct-base-side)" stroke="'+INK+'" stroke-width=".8"/>'
      // 下縁の発光（陣営色）
      + '<path d="M4 24 A46 9 0 0 0 96 24" fill="none" '+S('var(--glow)', 4.5)+' opacity=".35"/>'
      + '<path d="M4 24 A46 9 0 0 0 96 24" fill="none" '+S('var(--glow)', 1.6)+'/>'
      // 上面（石）＋金属の面取り＋発光する縁
      + '<ellipse cx="50" cy="10" rx="46" ry="9" fill="url(#mct-base-top)"/>'
      + '<ellipse cx="50" cy="10" rx="46" ry="9" fill="none" '+S('var(--glow)', 1.4)+'/>'
      + '<ellipse cx="50" cy="10" rx="41.5" ry="7.4" fill="none" '+S(M2, .7)+' opacity=".55"/>'
      + '<ellipse cx="44" cy="7.6" rx="22" ry="3" fill="#fff" opacity=".06"/>'
      // ライフプレート（真鍮の枠・状態色に光る溝・ハート）
      + '<g class="life-plate">'
      +   '<rect x="22" y="19.6" width="56" height="12" rx="2.6" fill="url(#mct-brass)" stroke="'+INK+'" stroke-width=".7"/>'
      +   '<rect x="23.4" y="21" width="53.2" height="9.2" rx="1.8" fill="#0b0a0d"/>'
      +   '<rect x="23.4" y="21" width="53.2" height="9.2" rx="1.8" fill="none" '+S('var(--plate)', .9)+'/>'
      +   '<rect x="23.4" y="21" width="53.2" height="9.2" rx="1.8" '+F('var(--plate)')+' opacity=".18"/>'
      +   hearts
      + '</g>'
      + '</svg>';
  }

  // ライフプレートの色（残HPの割合で3段階）：緑＝十分／琥珀＝減っている／赤＝危険（点滅）
  function plateState(hp, maxHp){
    const ratio = hp / maxHp;
    if(ratio > 0.7) return { color:'#2fe08a', crit:false };
    if(ratio > 0.34) return { color:'#ffb420', crit:false };
    return { color:'#ff3340', crit:true };
  }

  root.Miniatures = {
    DEFS,
    plateState,
    has(type){ return Object.prototype.hasOwnProperty.call(FIGURES, type); },
    // .piece の中身（陣営の発光・台座・フィギュア）
    innerHTML(p, maxHp){
      return '<div class="mini-glow"></div>'
        + '<div class="mini-body">'
        +   '<div class="mini-base">' + baseSVG(p.hp, maxHp) + '</div>'
        +   '<div class="figure">' + FIGURES[p.type] + '</div>'
        + '</div>';
    },
  };
})(window);
