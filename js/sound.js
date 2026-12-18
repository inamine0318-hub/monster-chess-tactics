// 効果音（音声ファイルを使わず Web Audio で合成）。表示専用で、ゲームの処理には影響しない。
(function (root) {
  'use strict';
  const KEY = 'mct.sound';
  let ctx = null;
  let enabled = true;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (e) {}

  function audio(){
    if(!ctx){
      const AC = root.AudioContext || root.webkitAudioContext;
      if(!AC) return null;
      ctx = new AC();
    }
    if(ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // 1音：周波数 f0→f1 へ変化させながら dur 秒鳴らす
  function tone(f0, f1, dur, type, vol, delay){
    const a = audio();
    if(!a) return;
    const t = a.currentTime + (delay || 0);
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  const SOUNDS = {
    select:  () => tone(660, 880, 0.07, 'triangle', 0.08),
    move:    () => tone(320, 220, 0.12, 'triangle', 0.14),
    attack:  () => { tone(180, 60, 0.18, 'sawtooth', 0.12); tone(900, 300, 0.08, 'square', 0.05); },
    ko:      () => { tone(520, 90, 0.35, 'sawtooth', 0.12); tone(1200, 400, 0.2, 'triangle', 0.06, 0.05); },
    promote: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.1, i * 0.07)),
    pass:    () => tone(300, 300, 0.15, 'sine', 0.08),
    mine:    () => { tone(90, 30, 0.5, 'sawtooth', 0.18); tone(260, 50, 0.35, 'square', 0.08); tone(1400, 200, 0.15, 'triangle', 0.05); },
    heal:    () => [659, 784, 988, 1319].forEach((f, i) => tone(f, f * 1.02, 0.18, 'sine', 0.09, i * 0.06)),
    shield:  () => { tone(880, 1320, 0.2, 'triangle', 0.09); tone(1760, 1760, 0.25, 'sine', 0.05, 0.08); },
    block:   () => { tone(1500, 900, 0.12, 'square', 0.07); tone(2400, 1800, 0.2, 'triangle', 0.06); },
    win:     () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.22, 'triangle', 0.13, i * 0.12)),
    lose:    () => [440, 370, 311, 262].forEach((f, i) => tone(f, f * 0.98, 0.25, 'sine', 0.13, i * 0.15)),
    // ステージの仕掛け・格闘家の押し出し
    lava:    () => { tone(140, 70, 0.4, 'sawtooth', 0.12); tone(600, 200, 0.3, 'triangle', 0.05, 0.05); },
    warp:    () => [392, 523, 784, 1175, 1568].forEach((f, i) => tone(f, f * 1.5, 0.12, 'sine', 0.07, i * 0.04)),
    slide:   () => { tone(1400, 700, 0.3, 'triangle', 0.06); tone(2100, 1600, 0.2, 'sine', 0.03, 0.05); },
    stuck:   () => { tone(180, 110, 0.25, 'sine', 0.13); tone(120, 80, 0.3, 'sine', 0.1, 0.12); },
    spring:  () => [784, 988, 1175].forEach((f, i) => tone(f, f * 1.03, 0.2, 'sine', 0.07, i * 0.08)),
    skill:   () => { [523, 784, 1047, 1568].forEach((f, i) => tone(f, f * 1.02, 0.16, 'square', 0.06, i * 0.05)); tone(90, 40, 0.5, 'sawtooth', 0.12, 0.2); },
    push:    () => { tone(220, 90, 0.15, 'square', 0.12); tone(160, 60, 0.25, 'sawtooth', 0.1, 0.06); },
    draw:    () => [440, 440, 523].forEach((f, i) => tone(f, f, 0.2, 'sine', 0.1, i * 0.15)),
  };

  root.Sound = {
    // AudioContext の生成は数百ms かかることがあるので、最初の効果音の直前ではなく
    // 画面切り替えの裏で先に済ませておく（盤面での最初のクリックが引っかからないように）
    warmUp(){
      if(!enabled || ctx) return;
      setTimeout(() => {
        try {
          const a = audio();
          if(!a) return;
          // 無音を一度鳴らして、音声出力の立ち上げもここで済ませる
          const src = a.createBufferSource();
          src.buffer = a.createBuffer(1, 1, a.sampleRate);
          src.connect(a.destination);
          src.start();
        } catch (e) {}
      }, 0);
    },
    play(name){
      if(!enabled || !SOUNDS[name]) return;
      try { SOUNDS[name](); } catch (e) {}
    },
    // BGM（js/bgm.js）と同じ AudioContext を使うための入り口
    context(){ return audio(); },
    isEnabled(){ return enabled; },
    setEnabled(on){
      enabled = !!on;
      try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (e) {}
    },
  };
})(window);
