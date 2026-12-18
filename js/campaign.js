// 冒険モード（ステージを順番に攻略する）のデータ。画面に依存しない。
// ブラウザでは window.Campaign、Node（テスト）では require('./js/campaign') で使う。
// 【社長指示（C案）・章の並び、敵の軍団、ご褒美の中身は仮】
(function (root) {
  'use strict';

  // 最初から使える駒（残りは章をクリアすると仲間になる）
  const START_UNLOCKED = ['KING', 'PAWN', 'ROOK', 'KNIGHT', 'BISHOP', 'ARCHER'];
  // 最初の軍資金（編成の予算）。章のご褒美で増える
  const START_BUDGET = 12;

  const P = 'PAWN';
  // field＝ステージ、level＝CPUの強さ、enemy＝敵の軍団、reward＝クリアのご褒美（unlock＝仲間になる駒、budget＝軍資金の増加）
  const CHAPTERS = [
    { title:'第1章 渓谷の見張り',   field:'canyon',   level:'easy',
      story:'大河の向こうに、ゴブリンを連れた見張り部隊。まずは橋を押さえて王を討て。',
      enemy:['KING', 'ROOK', 'KNIGHT', P, P, P, P, P],
      reward:{ unlock:'FIGHTER', budget:1 } },
    { title:'第2章 凍てつく湖',     field:'ice',      level:'easy',
      story:'氷の上では足が止まらない。滑った先まで読んで攻めよう。',
      enemy:['KING', 'FIGHTER', 'BISHOP', 'ARCHER', P, P, P, P, P],
      reward:{ unlock:'WYVERN', budget:1 } },
    { title:'第3章 湿地の待ち伏せ', field:'marsh',    level:'normal',
      story:'沼に足を取られた隙を、ワイバーンが狙っている。',
      enemy:['KING', 'FIGHTER', 'KNIGHT', 'WYVERN', P, P, P, P, P],
      reward:{ unlock:'QUEEN', budget:2 } },
    { title:'第4章 遺跡の魔導師',   field:'ruins',    level:'normal',
      story:'ワープ魔法陣を使いこなす大魔法使い。出口をふさいで迎え撃て。',
      enemy:['KING', 'QUEEN', 'WYVERN', 'KNIGHT', P, P, P, P, P],
      reward:{ budget:1 } },
    { title:'第5章 火山の城壁',     field:'fortress', level:'hard',
      story:'溶岩に囲まれた要塞。城壁の内側の森にこもる敵を崩せ。',
      enemy:['KING', 'QUEEN', 'ROOK', 'FIGHTER', 'ARCHER', P, P, P, P],
      reward:{ budget:1 } },
    { title:'最終章 聖なる神殿',    field:'temple',   level:'hard',
      story:'泉を守るのは魔王の精鋭部隊。最後の決戦だ。',
      enemy:['KING', 'QUEEN', 'ROOK', 'FIGHTER', 'WYVERN', 'BISHOP', P, P, P, P, P, P],
      reward:{} },
  ];

  // cleared 章までクリアしたときの状態（使える駒と軍資金）
  function stateAfter(cleared){
    const unlocked = START_UNLOCKED.slice();
    let budget = START_BUDGET;
    CHAPTERS.slice(0, cleared).forEach(ch => {
      if(ch.reward.unlock && !unlocked.includes(ch.reward.unlock)) unlocked.push(ch.reward.unlock);
      budget += ch.reward.budget || 0;
    });
    return { unlocked, budget };
  }

  const api = { START_UNLOCKED, START_BUDGET, CHAPTERS, stateAfter };
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Campaign = api;
})(typeof window !== 'undefined' ? window : globalThis);
