// 駒・地形のアイコン（SVG 文字列）。表示専用。
// ---- アイコン（鮮やかな陣営カラー＋ベジェ曲線シルエット＋表情＋白フチ取り） ----
const T1 = 'var(--t1,#9fe8ff)', T2 = 'var(--t2,#4a6fd8)', T3 = 'var(--t3,#223166)';
const RED = '#ff3b3b', WHITE = '#ffffff', GOLD = '#ffd23f', STEEL_L = '#e7eaf2', STEEL_D = '#8890a0', DARK = '#141018', SHADOW = 'rgba(0,0,0,.3)';
const METAL1 = 'var(--metal1,#e7eaf2)', METAL2 = 'var(--metal2,#aab6c9)', METAL3 = 'var(--metal3,#5b6678)'; // 陣営別マテリアル（player=シルバー／cpu=ゴールド）
const SVG_OPEN = '<svg viewBox="0 0 24 34" stroke="'+DARK+'" stroke-width="0.6" stroke-linejoin="round" stroke-linecap="round">';
const ICONS = {
  // 古代ロボット：重厚な装甲ボディ・光る赤いモノアイ・肩のキャノン砲
  KING: SVG_OPEN
    + '<ellipse cx="12" cy="31.4" rx="7.6" ry="2.6" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M9 24 C8.3 24 7.8 24.6 7.8 25.4 L7.3 29.5 C7.2 30.3 7.8 30.8 8.6 30.8 L10.4 30.8 C11 30.8 11.3 30.3 11.2 29.6 L10.6 25.2 C10.5 24.5 10 24 9.3 24 Z" fill="'+T3+'"/>'
    + '<path d="M15 24 C15.7 24 16.2 24.6 16.2 25.4 L16.7 29.5 C16.8 30.3 16.2 30.8 15.4 30.8 L13.6 30.8 C13 30.8 12.7 30.3 12.8 29.6 L13.4 25.2 C13.5 24.5 14 24 14.7 24 Z" fill="'+T3+'"/>'
    + '<path d="M7 24 C6 24 5.4 22.8 5.8 21 L6.6 14.5 C7 12 9 10.3 12 10.3 C15 10.3 17 12 17.4 14.5 L18.2 21 C18.6 22.8 18 24 17 24 Z" fill="'+T2+'"/>'
    + '<path d="M6.6 14.5 C7.3 13 9.3 12 12 12 C14.7 12 16.7 13 17.4 14.5 L17.7 16.6 C15.2 15.3 8.8 15.3 6.3 16.6 Z" fill="'+T1+'"/>'
    + '<ellipse cx="6.4" cy="14.4" rx="2.2" ry="2.7" fill="'+T1+'"/><ellipse cx="17.6" cy="14.4" rx="2.2" ry="2.7" fill="'+T1+'"/>'
    + '<rect x="17" y="10.6" width="3.6" height="7" rx="1.7" fill="'+STEEL_D+'" transform="rotate(16 18.8 14.1)"/>'
    + '<rect x="17.4" y="11" width="1.1" height="6.2" rx="0.55" fill="'+STEEL_L+'" transform="rotate(16 18.8 14.1)"/>'
    + '<circle cx="19.5" cy="11" r="1.2" fill="'+DARK+'" transform="rotate(16 18.8 14.1)"/>'
    + '<path d="M8.2 4.6 C8.2 2.4 9.8 1 12 1 C14.2 1 15.8 2.4 15.8 4.6 L15.8 7.8 C15.8 9.6 14.2 10.4 12 10.4 C9.8 10.4 8.2 9.6 8.2 7.8 Z" fill="'+T2+'"/>'
    + '<path d="M8.6 4.6 C8.9 3 10.2 2 12 2 C13.8 2 15.1 3 15.4 4.6 L15.5 5.6 C13 4.6 11 4.6 8.5 5.6 Z" fill="'+T1+'"/>'
    + '<circle cx="12" cy="6.6" r="2.6" fill="'+RED+'" opacity="0.35" stroke="none"/>'
    + '<circle cx="12" cy="6.6" r="1.7" fill="'+RED+'" stroke="none"/>'
    + '<circle cx="12" cy="6.6" r="2.1" fill="none" stroke="'+DARK+'" stroke-width="0.7"/>'
    + '<circle cx="12" cy="6.6" r="0.6" fill="'+WHITE+'" stroke="none"/>'
    + '<rect x="11.3" y="0" width="1.4" height="1.4" fill="'+DARK+'" stroke="none"/><circle cx="12" cy="0" r="1" fill="'+GOLD+'" stroke="none"/>'
    + '</svg>',
  // 大魔法使い：深く被ったとんがり帽子・たなびくマント・光る宝石の杖
  QUEEN: SVG_OPEN
    + '<ellipse cx="12" cy="31.6" rx="7.6" ry="2.6" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M6 15 C6 11.5 8.8 13 12 13 C15.2 13 18 11.5 18 15 L20.4 28.5 C20.8 30.2 19.3 30.6 17.6 29.7 L12 26.7 L6.4 29.7 C4.7 30.6 3.2 30.2 3.6 28.5 Z" fill="'+T2+'"/>'
    + '<path d="M7.4 16 C9 15 15 15 16.6 16 L17 19 C13.5 17.6 10.5 17.6 7 19 Z" fill="'+T1+'"/>'
    + '<circle cx="10" cy="14.6" r="0.5" fill="'+WHITE+'" stroke="none"/><circle cx="14" cy="14.6" r="0.5" fill="'+WHITE+'" stroke="none"/>'
    + '<ellipse cx="12" cy="13.4" rx="6.4" ry="1.6" fill="'+T3+'"/>'
    + '<path d="M15 1 C10.5 2 6.6 9 7 13 C9.6 11.2 14.4 11.2 17 13 C17.2 8.6 16.4 3.4 15 1 Z" fill="'+T2+'"/>'
    + '<path d="M8 10.4 C9.8 9.6 14.2 9.6 16 10.4 L16.3 12.2 C13.6 11 10.4 11 7.7 12.2 Z" fill="'+T1+'"/>'
    + '<ellipse cx="12" cy="12.6" rx="6" ry="0.9" fill="'+GOLD+'" stroke="none" opacity="0.9"/>'
    + '<rect x="19.6" y="11" width="1.3" height="17" rx="0.65" fill="'+STEEL_D+'" transform="rotate(8 20.2 19)"/>'
    + '<circle cx="20.3" cy="9.8" r="2.4" fill="'+GOLD+'" opacity="0.4" stroke="none"/>'
    + '<circle cx="20.3" cy="9.8" r="1.5" fill="'+GOLD+'" stroke="none"/>'
    + '<circle cx="20.3" cy="9.8" r="0.6" fill="'+WHITE+'" stroke="none"/>'
    + '</svg>',
  // 戦士（Phase1完成見本）：立体的な胸当て・肩当て・羽根飾りの兜・エッジの効いたロングソード・紋章入りカイトシールド。
  // 左斜め上からの統一光源を想定し、各パーツにハイライト（左上）／シェード（右下）を描き分け、陣営別マテリアル（player=シルバー／cpu=ゴールド）で金属部を区別。
  ROOK: SVG_OPEN
    + '<ellipse cx="12" cy="31.4" rx="7.6" ry="2.6" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M8.6 24 C7.9 24 7.4 24.6 7.5 25.4 L7.9 29.4 C8 30.2 8.6 30.7 9.4 30.7 L10.6 30.7 C11.2 30.7 11.5 30.2 11.4 29.5 L11 25.2 C10.9 24.5 10.4 24 9.7 24 Z" fill="'+T3+'"/>'
    + '<path d="M15.4 24 C16.1 24 16.6 24.6 16.5 25.4 L16.1 29.4 C16 30.2 15.4 30.7 14.6 30.7 L13.4 30.7 C12.8 30.7 12.5 30.2 12.6 29.5 L13 25.2 C13.1 24.5 13.6 24 14.3 24 Z" fill="'+T3+'"/>'
    + '<rect x="7.6" y="23.6" width="3.6" height="1.1" rx="0.5" fill="'+METAL2+'" stroke="none"/><rect x="12.8" y="23.6" width="3.6" height="1.1" rx="0.5" fill="'+METAL2+'" stroke="none"/>'
    + '<path d="M6.4 23.6 C5.4 23.6 4.8 22.2 5.4 20.2 L6.6 14.8 C7.2 12 9.4 10.6 12 10.6 C14.6 10.6 16.8 12 17.4 14.8 L18.6 20.2 C19.2 22.2 18.6 23.6 17.6 23.6 Z" fill="'+T2+'"/>'
    + '<path d="M7.2 15.2 C8 19 7.9 21.8 7 23.2 C6.3 22.3 6.1 20.6 6.6 18.2 Z" fill="'+T3+'" opacity="0.55"/>'
    + '<path d="M7 15 C8.3 13.4 10 12.6 11.8 12.6 C13.1 12.6 14.3 13 15.3 14 L14.9 15.7 C13.1 14.3 10.4 14.2 7.4 16.2 Z" fill="'+T1+'"/>'
    + '<rect x="6.6" y="20.6" width="10.8" height="1.6" rx="0.6" fill="'+METAL2+'" stroke="none"/>'
    + '<rect x="6.6" y="20.6" width="10.8" height="0.6" rx="0.3" fill="'+METAL1+'" stroke="none" opacity="0.8"/>'
    + '<path d="M2 13 C2 11.6 3 10.8 4.6 10.8 C6.2 10.8 7.2 11.6 7.2 13 L7.2 19 C7.2 21.6 5.8 23.4 4.6 24.2 C3.4 23.4 2 21.6 2 19 Z" fill="'+T1+'"/>'
    + '<path d="M2 13 C2 11.6 3 10.8 4.6 10.8 C5.6 10.8 6.4 11.2 6.9 11.9 L6.6 14 C5.4 12.9 3.6 12.8 2.1 13.6 Z" fill="'+WHITE+'" opacity="0.3" stroke="none"/>'
    + '<path d="M5 22.4 C6 21 6.6 19.4 6.6 17.6 L4.6 17.6 C4.2 19.4 4.3 21 5 22.4 Z" fill="'+T3+'" opacity="0.5" stroke="none"/>'
    + '<path d="M4.6 14.2 L6 16.6 L4.6 19 L3.2 16.6 Z" fill="'+METAL1+'" stroke="none"/>'
    + '<path d="M4.6 15.1 L5.4 16.6 L4.6 18.1 L3.8 16.6 Z" fill="'+METAL2+'" stroke="none"/>'
    + '<path d="M14.4 15.6 L13 15 L18.4 1.4 L19.6 1.9 Z" fill="'+METAL2+'"/>'
    + '<path d="M14.1 15.3 L13.6 15.1 L18.6 2.3 L19.1 2.5 Z" fill="'+METAL1+'"/>'
    + '<rect x="12.6" y="14.4" width="3.6" height="1.1" rx="0.5" fill="'+METAL2+'" transform="rotate(-20 14.4 15)"/>'
    + '<rect x="12.2" y="15.4" width="1.1" height="3.2" rx="0.5" fill="'+DARK+'" transform="rotate(-20 12.7 17)"/>'
    + '<circle cx="12" cy="18.8" r="0.8" fill="'+METAL1+'" stroke="none" transform="rotate(-20 12.7 17)"/>'
    + '<path d="M7.6 10.8 C7.6 7 9.4 4.4 12 4.4 C14.6 4.4 16.4 7 16.4 10.8 C16.4 11.6 15.8 12 15 12 L9 12 C8.2 12 7.6 11.6 7.6 10.8 Z" fill="'+T2+'"/>'
    + '<path d="M8.3 8.8 C9.1 6.6 10.3 5.4 11.7 5.4 C12.8 5.4 13.7 6.1 14.4 7.2 L14 8.8 C12.6 7.4 10.6 7.4 8.7 9.2 Z" fill="'+T1+'"/>'
    + '<rect x="8.2" y="8.9" width="7.6" height="0.8" rx="0.4" fill="'+METAL2+'" stroke="none"/>'
    + '<rect x="8.6" y="9.2" width="6.8" height="1.6" rx="0.6" fill="'+DARK+'" stroke="none"/>'
    + '<circle cx="10.2" cy="10" r="0.5" fill="'+RED+'" stroke="none"/><circle cx="13.8" cy="10" r="0.5" fill="'+RED+'" stroke="none"/>'
    + '<path d="M12.2 4.8 C13.4 2.6 12.8 0.2 10.6 0 C11.9 1.6 11.4 3.2 10.1 4.4 Z" fill="'+METAL3+'" opacity="0.6" stroke="none"/>'
    + '<path d="M12 4.6 C13 2.6 12.4 0.4 10.4 0.2 C11.6 1.6 11.2 3 10 4.2 C11 3.6 11.6 4 12 4.6 Z" fill="'+METAL1+'" stroke="none"/>'
    + '</svg>',
  // 槍兵：鎧をまとい、長い穂先の槍を斜めに構える精悍な前衛
  BISHOP: SVG_OPEN
    + '<ellipse cx="12" cy="31.4" rx="7.6" ry="2.6" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M8.8 24 C8.1 24 7.6 24.6 7.7 25.4 L8.1 29.3 C8.2 30.1 8.7 30.6 9.4 30.6 L10.5 30.6 C11.1 30.6 11.4 30.1 11.3 29.4 L11 25.1 C10.9 24.5 10.4 24 9.7 24 Z" fill="'+T3+'"/>'
    + '<path d="M15.2 24 C15.9 24 16.4 24.6 16.3 25.4 L15.9 29.3 C15.8 30.1 15.3 30.6 14.6 30.6 L13.5 30.6 C12.9 30.6 12.6 30.1 12.7 29.4 L13 25.1 C13.1 24.5 13.6 24 14.3 24 Z" fill="'+T3+'"/>'
    + '<path d="M7.2 23.4 C6.3 23.4 5.8 22.1 6.3 20.3 L7.3 15 C7.8 12.3 9.6 10.8 12 10.8 C14.4 10.8 16.2 12.3 16.7 15 L17.7 20.3 C18.2 22.1 17.7 23.4 16.8 23.4 Z" fill="'+T2+'"/>'
    + '<path d="M7.8 15.2 C9 13.6 10.4 12.8 12 12.8 C13.6 12.8 15 13.6 16.2 15.2 L16.4 17 C13.6 15.7 10.4 15.7 7.6 17 Z" fill="'+T1+'"/>'
    + '<path d="M8.4 10.6 C8.4 7.4 9.9 5 12 5 C14.1 5 15.6 7.4 15.6 10.6 C15.6 11.3 15.1 11.6 14.4 11.6 L9.6 11.6 C8.9 11.6 8.4 11.3 8.4 10.6 Z" fill="'+T2+'"/>'
    + '<path d="M9 8.8 C9.7 7.2 10.7 6.4 12 6.4 C13.3 6.4 14.3 7.2 15 8.8 L15.1 9.6 C12.9 8.8 11.1 8.8 8.9 9.6 Z" fill="'+T1+'"/>'
    + '<ellipse cx="10.2" cy="9.6" rx="0.6" ry="0.8" fill="'+DARK+'" stroke="none"/><ellipse cx="13.8" cy="9.6" rx="0.6" ry="0.8" fill="'+DARK+'" stroke="none"/>'
    + '<circle cx="10.4" cy="9.3" r="0.22" fill="'+WHITE+'" stroke="none"/><circle cx="14" cy="9.3" r="0.22" fill="'+WHITE+'" stroke="none"/>'
    + '<path d="M17.3 20.6 L16.3 19.6 L3.6 2.6 L4.8 1.8 Z" fill="'+STEEL_D+'"/>'
    + '<path d="M4.6 2.2 L7 0.2 L9.4 2.4 L6.2 6.2 Z" fill="'+STEEL_L+'"/>'
    + '</svg>',
  // ゴブリン（KNIGHT）用の予備のベクター絵（旧ガーゴイルの絵。通常は js/pixelart.js のドット絵が使われる）
  KNIGHT: SVG_OPEN
    + '<ellipse cx="12" cy="31.4" rx="7.6" ry="2.6" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M9 27.4 C8.4 27.4 8 28 8.2 28.8 L8.6 30.6 C8.7 31.1 9.1 31.4 9.6 31.4 C10.1 31.4 10.4 31 10.3 30.5 L9.9 28.2 C9.8 27.7 9.4 27.4 9 27.4 Z" fill="'+T3+'"/>'
    + '<path d="M15 27.4 C15.6 27.4 16 28 15.8 28.8 L15.4 30.6 C15.3 31.1 14.9 31.4 14.4 31.4 C13.9 31.4 13.6 31 13.7 30.5 L14.1 28.2 C14.2 27.7 14.6 27.4 15 27.4 Z" fill="'+T3+'"/>'
    + '<path d="M6.4 19 C4.6 16.4 1.6 15.6 0.4 17.6 C1.6 17.4 2.4 18 2.6 19.2 C1.2 19.6 0.6 21 1.4 22.2 C2.6 21.6 3.4 22 3.8 23.2 C5.2 22.4 6.4 21 6.8 19.6 Z" fill="'+T2+'"/>'
    + '<path d="M17.6 19 C19.4 16.4 22.4 15.6 23.6 17.6 C22.4 17.4 21.6 18 21.4 19.2 C22.8 19.6 23.4 21 22.6 22.2 C21.4 21.6 20.6 22 20.2 23.2 C18.8 22.4 17.6 21 17.2 19.6 Z" fill="'+T2+'"/>'
    + '<path d="M6.4 27 C5.2 27 4.6 25.4 5.4 23 L6.8 18.4 C7.6 15.6 9.6 13.8 12 13.8 C14.4 13.8 16.4 15.6 17.2 18.4 L18.6 23 C19.4 25.4 18.8 27 17.6 27 Z" fill="'+T2+'"/>'
    + '<path d="M8 19.6 C9.2 17.6 10.5 16.6 12 16.6 C13.5 16.6 14.8 17.6 16 19.6 L16.3 22 C13.4 20.3 10.6 20.3 7.7 22 Z" fill="'+T1+'"/>'
    + '<path d="M8 14.4 L6.4 7.6 L9.6 11.6 Z" fill="'+T3+'"/><path d="M16 14.4 L17.6 7.6 L14.4 11.6 Z" fill="'+T3+'"/>'
    + '<circle cx="9.4" cy="17.6" r="1" fill="'+RED+'" opacity="0.4" stroke="none"/><circle cx="14.6" cy="17.6" r="1" fill="'+RED+'" opacity="0.4" stroke="none"/>'
    + '<circle cx="9.4" cy="17.6" r="0.6" fill="'+RED+'" stroke="none"/><circle cx="14.6" cy="17.6" r="0.6" fill="'+RED+'" stroke="none"/>'
    + '<path d="M9.6 19.6 Q12 21.4 14.4 19.6" fill="none" stroke="'+DARK+'" stroke-width="0.6"/>'
    + '<path d="M10.4 20 L11 22 L11.6 20 Z" fill="'+WHITE+'" stroke="none"/><path d="M12.4 20 L13 22 L13.6 20 Z" fill="'+WHITE+'" stroke="none"/>'
    + '</svg>',
  // スライム：雫型のぷるぷるフォルム・大きな瞳・ツヤのあるハイライト
  PAWN: SVG_OPEN
    + '<ellipse cx="12" cy="31.6" rx="7.6" ry="2.4" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M12 10 C14.4 10 15.4 13 15.6 14.6 C19 16.6 20.4 21 20 24.4 C19.6 28.4 16 30.8 12 30.8 C8 30.8 4.4 28.4 4 24.4 C3.6 21 5 16.6 8.4 14.6 C8.6 13 9.6 10 12 10 Z" fill="'+T2+'"/>'
    + '<ellipse cx="9" cy="18" rx="3" ry="4" fill="'+T1+'" opacity="0.85" transform="rotate(-15 9 18)"/>'
    + '<ellipse cx="7.6" cy="15.4" rx="1" ry="1.4" fill="'+WHITE+'" opacity="0.85" stroke="none" transform="rotate(-15 7.6 15.4)"/>'
    + '<ellipse cx="9.4" cy="22" rx="1.8" ry="2.2" fill="'+DARK+'" stroke="none"/><ellipse cx="14.6" cy="22" rx="1.8" ry="2.2" fill="'+DARK+'" stroke="none"/>'
    + '<circle cx="10" cy="20.8" r="0.6" fill="'+WHITE+'" stroke="none"/><circle cx="15.2" cy="20.8" r="0.6" fill="'+WHITE+'" stroke="none"/>'
    + '<path d="M10.4 25.6 Q12 27 13.6 25.6" fill="none" stroke="'+DARK+'" stroke-width="0.7"/>'
    + '</svg>',
  // 弓兵：フード付きマント・大きな長弓・背中の矢筒
  ARCHER: SVG_OPEN
    + '<ellipse cx="12" cy="31.6" rx="7.4" ry="2.4" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M15.6 10.6 L18.6 9.4 L19.4 18 L16.6 18.6 Z" fill="'+T3+'"/>'
    + '<path d="M16.4 9.6 L16.8 6.6 M17.6 9.2 L18.4 6.4 M18.6 9 L19.8 6.6" fill="none" stroke="'+STEEL_L+'" stroke-width="0.8"/>'
    + '<path d="M9.4 26.4 L8.8 30.8 L11 30.8 L11.4 26.4 Z" fill="'+T3+'"/><path d="M12.6 26.4 L13 30.8 L15.2 30.8 L14.6 26.4 Z" fill="'+T3+'"/>'
    + '<path d="M7.4 27 C6.8 22 7.4 17 8.6 14.4 L15.4 14.4 C16.6 17 17.2 22 16.6 27 Z" fill="'+T2+'"/>'
    + '<path d="M9.4 15 L12 24 L14.6 15 Z" fill="'+T1+'"/>'
    + '<path d="M7.6 21.4 L16.4 21.4 L16.4 22.8 L7.6 22.8 Z" fill="'+METAL3+'"/>'
    + '<path d="M7.6 14.6 C7.2 10 9 6.4 12 6.2 C15 6.4 16.8 10 16.4 14.6 C15 15.6 9 15.6 7.6 14.6 Z" fill="'+T2+'"/>'
    + '<path d="M9.4 13.4 C9.4 10.6 10.4 9 12 9 C13.6 9 14.6 10.6 14.6 13.4 C13.4 14.2 10.6 14.2 9.4 13.4 Z" fill="#f2d3b3"/>'
    + '<ellipse cx="10.9" cy="11.6" rx="0.55" ry="0.75" fill="'+DARK+'" stroke="none"/><ellipse cx="13.1" cy="11.6" rx="0.55" ry="0.75" fill="'+DARK+'" stroke="none"/>'
    + '<path d="M4.6 5 C1 10.4 1 21.2 4.6 26.6" fill="none" stroke="'+GOLD+'" stroke-width="1.6"/>'
    + '<path d="M4.6 5 C1 10.4 1 21.2 4.6 26.6" fill="none" stroke="'+DARK+'" stroke-width="0.4"/>'
    + '<path d="M4.6 5 L4.6 26.6" fill="none" stroke="'+WHITE+'" stroke-width="0.4"/>'
    + '<path d="M4 15.8 L11 15.8" fill="none" stroke="'+STEEL_D+'" stroke-width="0.7"/><path d="M2.8 15.8 L4.4 14.8 L4.4 16.8 Z" fill="'+STEEL_L+'"/>'
    + '<circle cx="8.6" cy="16" r="1.3" fill="#f2d3b3"/>'
    + '</svg>',
  // 格闘家（ドット絵の読み込みがないとき用の簡易アイコン）
  FIGHTER: SVG_OPEN
    + '<ellipse cx="12" cy="31.6" rx="7" ry="2.2" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M8 30.6 L9 22 L15 22 L16 30.6 L13.4 30.6 L12 25 L10.6 30.6 Z" fill="#f4f0e6"/>'
    + '<path d="M7.6 22.4 C7.4 17 9 14.6 12 14.6 C15 14.6 16.6 17 16.4 22.4 Z" fill="#f4f0e6"/>'
    + '<path d="M8 21.6 L16 21.6 L16 23 L8 23 Z" fill="'+T2+'"/>'
    + '<circle cx="5.4" cy="18" r="2.2" fill="#f2d3b3"/><circle cx="18.6" cy="18" r="2.2" fill="#f2d3b3"/>'
    + '<path d="M7.6 17 L5.6 17.6 M16.4 17 L18.4 17.6" stroke="#f2d3b3" stroke-width="1.4"/>'
    + '<circle cx="12" cy="10.6" r="3.6" fill="#f2d3b3"/>'
    + '<path d="M8.4 9 L15.6 9 L15.6 10.2 L8.4 10.2 Z M15.6 9.4 L18.6 8.2 L18 10 Z" fill="'+T2+'"/>'
    + '</svg>',
  // ワイバーン：大きく広げた翼・長い首と角・尻尾
  WYVERN: SVG_OPEN
    + '<ellipse cx="12" cy="31.6" rx="8" ry="2.4" fill="'+SHADOW+'" stroke="none"/>'
    + '<path d="M9.6 17 C6 10 2.4 8.4 0.4 9.2 C1.6 10.4 1.4 11.6 0.6 12.6 C2 12.4 2.6 13.6 2 15 C3.6 14.4 4.4 15.6 4 17.2 C5.8 16.4 7.6 17.4 8.4 19.4 Z" fill="'+T3+'"/>'
    + '<path d="M14.4 17 C18 10 21.6 8.4 23.6 9.2 C22.4 10.4 22.6 11.6 23.4 12.6 C22 12.4 21.4 13.6 22 15 C20.4 14.4 19.6 15.6 20 17.2 C18.2 16.4 16.4 17.4 15.6 19.4 Z" fill="'+T3+'"/>'
    + '<path d="M9.6 17 C6 10 2.4 8.4 0.4 9.2 L8.4 19.4" fill="none" stroke="'+T1+'" stroke-width="0.5" opacity="0.8"/>'
    + '<path d="M14.4 17 C18 10 21.6 8.4 23.6 9.2 L15.6 19.4" fill="none" stroke="'+T1+'" stroke-width="0.5" opacity="0.8"/>'
    + '<path d="M15.4 27 C18.6 27.6 20.6 26.4 21.6 24 C20.8 24.6 19.6 24.6 19.4 23.8 C18.8 25.4 17.2 25.8 15.6 25.2 Z" fill="'+T2+'"/>'
    + '<path d="M8.6 27.6 L8 30.8 L10.4 30.8 L10.6 27.6 Z M13.4 27.6 L13.6 30.8 L16 30.8 L15.4 27.6 Z" fill="'+T3+'"/>'
    + '<path d="M7.4 27.8 C6.8 23.4 8 19.2 12 18.6 C16 19.2 17.2 23.4 16.6 27.8 Z" fill="'+T2+'"/>'
    + '<path d="M10 20.4 C11.2 19.8 12.8 19.8 14 20.4 L13.4 27.4 L10.6 27.4 Z" fill="'+T1+'"/>'
    + '<path d="M10.6 19.6 C10.2 15.6 10.8 12.4 12 10.8 C13.2 12.4 13.8 15.6 13.4 19.6 Z" fill="'+T2+'"/>'
    + '<path d="M9 9.4 C9 7 10.4 5.4 12.2 5.4 C14.4 5.4 16.2 6.8 16.6 8.8 L15.2 10.4 C14 11.4 10.6 11.6 9 9.4 Z" fill="'+T2+'"/>'
    + '<path d="M10 5.8 L8.4 1.6 L11.2 5.2 Z M13.4 5.4 L14.2 1.2 L14.6 5.8 Z" fill="'+GOLD+'"/>'
    + '<ellipse cx="13.6" cy="7.6" rx="0.9" ry="0.7" fill="'+GOLD+'" stroke="none"/><ellipse cx="13.8" cy="7.6" rx="0.4" ry="0.6" fill="'+DARK+'" stroke="none"/>'
    + '<path d="M15.4 9.8 L15.8 10.8 L14.8 10.4 Z" fill="'+WHITE+'" stroke="none"/>'
    + '</svg>',
};
const TERRAIN_ICONS = {
  forest: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 20 L9 20 L7.5 11 Z"/><path d="M11 20 L15 20 L13 8 Z"/><path d="M16 20 L19 20 L17.5 12 Z"/></svg>',
  grass:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M6 20 Q6 14 8 10"/><path d="M12 20 Q12 12 12 7"/><path d="M18 20 Q18 14 16 10"/></svg>',
  rock:   '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 20 L7 10 L11 15 L14 8 L18 14 L20 20 Z"/></svg>',
  swamp:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><ellipse cx="12" cy="15" rx="8" ry="3"/><circle cx="9" cy="9" r="1.4"/><circle cx="14.5" cy="7" r="1"/><path d="M6 15 L6 12 M18 15 L18 11"/></svg>',
  lava:   '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 18 Q8 12 12 16 T20 14 L20 20 L4 20 Z"/></svg>',
  warp:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
  ice:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 4 L12 20 M5 8 L19 16 M19 8 L5 16"/></svg>',
  spring: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><ellipse cx="12" cy="16" rx="8" ry="3"/><path d="M12 13 L12 6 M9 8 L12 5 L15 8"/></svg>',
  river:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 9 Q7 6 11 9 T19 9"/><path d="M3 15 Q7 12 11 15 T19 15"/></svg>',
};
