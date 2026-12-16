// ドット絵グラフィック（見た目だけ。ルール・CPU・操作には一切関係しない）。
// js/icons.js の後に読み込み、駒の絵（ICONS）と地形の小アイコン（TERRAIN_ICONS）をドット絵に差し替える。
// 盤面の地形タイルは <style> を1つ追加して背景画像として当てる。
// 元のベクター絵に戻すときは index.html からこのファイルと css/pixel.css の読み込みを外すだけでよい。
(function () {
  'use strict';

  // ---- 色 ----
  // 駒：陣営カラー（--t1〜--t3）と陣営別の金属色（--metal1〜3）は既存の CSS 変数をそのまま使う
  const PIECE_PAL = {
    k:'#1a1220',                 // 輪郭
    '1':'var(--t1,#9fe8ff)', '2':'var(--t2,#4a6fd8)', '3':'var(--t3,#223166)',
    s:'var(--metal1,#e7eaf2)', m:'var(--metal2,#aab6c9)', n:'var(--metal3,#5b6678)',
    w:'#ffffff', y:'#ffd23f', o:'#b07a12', r:'#ff3b3b',
    f:'#f2c9a0', F:'#c9946a', e:'#101018', b:'#8a5a2c', B:'#5a3616',
    g:'#7cc444', G:'#3f7a22',    // ゴブリンの緑の肌
  };

  // ---- 駒（幅16ドット。上下の空き行は描画時に切り詰め、足元を下端にそろえる） ----
  const SPRITES = {
    // スライム：しずく型・大きな目・ツヤ
    PAWN: [
      '......kkkk......',
      '.....k1112k.....',
      '....k112222k....',
      '...k1w122222k...',
      '...k1w222222k...',
      '..k1222222222k..',
      '..k22ee22ee22k..',
      '..k22we22we22k..',
      '..k2222222222k..',
      '..k2222kk2222k..',
      '..k3222222223k..',
      '...k33333333k...',
      '....kkkkkkkk....',
    ],
    // 戦士：羽根飾りの兜・盾・剣
    ROOK: [
      '.......k1k......',
      '......k11k......',
      '.....kkkkkk.....',
      '.....ksssmk...k.',
      '.....ksmmnk..ksk',
      '.....keeeek..ksk',
      '.....ksssmk..ksk',
      '......kmnk...ksk',
      '...kkk1222kk.ksk',
      '..k11k12222kkyyk',
      '..k1ykk2222k.kk.',
      '..k1y1k2y22k....',
      '..k111k2222k....',
      '...k1k.k22k.....',
      '....k..k3k3k....',
      '.......k3k3k....',
      '......kkk.kkk...',
    ],
    // 格闘家：はちまき・道着・大きなこぶし
    FIGHTER: [
      '.....kkkkkk.....',
      '....kBBBBBBk....',
      '....k111111k11..',
      '....kffffffk.11.',
      '....kfekkefk....',
      '....kffffffk....',
      '.....kfFFfk.....',
      '..kkkwwwwwwkkk..',
      '.kffkw1ww1wkffk.',
      'kfffkwwwwwwkfffk',
      'kfFfkwwwwwwkfFfk',
      '.kk.k333333k.kk.',
      '....kwwwwwwk....',
      '....kwwkkwwk....',
      '....kwwk.kwwk...',
      '....kffk..kffk..',
      '...kkkk...kkkk..',
    ],
    // 古代ロボット（王）：王冠・赤い単眼・角ばった体
    KING: [
      '....y..yy..y....',
      '....yyyyyyyy....',
      '...kkkkkkkkkk...',
      '...ksssssssmk...',
      '...ksrrrsssmk...',
      '...ksssssssmk...',
      '...knnnnnnnnk...',
      '..kkk222222kkk..',
      '.ksmk2yyyy2kmsk.',
      '.ksmk211112kmsk.',
      '.kmnk222222knmk.',
      '..kk.k2222k.kk..',
      '.....k3kk3k.....',
      '.....k3kk3k.....',
      '....kk3kk3kk....',
      '....kkkkkkkk....',
    ],
    // 大魔法使い：とんがり帽子・白いひげ・宝玉の杖
    QUEEN: [
      '.......k.....kk.',
      '......k2k...kyyk',
      '......k2k...kyrk',
      '.....k212k...kk.',
      '.....k222k....b.',
      '....k22222k...b.',
      '...kkkkkkkkk..b.',
      '....kffffFk...b.',
      '....kfefeFk..fb.',
      '....kwwwwwk.kfb.',
      '...k12www21kk.b.',
      '...k122w221k.b..',
      '..k12222221k.b..',
      '..k122y2221k.b..',
      '..k12222221k.b..',
      '..k33333333k.b..',
      '..kkkkkkkkkk....',
    ],
    // 槍使い：兜・長い槍
    BISHOP: [
      '............s...',
      '...........sss..',
      '...........sns..',
      '......kkk...b...',
      '.....k111k..b...',
      '....k11111k.b...',
      '....kmmmmmk.b...',
      '....kfefeFk.b...',
      '....kffffFk.b...',
      '...kkk222kkkb...',
      '..k1k22222kffk..',
      '..k1k2y222k.b...',
      '..kkk22222k.b...',
      '....k22222k.b...',
      '....k3k.k3k.b...',
      '....k3k.k3k.....',
      '...kkk..kkk.....',
    ],
    // ゴブリン：緑の肌・横に突き出た大きな耳・黄色い目・牙・木のこん棒（ワイバーンと形も色も被らないように）
    KNIGHT: [
      '.....kkkkkk.....',
      '....kggggggk....',
      'kk.kggggggggk.kk',
      'kgkkgyrggyrgkkgk',
      '.kggggggggggggk.',
      '..kkgggGGgggkk..',
      '....kgwkkwgk....',
      '.....kggggk..kk.',
      '...kk22222kkkbbk',
      '..kgk22222kgkbbk',
      '..kgk2y222kggbBk',
      '..kkk22222k.kbk.',
      '....k33333k..k..',
      '....kGk.kGk.....',
      '....kgk.kgk.....',
      '...kkkk.kkkk....',
    ],
    // 弓兵：フード・長弓・矢
    ARCHER: [
      '......kkkk......',
      '.y...k2222k.....',
      'y.k.k222222k....',
      'y..kk2fffF2k....',
      'y...k2fefeF2k...',
      'y...k22ffF22k...',
      'yw..kk2222kk....',
      'yw.k1k2222k1k...',
      'ywsssk2222k1k...',
      'yw..k12222k1k...',
      'y...k12222kk....',
      'y...k22y22k.....',
      '.y..k22222k.....',
      '....k3k.k3k.....',
      '...kkk..kkk.....',
    ],
    // ワイバーン：金の角・広げた翼・尻尾
    WYVERN: [
      '...y........y...',
      '....yk....ky....',
      '.....k2222k.....',
      '....k2y22y2k....',
      '....k222222k....',
      'kk..kk2ww2kk..kk',
      '33k..k2222k..k33',
      '223k.k1111k.k322',
      '2223kk1111kk3222',
      '22223k1111k32222',
      '.2223k1111k3222.',
      '..22.k2112k.22..',
      '...2.k2222kk....',
      '.....k3kk3k2k...',
      '....kk3kk3kk2k..',
      '....kkk..kkk.kk.',
    ],
  };

  // ---- 地形タイル（16x16） ----
  // 文字の意味は地形ごと：a=地面 b=明 c=ハイライト d=暗 / 森 t,u,v=木の暗中明 x=幹 / 岩 p,q,r=岩の明中暗
  const TILES = {
    grass: [
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaaaaaadaaa',
      'aabaaaaaaaaaaaaa',
      'abcbaaaaadaaaaaa',
      'aaaaaaaaaaaaabaa',
      'aaaaadaaaaaabcba',
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaabaaaaaaa',
      'aaaaaaabcbaaaada',
      'aadaaaaaaaaaaaaa',
      'aaaaaaaaaaaaaaaa',
      'aaaaabaaaaaadaaa',
      'aaaabcbaaaaaaaaa',
      'aaaaaaaaaaabaaaa',
      'adaaaaaaaabcbaaa',
      'aaaaaaaaaaaaaaaa',
    ],
    forest: [
      'aaaaaaaaaaaaaaaa',
      'aaaavaaaaaaaaaaa',
      'aaavutaaaaaaaaaa',
      'aaavuutaaaaavaaa',
      'aavuuuttaaavutaa',
      'aavuuutaaaavuuta',
      'avuuuuuttaavuuta',
      'aaaaxxaaaavuuuut',
      'adaaxxaaaavuuuut',
      'aaaaaaaaavuuuuut',
      'aaavaaaaaaaaxxaa',
      'aavutaaaaaaaxxda',
      'avuuutaaaaaaaaaa',
      'vuuuuutaaaadaaaa',
      'aaaxxaaaaaaaaaaa',
      'aaaxxaaaaaaaaaaa',
    ],
    rock: [
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaaaaaaaaaa',
      'aaaaaddddddaaaaa',
      'aaaddqqqqqqddaaa',
      'aadqqppqqqqqqdaa',
      'aadqppqqqqqrqdaa',
      'adqqpqqqqqrrqqda',
      'adqqqqqqqqrqqqda',
      'adqqqqqrqqqqqqda',
      'adqqqqrrqqqqqrda',
      'aadqqqqqqqqqrrda',
      'aadrqqqqqqqrrdaa',
      'aaadrrqqqrrrddaa',
      'aaaaddrrrrddaaaa',
      'aaaaaaddddaaaaaa',
      'aaaaaaaaaaaaaaaa',
    ],
    river: [
      'aaaaaaaaaaaaaaaa',
      'aabbbaaaaaaaaaaa',
      'abaaabaaaaabbbaa',
      'aaaaaaaaaabaaaba',
      'aaaaaaaaaaaaaaaa',
      'aaaaaacaaaaaaaaa',
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaaabbbaaaa',
      'aabbbaaabaaabaaa',
      'abaaabaaaaaaaaaa',
      'aaaaaaaaaaaaaaca',
      'aaaaaaaaaaaaaaaa',
      'aaaaaabbbaaaaaaa',
      'aacaabaaabaaaaaa',
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaaaaaaaaaa',
    ],
    swamp: [
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaaaaaaaaaa',
      'aaabbbbbbbbaaaaa',
      'aabbbbbbbbbbbaaa',
      'abbbcbbbbbbbbbaa',
      'abbcdcbbbbbbbbba',
      'abbbcbbbbbbcbbba',
      'abbbbbbbbbcdcbba',
      'abbbbbbbbbbcbbba',
      'aabbbbcbbbbbbbaa',
      'aabbbcdcbbbbbbaa',
      'aaabbbcbbbbbbaaa',
      'aaaabbbbbbbbaaaa',
      'aaaaaaaaaaaaaaaa',
      'adaaaaaaaadaaaaa',
      'aaaaaaaaaaaaaaaa',
    ],
    // 溶岩：a=溶岩 b=明るい筋 c=黄色く光る所 d=冷えた岩
    lava: [
      'aabbaaaaabbbaaaa',
      'abccbaaabcccbaaa',
      'abccbbabbccbaaba',
      'aabbaabcbbbaabcb',
      'aaaaabccbaaaabcb',
      'aadaabbbaaadaaba',
      'aaaaaaaaaaaaaaaa',
      'abbaaaaabbaaadaa',
      'bccbaaabccbaaaaa',
      'bccbbaabcbbaaaaa',
      'abbabbaabaabbbaa',
      'aaaabccbaaabccba',
      'adaabccbaaabcccb',
      'aaaaabbaaaaabbba',
      'aaaaaaaadaaaaaaa',
      'aabbaaaaaaabbaaa',
    ],
    // ワープ魔法陣：a=床 b=光る輪 c=紋様 d=床の暗い所
    warp: [
      'dadaaaaaaaaaadad',
      'aaaaabbbbbbaaaaa',
      'aaabbaaaaaabbaaa',
      'aabaaaaccaaaabaa',
      'aabaacaccacaabaa',
      'abaaaccaaccaaaba',
      'abacccaaaacccaba',
      'abaacaaccaacaaba',
      'abaacaaccaacaaba',
      'abacccaaaacccaba',
      'abaaaccaaccaaaba',
      'aabaacaccacaabaa',
      'aabaaaaccaaaabaa',
      'aaabbaaaaaabbaaa',
      'aaaaabbbbbbaaaaa',
      'dadaaaaaaaaaadad',
    ],
    // 氷：a=氷 b=光の反射 c=ひび d=少し暗い所
    ice: [
      'aaaaaaaaaaaaaaaa',
      'abbaaaaaaaaaaada',
      'abaaaaaaaaaaaaaa',
      'aaaaaacaaaaaaaaa',
      'aaaaaacaaaabbaaa',
      'aaaaacaaaaabaaaa',
      'aadaacaaaaaaaaaa',
      'aaaaaccaaaaaaaaa',
      'aaaaaaacaaaaaaaa',
      'aaaaaaacccaaaada',
      'abbaaaaaaacaaaaa',
      'abaaaaaaaaacaaaa',
      'aaaaaaaaaaaacaaa',
      'aaaadaaaaaaaaaaa',
      'aaaaaaaaaaabbaaa',
      'aaaaaaaaaaaaaaaa',
    ],
    // 回復の泉：a=周りの地面 b=水 c=きらめき d=石の縁
    spring: [
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaaaaaaaaaa',
      'aaaaddddddddaaaa',
      'aaddbbbbbbbbddaa',
      'adbbbbcbbbbbbbda',
      'adbbbcccbbbbbbda',
      'dbbbbbcbbbbcbbbd',
      'dbbbbbbbbbcccbbd',
      'dbbbbbbbbbbcbbbd',
      'dbbcbbbbbbbbbbbd',
      'adbbbbbbbcbbbbda',
      'adbbbbbbbbbbbbda',
      'aaddbbbbbbbbddaa',
      'aaaaddddddddaaaa',
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaaaaaaaaaa',
    ],
    // 地雷の爆発跡（地面の上に重ねる。透明部分は '.'）
    crater: [
      '................',
      '................',
      '................',
      '.....d.dd.d.....',
      '....dkkkkkkd....',
      '...dkkeeeekkd...',
      '..dkkeeeeeekkd..',
      '...dkkeeeekkd...',
      '....dkkkkkkd....',
      '.....d.dd.d.....',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
  };

  // フィールドごとの配色。default はフィールド未設定時（地形の説明欄のアイコンなど）
  const GREEN = {
    grass:{ a:'#4f7a3a', b:'#6a9850', c:'#8cbf6a', d:'#2e4a22' },
    forest:{ a:'#3f6a35', d:'#24401e', t:'#173a1c', u:'#2f6a34', v:'#5aa055', x:'#6a4424' },
    rock:{ a:'#4f7a3a', d:'#2e2a26', p:'#c8bcaa', q:'#9a8e7e', r:'#5e544a' },
    river:{ a:'#3f87a6', b:'#7cc4de', c:'#e6faff' },
    swamp:{ a:'#4f7a3a', b:'#52603a', c:'#a9c27a', d:'#2b3320' },
    lava:{ a:'#d8461b', b:'#ff8a2a', c:'#ffd86a', d:'#5a1408' },
    warp:{ a:'#6f6a62', b:'#b27cff', c:'#f0d8ff', d:'#55504a' },
    ice:{ a:'#9fd4ee', b:'#eaf8ff', c:'#5a9cc4', d:'#86c2e0' },
    spring:{ a:'#4f7a3a', b:'#4fc3e8', c:'#ffffff', d:'#7a7466' },
  };
  const withGimmicks = (o) => ({ lava:GREEN.lava, warp:GREEN.warp, ice:GREEN.ice, spring:GREEN.spring, ...o });
  const PALETTES = {
    default: GREEN,
    canyon: withGimmicks({ // 赤茶色の砂岩とターコイズの川
      grass:{ a:'#c4824a', b:'#d9985e', c:'#f0c08a', d:'#8f5428' },
      forest:{ a:'#b8783f', d:'#7a4a1e', t:'#4f4c1e', u:'#7a7a38', v:'#a8a85a', x:'#5a3616' },
      rock:{ a:'#c4824a', d:'#5a2a10', p:'#f0c08a', q:'#b06a38', r:'#7a3e18' },
      river:{ a:'#2bb8b0', b:'#7ff0e6', c:'#ffffff' },
      swamp:GREEN.swamp,
    }),
    fortress: withGimmicks({ // 黒い玄武岩と溶岩
      grass:{ a:'#47444b', b:'#57545c', c:'#77727c', d:'#2a282e' },
      forest:{ a:'#3a3a40', d:'#222226', t:'#142420', u:'#2c403b', v:'#4f6e64', x:'#3a2a20' },
      rock:{ a:'#47444b', d:'#120a08', p:'#ffd060', q:'#3a2a26', r:'#ff6a1f' },
      river:GREEN.river,
      swamp:GREEN.swamp,
      lava:{ a:'#e0501c', b:'#ff9a30', c:'#ffe27a', d:'#1a0c0a' },
    }),
    marsh: withGimmicks({ // 霧のかかったティールと紫の沼
      grass:{ a:'#2f6f68', b:'#3f8a80', c:'#6fc0b0', d:'#19443f' },
      forest:{ a:'#2a5f58', d:'#163a35', t:'#0f2723', u:'#1f453f', v:'#3f7a6e', x:'#3a2a3a' },
      rock:GREEN.rock,
      river:GREEN.river,
      swamp:{ a:'#2f6f68', b:'#4f3d68', c:'#c8aaff', d:'#2b1f3c' },
    }),
    ruins: withGimmicks({ // 古い石畳と紫に光る魔法陣
      grass:{ a:'#7d776c', b:'#948d80', c:'#aaa294', d:'#5a554d' },
      forest:{ a:'#6e6a5e', d:'#4a463e', t:'#2e3a2a', u:'#4a5a40', v:'#6e8058', x:'#4a3a2a' },
      rock:{ a:'#7d776c', d:'#2a2530', p:'#c8c0d8', q:'#8e86a0', r:'#5a5268' },
      river:GREEN.river, swamp:GREEN.swamp,
      warp:{ a:'#6a6458', b:'#c084ff', c:'#ffe6ff', d:'#4a453e' },
    }),
    ice: withGimmicks({ // 雪原と凍った湖
      grass:{ a:'#dfe9f2', b:'#eef4f9', c:'#ffffff', d:'#b9c9d8' },
      forest:{ a:'#dfe9f2', d:'#b9c9d8', t:'#1f4a4a', u:'#2f6a62', v:'#f4fbff', x:'#5a4434' },
      rock:{ a:'#dfe9f2', d:'#5a6a7a', p:'#ffffff', q:'#a8b8c8', r:'#788898' },
      river:GREEN.river, swamp:GREEN.swamp,
      ice:{ a:'#8fcbe8', b:'#f0fbff', c:'#4a8cb8', d:'#7ab8da' },
    }),
    temple: withGimmicks({ // 白い大理石と金、澄んだ泉
      grass:{ a:'#d9cfa8', b:'#e6ddbc', c:'#f6efd6', d:'#b3a67a' },
      forest:{ a:'#cfc49a', d:'#a69a6c', t:'#2f5a2a', u:'#4a8040', v:'#7ab060', x:'#6a5030' },
      rock:{ a:'#d9cfa8', d:'#6e6852', p:'#ffffff', q:'#e2dccb', r:'#b0a890' },
      river:GREEN.river, swamp:GREEN.swamp,
      spring:{ a:'#d9cfa8', b:'#46bfe8', c:'#ffffff', d:'#a8935a' },
    }),
  };
  const CRATER_PAL = { d:'rgba(20,10,4,.45)', k:'rgba(20,10,4,.75)', e:'rgba(5,2,0,.9)' };

  // ---- ドット絵を SVG にする（同じ色が横に続くところは1つの四角にまとめる） ----
  function toSVG(rows, pal, opts){
    opts = opts || {};
    let top = 0, bottom = rows.length - 1;
    if(opts.crop){
      while(top < bottom && /^\.*$/.test(rows[top])) top++;
      while(bottom > top && /^\.*$/.test(rows[bottom])) bottom--;
    }
    const w = rows[0].length, h = bottom - top + 1;
    let rects = '';
    for(let y = top; y <= bottom; y++){
      const row = rows[y];
      for(let x = 0; x < w;){
        const ch = row[x];
        let x2 = x + 1;
        while(x2 < w && row[x2] === ch) x2++;
        if(ch !== '.' && pal[ch]) rects += '<rect x="'+x+'" y="'+(y - top)+'" width="'+(x2 - x)+'" height="1" fill="'+pal[ch]+'"/>';
        x = x2;
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" shape-rendering="crispEdges"'
      + (opts.bottom ? ' preserveAspectRatio="xMidYMax meet"' : '') + '>' + rects + '</svg>';
  }
  const dataURI = (svg) => 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';

  // ---- 駒の絵を差し替える（ICONS は js/icons.js のグローバル定数） ----
  if(typeof ICONS !== 'undefined'){
    for(const type of Object.keys(SPRITES)) ICONS[type] = toSVG(SPRITES[type], PIECE_PAL, { crop:true, bottom:true });
  }
  // 地形の小アイコン（地形の説明欄など）も同じタイルの絵にする
  if(typeof TERRAIN_ICONS !== 'undefined'){
    for(const key of Object.keys(GREEN)) TERRAIN_ICONS[key] = toSVG(TILES[key], GREEN[key]);
  }

  // ---- 盤面の地形タイル・ハート・盾・台座を CSS として追加 ----
  let css = '';
  for(const [field, pal] of Object.entries(PALETTES)){
    // 盤面と、ステージ選択画面の小さな地図の両方に当てる
    const scope = field === 'default' ? ['#board', '.stage-map']
      : ['#board-frame.field-' + field + ' #board', '.stage-card.field-' + field + ' .stage-map'];
    for(const key of Object.keys(GREEN)){
      css += scope.map(sc => sc + ' .terrain-' + key).join(',') + '{background:' + dataURI(toSVG(TILES[key], pal[key])) + ' 0 0/100% 100%;}\n';
    }
  }
  // 川の流れ：波の明るいドットだけを重ね、カクカクと横に流す
  const waves = TILES.river.map(r => r.replace(/a/g, '.'));
  css += '#board .terrain-river::after{background:' + dataURI(toSVG(waves, { b:'rgba(255,255,255,.35)', c:'rgba(255,255,255,.6)' })) + ' 0 0/50% 100% repeat-x;}\n';
  css += '#board .crater{background:' + dataURI(toSVG(TILES.crater, CRATER_PAL)) + ' center/100% 100% no-repeat;}\n';

  // HP のハート（7x6）：残り＝赤、減った分＝空
  const HEART = ['.kk.kk.', 'k11k11k', 'k11111k', '.k111k.', '..k1k..', '...k...'];
  const HEART_PAL = (fill, line) => ({ k:line, '1':fill });
  css += '#board .hp-plate .heart{background:' + dataURI(toSVG(HEART, HEART_PAL('#ff4d6d', '#5a0a1a'))) + ' center/contain no-repeat;}\n';
  css += '#board .hp-plate .heart:not(.lit){background-image:' + dataURI(toSVG(HEART, HEART_PAL('#2a2630', '#8a8494'))) + ';}\n';

  // シールドの目印（9x10）
  const SHIELD = ['kkkkkkkkk', 'kwwwk111k', 'kw11k111k', 'k111k111k', 'kkkkkkkkk', 'k111k111k', 'k111k111k', '.k11k11k.', '..k1k1k..', '...kkk...'];
  css += '#board .shield-badge{background:' + dataURI(toSVG(SHIELD, { k:'#0d2a4a', w:'#ffffff', '1':'#4aa8ff' })) + ' center/contain no-repeat;}\n';

  // 沼にはまった駒の目印（泥のしずく 8x8）
  const STUCK = ['...kk...', '..k11k..', '.k1221k.', 'k122221k', 'k122221k', 'k122221k', '.k1221k.', '..kkkk..'];
  css += '#board .stuck-badge{background:' + dataURI(toSVG(STUCK, { k:'#1c1408', '1':'#a8823a', '2':'#6a4a1c' })) + ' center/contain no-repeat;}\n';

  // 台座：陣営色のドットの楕円（13x4）
  const BASE = ['...kkkkkkk...', '.kk1111111kk.', 'k22222222222k', '.kkkkkkkkkkk.'];
  css += '#board .piece.player .figure-base{background:' + dataURI(toSVG(BASE, { k:'#0b1a33', '1':'#9fe8ff', '2':'#2b54b8' })) + ' center/100% 100% no-repeat;}\n';
  css += '#board .piece.cpu .figure-base{background:' + dataURI(toSVG(BASE, { k:'#330b10', '1':'#ffb08a', '2':'#b8282b' })) + ' center/100% 100% no-repeat;}\n';

  const style = document.createElement('style');
  style.id = 'pixel-art-tiles';
  style.textContent = css;
  document.head.appendChild(style);

  window.PixelArt = { SPRITES, TILES, PALETTES, toSVG };
})();
