/*
 * Shared sound effects for the games, synthesised with Web Audio (no audio files).
 * Exposes window.PompomSound. Volume / mute are remembered in localStorage.
 */
(() => {
  'use strict';

  const KEY = 'pulley-demo-sound'; // keep the original key so a saved volume carries over
  let volume = 0.6;
  let muted = false;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && typeof saved.volume === 'number') {
      volume = Math.min(1, Math.max(0, saved.volume));
      muted = Boolean(saved.muted);
    }
  } catch (_) { /* storage unavailable: use defaults */ }

  let ctx = null, master = null, noiseBuf = null;
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ volume, muted })); } catch (_) { /* ignore */ }
  };
  const level = () => (muted ? 0 : volume * volume); // perceptual-ish curve
  const apply = () => { if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); };

  // Must be called from a user gesture the first time (browser autoplay rules)
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (_) { return null; }
      master = ctx.createGain();
      master.gain.value = level();
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const ready = () => ctx !== null && ctx.state === 'running' && level() > 0;

  function envelope(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function tone(type, f0, f1, t, dur, peak) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    envelope(g, t, peak, 0.005, dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function noise(t, dur, peak, filterType, freq, q = 1) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    envelope(g, t, peak, 0.003, dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.05);
  }

  const api = {
    ensure,
    get volume() { return volume; },
    get muted() { return muted; },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, v));
      if (volume > 0) muted = false;
      apply();
      save();
    },
    toggleMute() {
      muted = !muted;
      if (!muted && volume === 0) volume = 0.5;
      apply();
      save();
    },
    tick() { // pulley / gear click
      if (!ready()) return;
      const t = ctx.currentTime;
      noise(t, 0.035, 0.16, 'bandpass', 1500 + Math.random() * 700, 4);
      tone('sine', 540, 400, t, 0.04, 0.05);
    },
    effort() { // "hup!" when it is too heavy
      if (!ready()) return;
      const t = ctx.currentTime;
      const p = 0.9 + Math.random() * 0.2;
      tone('triangle', 240 * p, 150 * p, t, 0.17, 0.32);
      tone('sine', 120 * p, 80 * p, t, 0.17, 0.18);
    },
    chime() { // success
      if (!ready()) return;
      const t = ctx.currentTime;
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => {
        tone('sine', f, f, t + i * 0.09, 0.5, 0.2);
        tone('triangle', f * 2, f * 2, t + i * 0.09, 0.22, 0.03);
      });
    },
    thud() { // something landed
      if (!ready()) return;
      const t = ctx.currentTime;
      tone('sine', 120, 50, t, 0.22, 0.45);
      noise(t, 0.08, 0.12, 'lowpass', 500);
    },
    pop() { // UI buttons
      if (!ready()) return;
      tone('sine', 520, 880, ctx.currentTime, 0.07, 0.16);
    },
    warn() { // too fast warning beep
      if (!ready()) return;
      const t = ctx.currentTime;
      tone('square', 880, 880, t, 0.06, 0.05);
      tone('square', 880, 880, t + 0.1, 0.06, 0.05);
    },
    fail() { // game over "wah-wah"
      if (!ready()) return;
      const t = ctx.currentTime;
      tone('triangle', 440, 300, t, 0.3, 0.25);
      tone('triangle', 330, 150, t + 0.32, 0.6, 0.25);
      noise(t + 0.15, 0.25, 0.1, 'lowpass', 700);
    },

    // Wire up the top-right control: #soundCtrl, #muteBtn, #volSlider
    bindControl() {
      const ctrl = document.getElementById('soundCtrl');
      const muteBtn = document.getElementById('muteBtn');
      const slider = document.getElementById('volSlider');
      if (!ctrl || !muteBtn || !slider) return;
      const sync = () => {
        const off = muted || volume === 0;
        slider.value = String(Math.round(volume * 100));
        ctrl.classList.toggle('is-muted', off);
        muteBtn.setAttribute('aria-pressed', String(off));
        muteBtn.setAttribute('aria-label', off ? 'เปิดเสียง' : 'ปิดเสียง');
      };
      slider.addEventListener('input', () => {
        ensure();
        api.setVolume(Number(slider.value) / 100);
        sync();
      });
      slider.addEventListener('change', () => api.pop()); // preview the new level
      muteBtn.addEventListener('click', () => {
        ensure();
        api.toggleMute();
        sync();
        api.pop();
      });
      sync();
    },
  };

  window.PompomSound = api;
})();
