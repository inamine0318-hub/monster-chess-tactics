// ゲームルール（画面に依存しない純粋なロジック）。
// ブラウザでは window.Rules、Node（テスト）では require('./js/rules') で使う。
(function (root) {
  'use strict';

  const BOARD_SIZE = 8; // 社長指示：チェスと同じ 8x8

  // atk：専務推奨案「駒ごとの固定攻撃力1〜2、乱数なし」に基づく仮設定
  const PIECE_TYPES = {
    KING:   { hp:5, atk:2, label:'古代ロボット', special:true, moveType:'king',   moveText:'周囲8方向に1マス' },
    QUEEN:  { hp:5, atk:2, label:'大魔法使い',   special:true, moveType:'queen',  moveText:'縦横斜めに何マスでも' },
    ROOK:   { hp:3, atk:2, label:'戦士',         moveType:'rook',   moveText:'縦横に何マスでも' },
    BISHOP: { hp:3, atk:1, label:'槍使い',       moveType:'bishop', moveText:'斜めに何マスでも' },
    KNIGHT: { hp:2, atk:1, label:'ゴブリン',     moveType:'knight', moveText:'桂馬跳び（L字・駒を飛び越える）' },
    PAWN:   { hp:1, atk:1, label:'スライム',     moveType:'pawn',   moveText:'周囲8方向に1マス（将棋の王将と同じ）・川を渡れる' },
    // 【社長指示で追加・能力は仮ルール】
    ARCHER: { hp:2, atk:1, label:'弓兵',         moveType:'archer', moveText:'縦横に1マス移動／縦横ちょうど2マス先の敵を射撃（反撃なし・その場から動かない）' },
    // 【社長指示・能力は仮ルール】戦士の1体を置き換える新駒
    FIGHTER:{ hp:4, atk:2, label:'格闘家',       moveType:'fighter', moveText:'縦横に1〜2マス（駒は飛び越えられない）／攻撃して相手が生き残ったら1マス押し出す' },
    WYVERN: { hp:3, atk:2, label:'ワイバーン',   moveType:'wyvern', moveText:'8方向に1〜2マス飛ぶ（駒・岩場・川を飛び越える。川には着地できない）' },
  };

  const TERRAIN_LABEL = { grass:'草地', forest:'森', rock:'岩場', river:'川', swamp:'沼',
    lava:'溶岩', warp:'ワープ魔法陣', ice:'氷', spring:'回復の泉' };
  // 【社長指示・数値や細部は仮ルール】溶岩・ワープ魔法陣・氷・沼にはまる・回復の泉
  const TERRAIN_EFFECT = {
    grass:'効果なし',
    forest:'この上の駒は受けるダメージ-1（最低1）',
    rock:'スライド移動の駒はここで止まる（通過不可）',
    river:'スライムのみ進入可',
    swamp:'止まった駒は次の自分の手番に動けない（はまる）。この上の駒の与えるダメージ-1（最低1）',
    lava:'止まると1ダメージ（シールドで防げる。森の軽減なし）。通過は平気',
    warp:'止まると対になる魔法陣へ瞬間移動（移動先に駒がいるときは移動しない）',
    ice:'止まると同じ向きにもう1マス滑る（滑った先が空いているときだけ）',
    spring:'自分の手番の終わりに泉の上にいる駒は HP+1（最大HPまで）',
  };
  const LAVA_DAMAGE = 1;
  const SPRING_HEAL = 1;
  // 隠し仕掛け（地雷・回復・シールド）を置かない地形（地形の仕掛けと重ねない）
  const NO_HIDDEN_ON = ['river', 'lava', 'warp', 'ice', 'spring'];
  // （地雷は地形ではなく隠れた仕掛け。マスの表示・説明には一切出さない）

  // CPU思考用の駒価値（社長未確認の部長提案値）
  const PIECE_VALUE = { KING:100, QUEEN:9, ROOK:5, BISHOP:3, KNIGHT:3, PAWN:1, ARCHER:3, WYVERN:4, FIGHTER:4 };

  // 【社長指示・地形の並びは仮】ステージは6種類。対局前に選ぶ（ランダムも可）。どれも上下対称か点対称（両陣営が公平）。
  // 行0〜1＝CPU陣地、行6〜7＝プレイヤー陣地。川マスの通行制限は社長確定仕様（RIVER_CROSSERS参照）。
  // warps：ワープ魔法陣の組（[[行,列],[行,列]]）。片方に止まるともう片方へ移動する
  const g_='grass', f_='forest', k_='rock', r_='river', s_='swamp', l_='lava', w_='warp', i_='ice', p_='spring';
  const FIELDS = {
    canyon: { label:'大河の渓谷', text:'中央を大河が横切る。歩いて渡れるのは4本の橋だけ（スライムは川も渡れる）',
      map:[
        [g_,f_,g_,g_,g_,g_,f_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,f_,g_,f_,f_,g_,f_,g_],
        [r_,g_,r_,g_,g_,r_,g_,r_],
        [r_,g_,r_,g_,g_,r_,g_,r_],
        [g_,f_,g_,f_,f_,g_,f_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,f_,g_,g_,g_,g_,f_,g_],
      ] },
    fortress: { label:'火山の要塞', text:'中央の森を岩の城壁が囲み、外側に溶岩が流れる。溶岩に止まると1ダメージ',
      map:[
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,l_,k_,k_,k_,k_,l_,g_],
        [l_,g_,k_,f_,f_,k_,g_,l_],
        [l_,g_,k_,f_,f_,k_,g_,l_],
        [g_,l_,k_,k_,k_,k_,l_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
      ] },
    ruins: { label:'魔法の遺跡', text:'2組のワープ魔法陣が盤の対角をつなぐ。石柱がスライド移動の駒を止める',
      map:[
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,w_,g_,g_,g_,g_,w_,g_],
        [g_,g_,k_,g_,g_,k_,g_,g_],
        [g_,g_,k_,g_,g_,k_,g_,g_],
        [g_,w_,g_,g_,g_,g_,w_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
      ],
      warps:[ [[2,1],[5,6]], [[2,6],[5,1]] ] },
    ice: { label:'氷の湖', text:'盤の中央が凍った湖。氷に止まると同じ向きにもう1マス滑る',
      map:[
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,f_,i_,i_,i_,i_,f_,g_],
        [g_,i_,i_,i_,i_,i_,i_,g_],
        [g_,i_,i_,i_,i_,i_,i_,g_],
        [g_,f_,i_,i_,i_,i_,f_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
      ] },
    // 湿地の森は「盤を180度回すと同じ形」（点対称）。斜めに連なる沼でも両陣営が公平になる
    marsh: { label:'湿地の森', text:'斜めに連なる沼と森。沼に止まるとはまって次の手番に動けない',
      map:[
        [g_,f_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,f_,g_],
        [s_,s_,g_,f_,g_,g_,s_,g_],
        [g_,s_,f_,g_,g_,s_,s_,g_],
        [g_,s_,s_,g_,g_,f_,s_,g_],
        [g_,s_,g_,g_,f_,g_,s_,s_],
        [g_,f_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,f_,g_],
      ] },
    temple: { label:'聖なる神殿', text:'4つの回復の泉。手番の終わりに泉の上の駒は HP+1。泉の取り合いになる',
      map:[
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,f_,g_,g_,g_,g_,f_,g_],
        [g_,p_,g_,k_,k_,g_,p_,g_],
        [g_,p_,g_,k_,k_,g_,p_,g_],
        [g_,f_,g_,g_,g_,g_,f_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
        [g_,g_,g_,g_,g_,g_,g_,g_],
      ] },
  };
  const FIELD_KEYS = Object.keys(FIELDS);
  // 地形を渡されなかったとき（古い呼び出し・テスト）に使う地形
  const DEFAULT_TERRAIN = FIELDS.canyon.map;
  const TERRAIN_MAP = DEFAULT_TERRAIN;

  // 8x8盤・各陣営16駒（社長指示：チェスと同じ数。奥の列に新駒の弓兵・ワイバーン）
  // 社長指示：複数体いるのはスライムだけ（戦士の1体を格闘家に）
  const BACK_ROW  = ['ROOK','KNIGHT','BISHOP','QUEEN','KING','ARCHER','WYVERN','FIGHTER'];
  const FRONT_ROW = ['PAWN','PAWN','PAWN','PAWN','PAWN','PAWN','PAWN','PAWN'];

  // 川マスを通行できる駒タイプ（社長確定：小型モンスター＝pawnのみ）
  const RIVER_CROSSERS = ['pawn'];

  // 【仮ルール・要社長確認】敵陣の最奥列に着いたスライムは、この駒に進化する（HPは進化後の最大値）
  const PROMOTE_TO = 'ROOK';
  // 【仮ルール・要社長確認】各陣営この手数に達しても王が倒れなければ引き分け
  const MAX_TURNS_PER_SIDE = 60;
  const MAX_PLIES = MAX_TURNS_PER_SIDE * 2;

  // 【社長指示・細部は仮ルール】隠し地雷：対局ごとにランダムな位置へ、各陣営のエリア（盤の上半分・下半分）に MINES_PER_HALF 個ずつ置く。
  // 置けるのは「開始時に駒がいない、川以外のマス」。駒がそのマスで止まると爆発して MINE_DAMAGE（地形の軽減なし）。爆発した地雷は消える。
  // スライドで通過しただけでは爆発しない。どちらの陣営（CPU を含む）にも位置は分からない。
  const MINES_PER_HALF = 1; // 社長指示「バランスよく配置」で 2→1（地雷・回復・シールドを各エリア1個ずつ）
  const MINE_DAMAGE = 2;
  // 【社長指示・細部は仮ルール】隠し回復アイテム：地雷と同じく見えない・毎回ランダム。各エリアに HEALS_PER_HALF 個。
  // 止まった駒の HP を HEAL_AMOUNT 回復（最大HPまで）。一度拾われたら消える。地雷と同じマスには置かない。
  const HEALS_PER_HALF = 1;
  const HEAL_AMOUNT = 2;
  // 【社長指示・細部は仮ルール】隠しシールドアイテム：見えない・毎回ランダム。各エリアに SHIELDS_PER_HALF 個。
  // 拾った駒は「次に敵駒から受けるダメージ（攻撃・反撃）」を1回だけ0にする（地雷は防げない）。重ねて持てない。
  // シールドを持っていることは駒に表示される（piece.shield）。
  const SHIELDS_PER_HALF = 1;

  const SLIDE_DIRS = {
    rook:   [[-1,0],[1,0],[0,-1],[0,1]],
    bishop: [[-1,-1],[-1,1],[1,-1],[1,1]],
    queen:  [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]],
    fighter:[[-1,0],[1,0],[0,-1],[0,1]],
  };
  // スライド移動の最大マス数（書いていない駒は何マスでも）
  const SLIDE_RANGE = { fighter:2 };
  const KNIGHT_OFFSETS = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KING_OFFSETS   = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const ORTHO = [[-1,0],[1,0],[0,-1],[0,1]];

  function makePiece(id, type, owner, row, col){
    return { id, type, owner, row, col, hp:PIECE_TYPES[type].hp };
  }

  // ==== 必殺技 ====
  // 【社長指示（A案）・ゲージの数値と技の中身は仮ルール】
  // 陣営ごとに必殺ゲージがあり、自分の手番を終えるたびに+1、自分の駒が倒されるたびに+1（最大 SP_MAX）。
  // 満タンのとき、移動の代わりに駒を1体選んでその駒の必殺技を使える（使うとゲージは0。その手番の+1もなし）。
  // 必殺技のダメージは地形で軽減されず、反撃も受けない。シールドは1回分防ぐ。沼にはまった駒は使えない。
  // target：self＝その場で発動／area＝範囲の中心マスを選ぶ／dir＝向きを選ぶ／enemy＝敵1体を選ぶ／empty＝空きマスを選ぶ
  const SP_MAX = 5;
  const SKILLS = {
    KING:   { name:'修復フィールド', target:'self',  text:'自分と周り8マスの味方の HP+2（最大HPまで）' },
    QUEEN:  { name:'メテオ',         target:'area',  text:'3マス以内のマスを選ぶ。そのマスと周り8マスの敵すべてに1ダメージ' },
    ROOK:   { name:'旋風斬り',       target:'self',  text:'周り8マスの敵すべてに2ダメージ' },
    BISHOP: { name:'貫通突き',       target:'dir',   text:'斜めの向きを1つ選ぶ。その向き3マス以内の敵すべてに2ダメージ（間の駒は関係なし）' },
    KNIGHT: { name:'爆弾投げ',       target:'enemy', text:'桂馬跳びの位置にいる敵1体に2ダメージ' },
    PAWN:   { name:'分裂',           target:'empty', text:'周り8マスの空きマスに、スライムを1体増やす' },
    ARCHER: { name:'雨矢',           target:'self',  text:'縦横3マス以内の敵すべてに1ダメージ（間の駒は関係なし）' },
    WYVERN: { name:'急降下',         target:'empty', text:'3マス以内の空きマスへ飛び、着地点の周り8マスの敵すべてに1ダメージ' },
    FIGHTER:{ name:'百裂拳',         target:'enemy', text:'縦横に隣り合う敵1体に3ダメージ' },
  };
  function gainSp(g, side, n){
    if(!g.sp) return;
    g.sp[side] = Math.min(SP_MAX, (g.sp[side] || 0) + n);
  }
  function skillReady(g, side){ return !!g.sp && g.sp[side] >= SP_MAX; }

  // ==== 軍団編成 ====
  // 【社長指示（B案）・コストと予算は仮ルール】対局の前に、予算の範囲で駒を選ぶ。
  // 王は必ず1体（コスト0）。王とスライム以外は各1体まで（社長指示「複数体いるのはスライムだけ」を守る）。スライムは最大8体。
  // 置き場所は決まっている：スライム以外は奥の列の決まった列（BACK_ROW の位置）、スライムは手前の列に中央から順に並ぶ。
  const ARMY_COST = { KING:0, QUEEN:5, ROOK:3, FIGHTER:3, WYVERN:3, BISHOP:2, KNIGHT:2, ARCHER:2, PAWN:1 };
  const ARMY_BUDGET = 16;
  const MAX_PAWNS = FRONT_ROW.length;
  const PAWN_COLS = [3, 4, 2, 5, 1, 6, 0, 7];
  // 従来どおりの全16体（クラシック）
  const CLASSIC_ARMY = BACK_ROW.concat(FRONT_ROW);

  function armyCost(army){ return army.reduce((s, t) => s + (ARMY_COST[t] || 0), 0); }
  // 軍団が正しいか調べる。問題がなければ null、あればその理由（日本語）を返す。budget を省くと予算は見ない
  function armyProblem(army, budget){
    if(!Array.isArray(army)) return '軍団がありません';
    if(army.some(t => !PIECE_TYPES[t])) return '知らない駒が入っています';
    if(army.filter(t => t === 'KING').length !== 1) return '古代ロボット（王）は必ず1体です';
    for(const t of BACK_ROW){
      if(t !== 'KING' && army.filter(x => x === t).length > 1) return PIECE_TYPES[t].label + 'は1体までです';
    }
    if(army.filter(t => t === 'PAWN').length > MAX_PAWNS) return 'スライムは' + MAX_PAWNS + '体までです';
    if(budget != null && armyCost(army) > budget) return '予算オーバーです';
    return null;
  }

  // 予算の範囲で軍団をランダムに作る（CPU の軍団用）。allowed で使える駒を絞れる。スライムは最低 minPawns 体
  function randomArmy(budget, rng, allowed, minPawns){
    rng = rng || Math.random;
    budget = budget == null ? ARMY_BUDGET : budget;
    minPawns = minPawns == null ? 3 : minPawns;
    const ok = t => !allowed || allowed.includes(t);
    const army = ['KING'];
    const pool = BACK_ROW.filter(t => t !== 'KING' && ok(t));
    for(let i = pool.length - 1; i > 0; i--){ const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    let left = budget - minPawns;
    for(const t of pool){ if(ARMY_COST[t] <= left){ army.push(t); left -= ARMY_COST[t]; } }
    left += minPawns;
    let pawns = 0;
    while(left >= ARMY_COST.PAWN && pawns < MAX_PAWNS){ army.push('PAWN'); pawns++; left -= ARMY_COST.PAWN; }
    return army;
  }

  // 軍団を盤に並べる。armies を省くと両陣営ともクラシック（全16体）
  function buildInitialPieces(armies){
    const pl = (armies && armies.player) || CLASSIC_ARMY;
    const cp = (armies && armies.cpu) || CLASSIC_ARMY;
    let id = 0;
    const pieces = [];
    const last = BOARD_SIZE - 1;
    const place = (army, owner, backRow, frontRow) => {
      BACK_ROW.forEach((type, col) => { if(army.includes(type)) pieces.push(makePiece(id++, type, owner, backRow, col)); });
      const n = army.filter(t => t === 'PAWN').length;
      PAWN_COLS.slice(0, n).sort((a, b) => a - b).forEach(col => pieces.push(makePiece(id++, 'PAWN', owner, frontRow, col)));
    };
    place(cp, 'cpu', 0, 1);
    place(pl, 'player', last, last - 1);
    return pieces;
  }

  // 隠し仕掛け（地雷・回復・シールド）の位置を決める（rng を渡せばテストで再現できる）。同じマスに重ならない
  function placeHidden(pieces, rng, terrain){
    terrain = terrain || DEFAULT_TERRAIN;
    rng = rng || Math.random;
    const half = BOARD_SIZE / 2;
    const mines = [], heals = [], shields = [];
    for(const [r0, r1] of [[0, half], [half, BOARD_SIZE]]){
      const spots = [];
      for(let r=r0; r<r1; r++) for(let c=0; c<BOARD_SIZE; c++){
        if(!NO_HIDDEN_ON.includes(terrain[r][c]) && !pieceAt(pieces, r, c)) spots.push({ row:r, col:c });
      }
      // 左右に偏らないよう、置いた数が少ない側（盤の左半分／右半分）から選ぶ
      const placed = { L:0, R:0 };
      const sideOf = sp => sp.col < BOARD_SIZE / 2 ? 'L' : 'R';
      const take = () => {
        const want = placed.L === placed.R ? null : (placed.L < placed.R ? 'L' : 'R');
        let pool = spots.filter(sp => !want || sideOf(sp) === want);
        if(!pool.length) pool = spots;
        const sp = pool[Math.floor(rng() * pool.length)];
        spots.splice(spots.indexOf(sp), 1);
        placed[sideOf(sp)]++;
        return sp;
      };
      for(let i=0; i<MINES_PER_HALF && spots.length; i++) mines.push(take());
      for(let i=0; i<HEALS_PER_HALF && spots.length; i++) heals.push(take());
      for(let i=0; i<SHIELDS_PER_HALF && spots.length; i++) shields.push(take());
    }
    return { mines, heals, shields };
  }

  // 対局の状態。winner は 'player' / 'cpu' / null（引き分け or 継続中）
  // mines=まだ爆発していない地雷、heals／shields=まだ拾われていない回復・シールドアイテム（いずれも画面には出さない）、craters=爆発した跡（表示用）
  // field=今回のフィールド（毎回ランダム）、terrain=その地形
  // opts.armies＝{ player:[駒の種類...], cpu:[...] }（省くとクラシックの全16体）
  // sp＝両陣営の必殺ゲージ、nextId＝次に増える駒（スライムの分裂）の番号
  function createGame(rng, fieldKey, opts){
    rng = rng || Math.random;
    const field = FIELDS[fieldKey] ? fieldKey : FIELD_KEYS[Math.floor(rng() * FIELD_KEYS.length)];
    const terrain = FIELDS[field].map;
    const pieces = buildInitialPieces(opts && opts.armies);
    const hidden = placeHidden(pieces, rng, terrain);
    return { pieces, turn:'player', ply:0, passes:0, gameOver:false, winner:null, endReason:null,
      field, terrain, warps:FIELDS[field].warps || [],
      mines:hidden.mines, heals:hidden.heals, shields:hidden.shields, craters:[],
      sp:{ player:0, cpu:0 }, nextId:pieces.length };
  }

  function cloneGame(g){
    return { ...g, pieces:g.pieces.map(p => ({ ...p })), warps:g.warps, sp:g.sp ? { ...g.sp } : g.sp,
      mines:(g.mines || []).map(m => ({ ...m })), heals:(g.heals || []).map(m => ({ ...m })),
      shields:(g.shields || []).map(m => ({ ...m })),
      craters:(g.craters || []).map(m => ({ ...m })) };
  }

  function other(side){ return side === 'player' ? 'cpu' : 'player'; }
  function inBounds(r,c){ return r>=0 && r<BOARD_SIZE && c>=0 && c<BOARD_SIZE; }
  function pieceAt(pieces, row, col){ return pieces.find(p => p.row===row && p.col===col) || null; }
  function terrainOf(g){ return (g && g.terrain) || DEFAULT_TERRAIN; }
  // 各陣営の前進方向（プレイヤーは行番号が減る方向、CPUは増える方向）と最奥列
  function forwardDir(owner){ return owner === 'player' ? -1 : 1; }
  function promotionRow(owner){ return owner === 'player' ? 0 : BOARD_SIZE - 1; }

  // 森マスにいる駒への被ダメージは1軽減（最低1）
  function damageTo(piece, atk, terrain){
    terrain = terrain || DEFAULT_TERRAIN;
    return terrain[piece.row][piece.col] === 'forest' ? Math.max(1, atk - 1) : atk;
  }
  // 攻撃（反撃を含む）で与えるダメージ：攻める側が沼にいれば-1（最低1）、受ける側が森にいれば-1（最低1）
  function attackDamage(attacker, defender, terrain){
    terrain = terrain || DEFAULT_TERRAIN;
    let atk = PIECE_TYPES[attacker.type].atk;
    if(terrain[attacker.row][attacker.col] === 'swamp') atk = Math.max(1, atk - 1);
    return damageTo(defender, atk, terrain);
  }

  // 駒種別ごとの合法手（部長提案・未確定）：
  // king/knight=1マスの跳躍、rook/bishop/queen=スライド（最初に当たった駒で止まる）、
  // pawn=周囲8方向に1マス（社長指示で前方1マスから変更。移動・攻撃を兼ねる）
  // 川マス：小型モンスター（pawn）のみ進入・通過可。他の駒は川マスに入れず、スライド駒は川の手前で止まる（社長確定）。
  // 弓兵：縦横1マスの移動（空きマスのみ）＋縦横ちょうど2マス先の敵への射撃（間の駒・地形は関係なし、ranged:true）
  // ワイバーン：8方向に1〜2マス飛ぶ（途中の駒・地形を飛び越える）。川マスには着地できない
  function getLegalMoves(piece, pieces, terrain){
    terrain = terrain || DEFAULT_TERRAIN;
    const isRiver = (r,c) => terrain[r][c] === 'river';
    const isRock = (r,c) => terrain[r][c] === 'rock';
    const moves = [];
    if(piece.stuck > 0) return moves; // 沼にはまっている駒は動けない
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
    } else if(def.moveType === 'archer'){
      ORTHO.forEach(([dr,dc]) => {
        const r = piece.row+dr, c = piece.col+dc;
        if(inBounds(r,c) && !isRiver(r,c) && !pieceAt(pieces, r, c)) moves.push({ row:r, col:c, attack:false });
        const tr = piece.row+2*dr, tc = piece.col+2*dc;
        const t = inBounds(tr,tc) ? pieceAt(pieces, tr, tc) : null;
        if(t && t.owner !== piece.owner) moves.push({ row:tr, col:tc, attack:true, ranged:true });
      });
    } else if(def.moveType === 'wyvern'){
      KING_OFFSETS.forEach(([dr,dc]) => { add(piece.row+dr, piece.col+dc); add(piece.row+2*dr, piece.col+2*dc); });
    } else if(def.moveType === 'pawn'){
      // 社長指示：スライムの動きは将棋の王将と同じ（周囲8方向に1マス。移動・攻撃とも）
      KING_OFFSETS.forEach(([dr,dc]) => add(piece.row+dr, piece.col+dc));
    } else {
      SLIDE_DIRS[def.moveType].forEach(([dr,dc]) => {
        let r = piece.row+dr, c = piece.col+dc, steps = 0;
        const range = SLIDE_RANGE[def.moveType] || Infinity;
        while(inBounds(r,c) && steps++ < range){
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

  function hasAnyLegalMove(pieces, owner, terrain){
    return pieces.some(p => p.owner === owner && getLegalMoves(p, pieces, terrain).length > 0);
  }

  function endGame(g, winner, reason){
    g.gameOver = true; g.winner = winner; g.endReason = reason;
  }

  // 手番を進め、手数上限の引き分けを判定する。
  // 手番を終える側について：回復の泉の上の駒を回復し、沼にはまった駒の残り手番を1つ減らす
  function finishTurn(g, ev){
    const terrain = terrainOf(g);
    for(const p of g.pieces){
      if(p.owner !== g.turn) continue;
      if(terrain[p.row][p.col] === 'spring'){
        const max = PIECE_TYPES[p.type].hp;
        if(p.hp < max){
          const amount = Math.min(SPRING_HEAL, max - p.hp);
          p.hp += amount;
          if(ev) ev.springs.push({ id:p.id, row:p.row, col:p.col, amount });
        }
      }
      if(p.stuck > 0) p.stuck -= 1;
    }
    // 必殺ゲージ+1（必殺技を使った手番は増えない）
    if(!(ev && ev.skill)) gainSp(g, g.turn, 1);
    g.turn = other(g.turn);
    g.ply += 1;
    if(!g.gameOver && g.ply >= MAX_PLIES) endGame(g, null, 'turnLimit');
  }

  // 駒を置く・取り除く・止まったマスの効果を受ける処理（通常の着手と必殺技で共通）。mover＝この手番に動いた駒
  function boardActions(g, mover, ev){
    const terrain = terrainOf(g);
    // 駒を (r,c) に置く。動いた駒（攻撃側）だけはスライムの進化がある（押し出された駒は進化しない）
    const placeAt = (p, r, c) => {
      p.row = r; p.col = c;
      if(p === mover && p.type === 'PAWN' && r === promotionRow(p.owner)){
        p.type = PROMOTE_TO;
        p.hp = PIECE_TYPES[PROMOTE_TO].hp;
        ev.promoted = true;
      }
    };
    const removePiece = (p) => {
      ev.defeated = { id:p.id, type:p.type, owner:p.owner, row:p.row, col:p.col };
      g.pieces = g.pieces.filter(x => x.id !== p.id);
      gainSp(g, p.owner, 1); // 駒を倒された側の必殺ゲージ+1
      if(p.type === 'KING') endGame(g, other(p.owner), 'king');
    };
    // 駒 p が止まったマスの効果。(dr,dc) は来た向き（氷で滑る向き）。出来事は out に書く。駒が倒れたら false
    const land = (p, dr, dc, out) => {
      const crosses = RIVER_CROSSERS.includes(PIECE_TYPES[p.type].moveType);
      // 氷：来た向きにもう1マス滑る（盤内・空きマス・入れるマスのときだけ。1回だけ）
      if(terrain[p.row][p.col] === 'ice'){
        const nr = p.row + dr, nc = p.col + dc;
        if((dr || dc) && inBounds(nr, nc) && !pieceAt(g.pieces, nr, nc) && (crosses || terrain[nr][nc] !== 'river')){
          out.slide = { from:{ row:p.row, col:p.col }, to:{ row:nr, col:nc } };
          placeAt(p, nr, nc);
        }
      }
      // ワープ魔法陣：対になる魔法陣が空いていれば瞬間移動
      if(terrain[p.row][p.col] === 'warp'){
        for(const [a, b] of (g.warps || [])){
          const here = (a[0] === p.row && a[1] === p.col) ? b : (b[0] === p.row && b[1] === p.col) ? a : null;
          if(here && !pieceAt(g.pieces, here[0], here[1])){
            out.warp = { from:{ row:p.row, col:p.col }, to:{ row:here[0], col:here[1] } };
            placeAt(p, here[0], here[1]);
            break;
          }
        }
      }
      const fr = p.row, fc = p.col;
      // 地雷：止まったマスに地雷があれば爆発
      const mi = (g.mines || []).findIndex(m => m.row === fr && m.col === fc);
      if(mi >= 0){
        g.mines.splice(mi, 1);
        g.craters = (g.craters || []).concat([{ row:fr, col:fc }]);
        p.hp -= MINE_DAMAGE;
        out.mine = { row:fr, col:fc, damage:MINE_DAMAGE, killed: p.hp <= 0 };
        if(p.hp <= 0){ removePiece(p); return false; }
      }
      // 回復アイテム：止まったマスにあれば拾って回復（最大HPまで）
      const hi = (g.heals || []).findIndex(h => h.row === fr && h.col === fc);
      if(hi >= 0){
        g.heals.splice(hi, 1);
        const before = p.hp;
        p.hp = Math.min(PIECE_TYPES[p.type].hp, p.hp + HEAL_AMOUNT);
        out.heal = { row:fr, col:fc, amount: p.hp - before };
      }
      // シールドアイテム：止まったマスにあれば拾う（重ねて持てない）
      const si = (g.shields || []).findIndex(h => h.row === fr && h.col === fc);
      if(si >= 0){
        g.shields.splice(si, 1);
        out.shieldGot = { row:fr, col:fc, already: !!p.shield };
        p.shield = true;
      }
      // 溶岩：1ダメージ（シールドで防げる）
      if(terrain[fr][fc] === 'lava'){
        if(p.shield){
          p.shield = false;
          out.lava = { row:fr, col:fc, damage:0, blocked:true, killed:false };
        } else {
          p.hp -= LAVA_DAMAGE;
          out.lava = { row:fr, col:fc, damage:LAVA_DAMAGE, blocked:false, killed: p.hp <= 0 };
          if(p.hp <= 0){ removePiece(p); return false; }
        }
      }
      // 沼：はまって次の自分の手番に動けない。
      // 動いた駒はこの手番の終わりに1減るので2、押し出された相手の駒は次の自分の手番の終わりに減るので1
      if(terrain[fr][fc] === 'swamp'){
        p.stuck = p.owner === g.turn ? 2 : 1;
        out.stuck = { row:fr, col:fc };
      }
      return true;
    };
    return { placeAt, removePiece, land };
  }

  // 着手の出来事（演出用）のひな形
  function newEvent(p, row, col){
    return {
      attackerId:p.id, owner:p.owner,
      from:{ row:p.row, col:p.col }, to:{ row, col },
      attack:false, defenderId:null, dmgToDefender:0, dmgToAttacker:0,
      defeated:null, attackerMoved:false, promoted:false, mine:null, heal:null, shieldGot:null,
      defenderBlocked:false, attackerBlocked:false, ranged:false,
      slide:null, warp:null, lava:null, stuck:null, springs:[], push:null, skill:null, end:null,
    };
  }

  // 駒を (row,col) へ動かす（攻撃を含む）。g を書き換え、演出用の出来事を返す。
  // 戦闘：攻撃側が先制 → 生存した防御側のみ反撃 → 防御側撃破時のみ攻撃側が移動
  // 弓兵の射撃（離れたマスへの攻撃）は反撃を受けず、倒しても弓兵は動かない
  // 駒が止まったあとの順番：氷で滑る → ワープ → 隠し仕掛け（地雷・回復・シールド）→ 溶岩 → 沼にはまる
  function applyMove(g, pieceId, row, col){
    const terrain = terrainOf(g);
    const attacker = g.pieces.find(p => p.id === pieceId);
    const ev = newEvent(attacker, row, col);
    g.passes = 0;
    const defender = pieceAt(g.pieces, row, col);

    const { placeAt, removePiece, land } = boardActions(g, attacker, ev);
    const moveAttacker = () => {
      placeAt(attacker, row, col);
      ev.attackerMoved = true;
    };
    const moveDir = () => [Math.sign(row - ev.from.row), Math.sign(col - ev.from.col)];
    const done = () => {
      if(!g.gameOver) finishTurn(g, ev);
      const a = g.pieces.find(p => p.id === pieceId);
      ev.end = a ? { row:a.row, col:a.col } : null;
      return ev;
    };

    if(!defender){
      moveAttacker();
      land(attacker, ...moveDir(), ev);
      return done();
    }

    ev.attack = true;
    ev.defenderId = defender.id;
    ev.ranged = PIECE_TYPES[attacker.type].moveType === 'archer';
    ev.dmgToDefender = attackDamage(attacker, defender, terrain);
    if(defender.shield){ defender.shield = false; ev.dmgToDefender = 0; ev.defenderBlocked = true; }
    defender.hp -= ev.dmgToDefender;
    if(defender.hp <= 0){
      removePiece(defender);
      if(g.gameOver) return done();
      if(!ev.ranged){ moveAttacker(); land(attacker, ...moveDir(), ev); }
    } else if(!ev.ranged){
      ev.dmgToAttacker = attackDamage(defender, attacker, terrain);
      if(attacker.shield){ attacker.shield = false; ev.dmgToAttacker = 0; ev.attackerBlocked = true; }
      attacker.hp -= ev.dmgToAttacker;
      if(attacker.hp <= 0) removePiece(attacker);
      // 【社長指示・細部は仮ルール】格闘家の押し出し：反撃を受けても格闘家が生き残っていれば、
      // 相手を攻撃した向きに1マス押し出す（押し先が盤内の空きマスで、相手が入れるマスのときだけ）。
      // 押し出された駒も、止まったマスの効果（氷・ワープ・隠し仕掛け・溶岩・沼）を受ける
      else if(PIECE_TYPES[attacker.type].moveType === 'fighter'){
        const [dr, dc] = moveDir();
        const nr = defender.row + dr, nc = defender.col + dc;
        const crosses = RIVER_CROSSERS.includes(PIECE_TYPES[defender.type].moveType);
        if(inBounds(nr, nc) && !pieceAt(g.pieces, nr, nc) && (crosses || terrain[nr][nc] !== 'river')){
          ev.push = { id:defender.id, from:{ row:defender.row, col:defender.col }, to:{ row:nr, col:nc } };
          placeAt(defender, nr, nc);
          land(defender, dr, dc, ev.push);
        }
      }
      // それ以外で両者生存：どちらも移動せず、その場にとどまる
    }
    return done();
  }

  // ==== 必殺技の処理 ====
  const aroundOf = (r, c) => KING_OFFSETS.map(([dr, dc]) => [r + dr, c + dc]).filter(([a, b]) => inBounds(a, b));
  function enemyAt(g, owner, r, c){
    const t = inBounds(r, c) ? pieceAt(g.pieces, r, c) : null;
    return t && t.owner !== owner ? t : null;
  }
  // 駒 piece の必殺技で選べるマスの一覧。各要素の area は効果が届くマス（表示用）。
  // 何も起きない使い方（敵がいない・回復する味方がいない）は含めない。ゲージが満タンかどうかはここでは見ない
  function getSkillTargets(piece, g){
    const terrain = terrainOf(g);
    if(!SKILLS[piece.type] || piece.stuck > 0) return [];
    const { row:r0, col:c0, owner } = piece;
    const hasEnemy = cells => cells.some(([r, c]) => enemyAt(g, owner, r, c));
    const out = [];
    const line = (dr, dc, n) => { const a = []; for(let k = 1; k <= n; k++){ const r = r0 + dr * k, c = c0 + dc * k; if(inBounds(r, c)) a.push([r, c]); } return a; };
    switch(piece.type){
      case 'KING': {
        const area = [[r0, c0]].concat(aroundOf(r0, c0));
        const hurt = area.some(([r, c]) => { const p = pieceAt(g.pieces, r, c); return p && p.owner === owner && p.hp < PIECE_TYPES[p.type].hp; });
        if(hurt) out.push({ row:r0, col:c0, area });
        break;
      }
      case 'ROOK': {
        const area = aroundOf(r0, c0);
        if(hasEnemy(area)) out.push({ row:r0, col:c0, area });
        break;
      }
      case 'ARCHER': {
        const area = [].concat(...ORTHO.map(([dr, dc]) => line(dr, dc, 3)));
        if(hasEnemy(area)) out.push({ row:r0, col:c0, area });
        break;
      }
      case 'QUEEN':
        for(let r = r0 - 3; r <= r0 + 3; r++) for(let c = c0 - 3; c <= c0 + 3; c++){
          if(!inBounds(r, c)) continue;
          const area = [[r, c]].concat(aroundOf(r, c));
          if(hasEnemy(area)) out.push({ row:r, col:c, area });
        }
        break;
      case 'BISHOP':
        for(const [dr, dc] of SLIDE_DIRS.bishop){
          const area = line(dr, dc, 3);
          if(area.length && hasEnemy(area)) out.push({ row:area[0][0], col:area[0][1], area });
        }
        break;
      case 'KNIGHT':
        KNIGHT_OFFSETS.forEach(([dr, dc]) => { const r = r0 + dr, c = c0 + dc; if(enemyAt(g, owner, r, c)) out.push({ row:r, col:c, area:[[r, c]] }); });
        break;
      case 'FIGHTER':
        ORTHO.forEach(([dr, dc]) => { const r = r0 + dr, c = c0 + dc; if(enemyAt(g, owner, r, c)) out.push({ row:r, col:c, area:[[r, c]] }); });
        break;
      case 'PAWN':
        aroundOf(r0, c0).forEach(([r, c]) => { if(!pieceAt(g.pieces, r, c)) out.push({ row:r, col:c, area:[[r, c]] }); });
        break;
      case 'WYVERN':
        for(let r = r0 - 3; r <= r0 + 3; r++) for(let c = c0 - 3; c <= c0 + 3; c++){
          if(!inBounds(r, c) || (r === r0 && c === c0) || pieceAt(g.pieces, r, c) || terrain[r][c] === 'river') continue;
          const area = aroundOf(r, c);
          if(hasEnemy(area)) out.push({ row:r, col:c, area });
        }
        break;
    }
    return out;
  }

  // 駒 pieceId の必殺技を (row,col) に使う。使えないときは null を返し、盤面は変えない
  function applySkill(g, pieceId, row, col){
    const user = g.pieces.find(p => p.id === pieceId);
    if(!user || user.owner !== g.turn || g.gameOver || !skillReady(g, user.owner)) return null;
    const target = getSkillTargets(user, g).find(t => t.row === row && t.col === col);
    if(!target) return null;
    const sk = SKILLS[user.type];
    const ev = newEvent(user, row, col);
    ev.skill = { type:user.type, name:sk.name, hits:[], heals:[], spawn:null, dive:null, area:target.area };
    g.passes = 0;
    g.sp[user.owner] = 0;
    const { placeAt, removePiece, land } = boardActions(g, user, ev);
    const hit = (r, c, dmg) => {
      if(g.gameOver) return;
      const p = enemyAt(g, user.owner, r, c);
      if(!p) return;
      const blocked = !!p.shield;
      if(blocked) p.shield = false; else p.hp -= dmg;
      const killed = p.hp <= 0;
      ev.skill.hits.push({ id:p.id, row:r, col:c, dmg: blocked ? 0 : dmg, blocked, killed });
      if(killed) removePiece(p);
    };
    const DMG = { QUEEN:1, ROOK:2, ARCHER:1, BISHOP:2, KNIGHT:2, FIGHTER:3 };
    if(user.type === 'KING'){
      for(const [r, c] of target.area){
        const p = pieceAt(g.pieces, r, c);
        if(!p || p.owner !== user.owner) continue;
        const max = PIECE_TYPES[p.type].hp;
        const amount = Math.min(2, max - p.hp);
        if(amount > 0){ p.hp += amount; ev.skill.heals.push({ id:p.id, row:r, col:c, amount }); }
      }
    } else if(user.type === 'PAWN'){
      if(g.nextId == null) g.nextId = g.pieces.reduce((m, p) => Math.max(m, p.id), -1) + 1;
      const baby = makePiece(g.nextId++, 'PAWN', user.owner, row, col);
      g.pieces.push(baby);
      ev.skill.spawn = { id:baby.id, row, col };
    } else if(user.type === 'WYVERN'){
      ev.skill.dive = { from:{ row:user.row, col:user.col }, to:{ row, col } };
      placeAt(user, row, col);
      ev.attackerMoved = true;
      // 着地したマスの効果（ワープ・隠し仕掛け・溶岩・沼）を受けてから、いる場所の周りを攻撃する
      if(land(user, 0, 0, ev) && !g.gameOver){
        ev.skill.area = aroundOf(user.row, user.col);
        for(const [r, c] of ev.skill.area) hit(r, c, 1);
      }
    } else {
      for(const [r, c] of target.area) hit(r, c, DMG[user.type]);
    }
    if(!g.gameOver) finishTurn(g, ev);
    const a = g.pieces.find(p => p.id === pieceId);
    ev.end = a ? { row:a.row, col:a.col } : null;
    return ev;
  }

  // 【仮ルール・要社長確認】動かせる駒が1つもない側は手番をパスする。両陣営が続けてパスしたら引き分け。
  function passTurn(g){
    g.passes += 1;
    if(g.passes >= 2){ endGame(g, null, 'stalemate'); return; }
    finishTurn(g);
  }

  const api = {
    BOARD_SIZE, PIECE_TYPES, TERRAIN_LABEL, TERRAIN_EFFECT, PIECE_VALUE, TERRAIN_MAP, FIELDS, FIELD_KEYS, DEFAULT_TERRAIN,
    BACK_ROW, FRONT_ROW, RIVER_CROSSERS, PROMOTE_TO, MAX_TURNS_PER_SIDE, MAX_PLIES, MINES_PER_HALF, MINE_DAMAGE, HEALS_PER_HALF, HEAL_AMOUNT, SHIELDS_PER_HALF, LAVA_DAMAGE, SPRING_HEAL, NO_HIDDEN_ON,
    SP_MAX, SKILLS, ARMY_COST, ARMY_BUDGET, MAX_PAWNS, CLASSIC_ARMY,
    gainSp, skillReady, getSkillTargets, applySkill, armyCost, armyProblem, randomArmy,
    makePiece, buildInitialPieces, placeHidden, createGame, cloneGame, other, inBounds, pieceAt,
    forwardDir, promotionRow, damageTo, attackDamage, terrainOf, getLegalMoves, hasAnyLegalMove, applyMove, passTurn,
  };
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
