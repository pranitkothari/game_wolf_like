'use strict';
// =====================================================================
//  Sound: every sound effect and all music is synthesized live with the
//  Web Audio API. No audio files.
// =====================================================================
const Sound = (() => {
  let ctx = null, master, sfxBus, musicBus, revSend, noiseBuf;
  let volume = 0.8, musicOn = true, voiceOn = true;
  const listener = { x: 0, y: 0, a: 0 };

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = musicOn ? 0.32 : 0; musicBus.connect(master);
    const conv = ctx.createConvolver(); conv.buffer = impulse(2.2, 2.8);
    revSend = ctx.createGain(); revSend.gain.value = 0.22;
    revSend.connect(conv); conv.connect(master);
    const musicRev = ctx.createGain(); musicRev.gain.value = 0.5; musicBus.connect(musicRev); musicRev.connect(conv);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function impulse(dur, decay) {
    const len = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = b.getChannelData(ch);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  function out(pan, gain, wet = 1) {
    const g = ctx.createGain(); g.gain.value = gain;
    let tail = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p); tail = p;
    }
    tail.connect(sfxBus);
    if (wet > 0) {
      const w = ctx.createGain(); w.gain.value = wet; tail.connect(w); w.connect(revSend);
    }
    return g;
  }

  function osc(o, { type = 'square', f = 440, f2 = 0, t = 0, dur = 0.2, v = 0.3, a = 0.004, vib = 0, vibF = 30 }) {
    const now = ctx.currentTime + t;
    const n = ctx.createOscillator(); n.type = type;
    n.frequency.setValueAtTime(f, now);
    if (f2) n.frequency.exponentialRampToValueAtTime(Math.max(1, f2), now + dur);
    if (vib) {
      const l = ctx.createOscillator(); l.frequency.value = vibF;
      const lg = ctx.createGain(); lg.gain.value = vib;
      l.connect(lg); lg.connect(n.frequency); l.start(now); l.stop(now + dur + 0.05);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(v, now + a);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    n.connect(g); g.connect(o); n.start(now); n.stop(now + dur + 0.05);
  }

  function noise(o, { t = 0, dur = 0.2, v = 0.3, type = 'lowpass', f = 2000, f2 = 0, q = 1, a = 0.003 }) {
    const now = ctx.currentTime + t;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, now);
    if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(v, now + a);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    s.connect(fl); fl.connect(g); g.connect(o);
    s.start(now, Math.random() * 1.5); s.stop(now + dur + 0.05);
  }

  const SFX = {
    pistol(o) { osc(o, { type: 'square', f: 1100, f2: 140, dur: 0.14, v: 0.3 }); noise(o, { dur: 0.12, v: 0.45, f: 4000, f2: 500 }); osc(o, { type: 'sine', f: 190, f2: 45, dur: 0.2, v: 0.5 }); },
    rifle(o) { osc(o, { type: 'sawtooth', f: 1600, f2: 260, dur: 0.1, v: 0.22 }); osc(o, { type: 'square', f: 520, f2: 110, dur: 0.09, v: 0.14 }); noise(o, { dur: 0.08, v: 0.3, type: 'bandpass', f: 2600, q: 2 }); osc(o, { type: 'sine', f: 140, f2: 50, dur: 0.1, v: 0.35 }); },
    wrench(o) { noise(o, { dur: 0.22, v: 0.3, type: 'bandpass', f: 500, f2: 2600, q: 3 }); },
    wrenchHit(o) { osc(o, { type: 'triangle', f: 240, f2: 60, dur: 0.16, v: 0.7 }); noise(o, { dur: 0.1, v: 0.5, f: 1800 }); osc(o, { type: 'sine', f: 2100, dur: 0.35, v: 0.06 }); },
    click(o) { osc(o, { type: 'square', f: 1400, dur: 0.03, v: 0.15 }); osc(o, { type: 'square', f: 900, t: 0.05, dur: 0.03, v: 0.12 }); },
    door(o) { noise(o, { dur: 0.75, v: 0.3, type: 'bandpass', f: 250, f2: 1100, q: 2.5 }); osc(o, { type: 'sawtooth', f: 55, f2: 85, dur: 0.75, v: 0.13 }); osc(o, { type: 'sine', f: 1320, dur: 0.07, v: 0.08 }); },
    doorClose(o) { noise(o, { dur: 0.6, v: 0.3, type: 'bandpass', f: 1000, f2: 250, q: 2.5 }); osc(o, { type: 'sine', f: 80, f2: 35, t: 0.55, dur: 0.25, v: 0.55 }); },
    pushwall(o) { noise(o, { dur: 2.0, v: 0.55, type: 'lowpass', f: 260, f2: 90, a: 0.05 }); osc(o, { type: 'sawtooth', f: 42, f2: 32, dur: 2.0, v: 0.18, a: 0.05 }); },
    pickup(o) { [660, 880, 1320].forEach((f, i) => osc(o, { type: 'square', f, t: i * 0.045, dur: 0.09, v: 0.12 })); },
    health(o) { [523, 659, 784, 1046].forEach((f, i) => osc(o, { type: 'sine', f, t: i * 0.05, dur: 0.22, v: 0.22 })); },
    ammo(o) { noise(o, { dur: 0.05, v: 0.3, f: 3000 }); osc(o, { type: 'square', f: 300, f2: 620, dur: 0.08, v: 0.15 }); osc(o, { type: 'square', f: 460, f2: 920, t: 0.07, dur: 0.08, v: 0.15 }); },
    key(o) { [784, 988, 1175, 1568].forEach((f, i) => osc(o, { type: 'triangle', f, t: i * 0.07, dur: 0.35, v: 0.22 })); },
    weapon(o) { noise(o, { dur: 0.08, v: 0.4, f: 2500 }); noise(o, { t: 0.15, dur: 0.08, v: 0.4, f: 3500 }); [392, 494, 587, 784].forEach((f, i) => osc(o, { type: 'sawtooth', f, t: 0.2 + i * 0.06, dur: 0.3, v: 0.1 })); },
    crystal(o) { [1568, 2093, 2637, 3136].forEach((f, i) => osc(o, { type: 'sine', f, t: i * 0.04, dur: 0.5, v: 0.12 })); },
    overcharge(o) { osc(o, { type: 'sawtooth', f: 200, f2: 1600, dur: 0.6, v: 0.15 }); [523, 784, 1046, 1568].forEach((f, i) => osc(o, { type: 'triangle', f, t: 0.3 + i * 0.06, dur: 0.5, v: 0.15 })); },
    secret(o) { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => osc(o, { type: 'triangle', f, t: i * 0.08, dur: 0.45, v: 0.2 })); },
    hurt(o) { noise(o, { dur: 0.18, v: 0.45, f: 900 }); osc(o, { type: 'sawtooth', f: 220, f2: 80, dur: 0.2, v: 0.25 }); },
    playerDeath(o) { osc(o, { type: 'sawtooth', f: 320, f2: 30, dur: 1.4, v: 0.35 }); noise(o, { dur: 1.6, v: 0.4, f: 1500, f2: 80 }); },
    droneAlert(o) { osc(o, { type: 'square', f: 1250, dur: 0.07, v: 0.15 }); osc(o, { type: 'square', f: 1650, t: 0.1, dur: 0.07, v: 0.15 }); },
    droneFire(o) { osc(o, { type: 'sawtooth', f: 1800, f2: 220, dur: 0.28, v: 0.18 }); osc(o, { type: 'sine', f: 600, f2: 150, dur: 0.28, v: 0.2 }); },
    droneDie(o) { noise(o, { dur: 0.5, v: 0.5, f: 3000, f2: 200 }); osc(o, { type: 'square', f: 900, f2: 60, dur: 0.5, v: 0.18, vib: 200, vibF: 40 }); },
    mutantAlert(o) { osc(o, { type: 'sawtooth', f: 120, f2: 70, dur: 0.7, v: 0.35, vib: 18, vibF: 22 }); noise(o, { dur: 0.6, v: 0.3, type: 'bandpass', f: 500, q: 4 }); },
    mutantAttack(o) { noise(o, { dur: 0.16, v: 0.4, type: 'bandpass', f: 1400, f2: 500, q: 2 }); osc(o, { type: 'sawtooth', f: 160, f2: 90, dur: 0.25, v: 0.25, vib: 20, vibF: 30 }); },
    mutantDie(o) { osc(o, { type: 'sawtooth', f: 170, f2: 40, dur: 1.0, v: 0.35, vib: 25, vibF: 14 }); noise(o, { dur: 0.8, v: 0.25, type: 'lowpass', f: 700, f2: 100 }); },
    sentryAlert(o) { osc(o, { type: 'square', f: 880, dur: 0.08, v: 0.15 }); osc(o, { type: 'square', f: 660, t: 0.1, dur: 0.08, v: 0.15 }); osc(o, { type: 'square', f: 990, t: 0.2, dur: 0.12, v: 0.15 }); },
    sentryFire(o) { osc(o, { type: 'square', f: 1500, f2: 200, dur: 0.1, v: 0.22 }); noise(o, { dur: 0.09, v: 0.4, f: 5000, f2: 800 }); },
    sentryDie(o) { noise(o, { dur: 0.7, v: 0.45, type: 'highpass', f: 1200 }); osc(o, { type: 'square', f: 420, f2: 40, dur: 0.7, v: 0.18 }); },
    bossRoar(o) { osc(o, { type: 'sawtooth', f: 55, f2: 40, dur: 1.6, v: 0.4, vib: 6, vibF: 7 }); osc(o, { type: 'sawtooth', f: 82, f2: 61, dur: 1.6, v: 0.3, vib: 5, vibF: 9 }); noise(o, { dur: 1.4, v: 0.3, type: 'bandpass', f: 300, q: 3 }); },
    bossFire(o) { osc(o, { type: 'sine', f: 140, f2: 40, dur: 0.4, v: 0.6 }); osc(o, { type: 'sawtooth', f: 500, f2: 90, dur: 0.35, v: 0.2 }); },
    bossHit(o) { osc(o, { type: 'square', f: 300, f2: 180, dur: 0.08, v: 0.15 }); },
    explosion(o) { noise(o, { dur: 1.3, v: 0.9, f: 1400, f2: 60, a: 0.002 }); osc(o, { type: 'sine', f: 90, f2: 28, dur: 0.9, v: 0.8 }); },
    projHit(o) { noise(o, { dur: 0.15, v: 0.3, type: 'bandpass', f: 1800, f2: 400, q: 2 }); },
    enemyHit(o) { noise(o, { dur: 0.07, v: 0.35, f: 1200 }); },
    metalHit(o) { osc(o, { type: 'square', f: 1800, f2: 900, dur: 0.05, v: 0.08 }); noise(o, { dur: 0.05, v: 0.2, type: 'highpass', f: 3000 }); },
    use(o) { osc(o, { type: 'sine', f: 160, f2: 130, dur: 0.12, v: 0.25 }); },
    denied(o) { osc(o, { type: 'square', f: 220, dur: 0.12, v: 0.15 }); osc(o, { type: 'square', f: 165, t: 0.15, dur: 0.2, v: 0.15 }); },
    terminal(o) { for (let i = 0; i < 5; i++) osc(o, { type: 'square', f: 900 + Math.random() * 1400, t: i * 0.05, dur: 0.04, v: 0.07 }); },
    radio(o) { noise(o, { dur: 0.25, v: 0.15, type: 'bandpass', f: 2200, q: 1.5 }); osc(o, { type: 'sine', f: 1900, t: 0.22, dur: 0.06, v: 0.06 }); },
    blip(o) { osc(o, { type: 'square', f: 1300 + Math.random() * 300, dur: 0.018, v: 0.035 }); },
    tick(o) { osc(o, { type: 'square', f: 2100, dur: 0.02, v: 0.06 }); },
    step(o) { noise(o, { dur: 0.06, v: 0.08, type: 'lowpass', f: 380 }); },
    levelEnd(o) { [392, 523, 659, 784, 1046].forEach((f, i) => osc(o, { type: 'square', f, t: i * 0.1, dur: 0.4, v: 0.1 })); },
    weaponSwitch(o) { noise(o, { dur: 0.05, v: 0.25, f: 2600 }); osc(o, { type: 'square', f: 500, f2: 800, t: 0.06, dur: 0.05, v: 0.06 }); },
    heartbeat(o) { osc(o, { type: 'sine', f: 60, f2: 40, dur: 0.15, v: 0.5 }); osc(o, { type: 'sine', f: 55, f2: 38, t: 0.2, dur: 0.15, v: 0.35 }); },
  };

  function play(name, x, y, vol = 1) {
    if (!ctx || !SFX[name]) return;
    let pan = 0, g = vol, wet = 1;
    if (x !== undefined) {
      const dx = x - listener.x, dy = y - listener.y, d = Math.hypot(dx, dy);
      if (d > 26) return;
      g *= 1 / (1 + d * 0.2);
      wet = Math.min(1.6, 0.6 + d * 0.06);
      pan = d < 0.5 ? 0 : Math.sin(Math.atan2(dy, dx) - listener.a) * 0.85;
    }
    SFX[name](out(pan, g, wet));
  }

  // ------------------------------------------------------------- music
  const TRACKS = [
    { bpm: 92, root: 45, prog: [0, 0, -4, -2], chord: [0, 7, 15, 19], arp: [0, 7, 12, 15, 19, 15, 12, 7], arpEvery: 2, drums: 'soft', arpType: 'triangle' },
    { bpm: 84, root: 43, prog: [0, 1, 0, -2], chord: [0, 7, 13, 19], arp: [0, 13, 7, 12, 0, 15, 7, 13], arpEvery: 2, drums: 'tribal', arpType: 'sine' },
    { bpm: 112, root: 40, prog: [0, 0, 3, -2], chord: [0, 7, 12, 15], arp: [0, 12, 15, 12, 19, 12, 15, 24], arpEvery: 1, drums: 'drive', arpType: 'square' },
    { bpm: 138, root: 38, prog: [0, 1, -2, -1], chord: [0, 6, 12, 15], arp: [0, 12, 6, 12, 15, 12, 18, 12], arpEvery: 1, drums: 'boss', arpType: 'sawtooth' },
    { bpm: 70, root: 48, prog: [0, -3, -5, -7], chord: [0, 7, 16, 19], arp: [0, 7, 12, 16, 19, 16, 12, 7], arpEvery: 2, drums: 'none', arpType: 'triangle' },
  ];
  let timer = null, step = 0, nextT = 0, track = null, trackIdx = -1;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function mnote(type, freq, t, dur, v, cutoff = 2000, attack = 0.01) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(musicBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function mdrum(kind, t, v = 1) {
    if (kind === 'kick') {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.9 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.35);
    } else {
      const s = ctx.createBufferSource(); s.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = kind === 'hat' ? 'highpass' : 'bandpass';
      f.frequency.value = kind === 'hat' ? 7000 : 1800;
      const g = ctx.createGain();
      const len = kind === 'hat' ? 0.04 : 0.18;
      g.gain.setValueAtTime((kind === 'hat' ? 0.18 : 0.5) * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      s.connect(f); f.connect(g); g.connect(musicBus); s.start(t, Math.random()); s.stop(t + len + 0.02);
    }
  }
  function playStep(s, t) {
    const T = track, spb = 60 / T.bpm / 4;
    const bar = Math.floor(s / 16) % T.prog.length, p = s % 16;
    const root = T.root + T.prog[bar];
    if (p === 0) T.chord.forEach(n => mnote('triangle', mtof(root + 12 + n), t, spb * 16, 0.045, 1200, 0.6));
    if (p === 0 || p === 8 || (T.drums !== 'soft' && p === 11))
      mnote('sawtooth', mtof(root), t, spb * (p === 11 ? 2 : 6), 0.16, 420);
    if (p % T.arpEvery === 0 && !(T.drums === 'soft' && bar % 2 === 1 && p > 8)) {
      const n = T.arp[(s / T.arpEvery) % T.arp.length | 0];
      mnote(T.arpType, mtof(root + 24 + n), t, spb * 1.6, T.arpType === 'sawtooth' || T.arpType === 'square' ? 0.03 : 0.05, 2600);
    }
    switch (T.drums) {
      case 'soft': if (p === 0) mdrum('kick', t, 0.6); if (p % 4 === 2) mdrum('hat', t, 0.5); break;
      case 'tribal': if (p === 0 || p === 6 || p === 10) mdrum('kick', t, 0.7); if (p === 12) mdrum('snare', t, 0.4); break;
      case 'drive': if (p % 8 === 0 || p === 10) mdrum('kick', t); if (p === 4 || p === 12) mdrum('snare', t); if (p % 2 === 0) mdrum('hat', t, 0.7); break;
      case 'boss': if (p % 4 === 0) mdrum('kick', t); if (p === 4 || p === 12) mdrum('snare', t); mdrum('hat', t, p % 2 ? 0.4 : 0.8); break;
    }
  }
  function schedule() {
    if (!track) return;
    const spb = 60 / track.bpm / 4;
    while (nextT < ctx.currentTime + 0.25) { playStep(step, nextT); nextT += spb; step++; }
  }
  function music(i) {
    if (!ctx || i === trackIdx) return;
    stopMusic();
    trackIdx = i; track = TRACKS[i]; step = 0; nextT = ctx.currentTime + 0.15;
    timer = setInterval(schedule, 60);
  }
  function stopMusic() { if (timer) clearInterval(timer); timer = null; track = null; trackIdx = -1; }

  // ------------------------------------------------------------ voice
  function speak(text, who) {
    if (!voiceOn || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (who === 'WARDEN') { u.pitch = 0.1; u.rate = 0.82; }
      else return;
      u.volume = volume;
      speechSynthesis.speak(u);
    } catch (e) { /* speech is optional */ }
  }

  return {
    init, play, music, stopMusic, speak, listener,
    get ready() { return !!ctx; },
    setVolume(v) { volume = v; if (master) master.gain.value = v; },
    get volume() { return volume; },
    setMusic(on) { musicOn = on; if (musicBus) musicBus.gain.value = on ? 0.32 : 0; },
    get musicOn() { return musicOn; },
    setVoice(on) { voiceOn = on; if (!on && window.speechSynthesis) speechSynthesis.cancel(); },
    get voiceOn() { return voiceOn; },
  };
})();
