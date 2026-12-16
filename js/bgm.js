// BGM（音声ファイルを使わず Web Audio でその場で演奏するオリジナル曲）。表示専用で、ゲームの処理には影響しない。
// 曲は 8 小節のループ。8分音符ごとに、少し先（0.25秒先）までの音を予約して鳴らす。
(function (root) {
  'use strict';
  const KEY = 'mct.bgm';
  let enabled = true;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (e) {}

  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const _ = null;

  // コード：b=ベースの音、p=和音（MIDI ノート番号）
  const CHORDS = {
    Am: { b:45, p:[57,60,64] },
    C:  { b:48, p:[55,60,64] },
    F:  { b:41, p:[57,60,65] },
    G:  { b:43, p:[55,59,62] },
    Em: { b:40, p:[55,59,64] },
    E:  { b:40, p:[56,59,64] },
  };

  const TRACKS = {
    // タイトル：ゆったりした古城の夜
    title: {
      bpm:76, lead:'triangle', leadVol:0.05, drums:false, arpEvery:2,
      chords:['Am','C','F','G','Am','C','F','E'],
      melody:[
        [76,_,_,_,72,_,_,_],
        [74,_,72,_,67,_,_,_],
        [69,_,_,_,72,_,77,_],
        [76,_,_,_,74,_,_,_],
        [72,_,_,_,69,_,72,_],
        [76,_,_,_,79,_,_,_],
        [77,_,76,_,74,_,72,_],
        [71,_,_,_,_,_,_,_],
      ],
    },
    // 対局：駆け引きの緊張感
    battle: {
      bpm:108, lead:'square', leadVol:0.022, drums:true, arpEvery:1,
      chords:['Am','F','G','Em','Am','F','E','E'],
      melody:[
        [69,_,72,_,76,_,74,72],
        [72,_,69,_,65,_,67,69],
        [71,_,67,_,74,_,72,71],
        [67,_,_,_,64,_,67,_],
        [76,_,74,_,72,_,74,76],
        [77,_,76,_,72,_,69,_],
        [68,_,71,_,74,_,76,_],
        [76,_,_,_,74,_,71,_],
      ],
    },
  };

  let ctx = null, master = null, noiseBuf = null;
  let current = null, wanted = null, timer = null, nextTime = 0, step = 0;

  function tone(type, freq, t, dur, vol, attack){
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function kick(t){
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  function noise(t, dur, vol, filterType, freq){
    if(!noiseBuf){
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for(let i=0; i<d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // 8分音符1つ分の音を予約する
  function scheduleStep(tr, s, t){
    const eighth = 60 / tr.bpm / 2;
    const bar = Math.floor(s / 8) % tr.chords.length;
    const i = s % 8;
    const ch = CHORDS[tr.chords[bar]];

    if(i === 0) ch.p.forEach(n => tone('sine', mtof(n), t, eighth * 8, 0.03, 0.3)); // 和音（パッド）

    if(tr.drums){ // ベース：刻む
      if(i === 0 || i === 3 || i === 4 || i === 6) tone('triangle', mtof(ch.b + (i === 3 || i === 6 ? 12 : 0)), t, eighth * 0.9, 0.11);
    } else if(i % 4 === 0){ // ベース：のばす
      tone('triangle', mtof(ch.b), t, eighth * 3.8, 0.09, 0.03);
    }

    if(i % tr.arpEvery === 0){ // アルペジオ
      const k = [0,1,2,1][(i / tr.arpEvery) % 4];
      tone('sine', mtof(ch.p[k] + 12), t, eighth * 0.8 * tr.arpEvery, 0.025);
    }

    const row = tr.melody[bar];
    if(row[i] != null){ // メロディ：次の音まで伸ばす
      let len = 1;
      while(i + len < 8 && row[i + len] == null) len++;
      tone(tr.lead, mtof(row[i]), t, eighth * len * 0.95, tr.leadVol, 0.02);
    }

    if(tr.drums){
      if(i === 0 || i === 4) kick(t);
      if(i === 2 || i === 6) noise(t, 0.12, 0.07, 'bandpass', 1800);
      if(i % 2 === 1) noise(t, 0.04, 0.025, 'highpass', 7000);
    }
  }

  function tick(){
    if(!current || !master) return;
    const tr = TRACKS[current];
    // タイマーが遅れて予約が過去にずれた場合は、まとめて鳴らさずに今から再開する
    if(nextTime < ctx.currentTime - 0.1) nextTime = ctx.currentTime + 0.05;
    while(nextTime < ctx.currentTime + 0.25){
      scheduleStep(tr, step, nextTime);
      nextTime += 60 / tr.bpm / 2;
      step++;
    }
  }

  function stopNow(fade){
    if(timer){ clearInterval(timer); timer = null; }
    if(master && ctx){
      const m = master, t = ctx.currentTime, f = fade == null ? 0.6 : fade;
      m.gain.cancelScheduledValues(t);
      m.gain.setValueAtTime(Math.max(0.0001, m.gain.value), t);
      m.gain.exponentialRampToValueAtTime(0.0001, t + f);
      setTimeout(() => { try { m.disconnect(); } catch (e) {} }, (f + 0.5) * 1000);
    }
    master = null;
    current = null;
  }

  function start(name){
    if(!enabled || !TRACKS[name]) return;
    if(current === name && timer) return;
    stopNow(0.5);
    ctx = root.Sound && root.Sound.context();
    if(!ctx) return;
    master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.45, ctx.currentTime + 1.2); // フェードイン（効果音が埋もれない音量）
    master.connect(ctx.destination);
    current = name;
    step = 0;
    nextTime = ctx.currentTime + 0.1;
    tick();
    timer = setInterval(tick, 50);
  }

  // タブが裏に回ったら音を止め、戻ったら再開する（裏で鳴り続けない・CPUを使わない）
  document.addEventListener('visibilitychange', () => {
    if(!ctx) return;
    if(document.hidden) ctx.suspend();
    else ctx.resume();
  });

  root.Bgm = {
    play(name){ wanted = name; start(name); },
    stop(){ wanted = null; stopNow(); },
    isEnabled(){ return enabled; },
    setEnabled(on){
      enabled = !!on;
      try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (e) {}
      if(enabled && wanted) start(wanted);
      else stopNow(0.3);
    },
  };
})(window);
