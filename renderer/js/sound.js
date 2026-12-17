/* Диа — мягкие синтезированные звуки интерфейса (Web Audio API, без файлов и сети) */
(function () {
  const state = {
    enabled: true,
    volume: 0.55,
    theme: 'soft',
    ctx: null,
    played: 0,
    last: '',
    failed: false,
    outputGain: 0,
  };

  function ensureCtx() {
    if (state.ctx) {
      try { if (state.ctx.state === 'suspended') state.ctx.resume().catch(() => {}); } catch (e) { /* ignore */ }
      return state.ctx;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { state.failed = true; return null; }
      state.ctx = new AC();
      if (state.ctx.state === 'suspended') state.ctx.resume().catch(() => {});
      return state.ctx;
    } catch (e) {
      state.failed = true;
      return null;
    }
  }

  // Мягкий тон: синус/треугольник с плавной атакой и экспоненциальным затуханием.
  function tone(ctx, out, opts) {
    const { freq, start, dur, peak, type, toFreq, detune } = opts;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (toFreq && toFreq > 0) {
      try { osc.frequency.exponentialRampToValueAtTime(toFreq, start + dur * 0.72); } catch (e) { /* ignore */ }
    }
    if (detune) osc.detune.setValueAtTime(detune, start);
    const attack = Math.min(0.018, dur * 0.22);
    const amp = Math.max(0.0001, peak);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(amp, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  function play(kind) {
    const k = kind || 'tap';
    state.played++;
    state.last = k;
    if (!state.enabled) return false;
    const ctx = ensureCtx();
    if (!ctx) return false;
    const vol = Math.max(0, Math.min(1, Number(state.volume)));
    const QUIET = 0.2;
    state.outputGain = 0.85 * QUIET * vol;
    if (vol <= 0.001) return true;
    try {
      const t = ctx.currentTime + 0.008;
      const master = ctx.createGain();
      // Общий уровень звуков интерфейса в 5 раз тише исходной калибровки.
      master.gain.value = state.outputGain;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = state.theme === 'glass' ? 5200 : 3600;
      lp.Q.value = 0.35;
      master.connect(lp);
      lp.connect(ctx.destination);
      const glass = state.theme === 'glass';
      if (k === 'tap') {
        if (glass) {
          tone(ctx, master, { freq: 880, start: t, dur: 0.09, peak: 0.075, type: 'sine' });
          tone(ctx, master, { freq: 1318.5, start: t + 0.012, dur: 0.075, peak: 0.032, type: 'sine' });
        } else {
          tone(ctx, master, { freq: 440, start: t, dur: 0.09, peak: 0.085, type: 'sine', toFreq: 466 });
          tone(ctx, master, { freq: 659.25, start: t + 0.01, dur: 0.075, peak: 0.03, type: 'triangle' });
        }
      } else if (k === 'pick') {
        if (glass) {
          tone(ctx, master, { freq: 659.25, start: t, dur: 0.075, peak: 0.04, type: 'sine', toFreq: 783.99 });
        } else {
          tone(ctx, master, { freq: 261.63, start: t, dur: 0.085, peak: 0.065, type: 'sine', toFreq: 293.66 });
          tone(ctx, master, { freq: 392, start: t + 0.005, dur: 0.06, peak: 0.022, type: 'triangle' });
        }
      } else if (k === 'drop') {
        if (glass) {
          tone(ctx, master, { freq: 783.99, start: t, dur: 0.12, peak: 0.06, type: 'sine', toFreq: 659.25 });
          tone(ctx, master, { freq: 1174.66, start: t + 0.05, dur: 0.11, peak: 0.022, type: 'sine' });
        } else {
          tone(ctx, master, { freq: 196, start: t, dur: 0.13, peak: 0.07, type: 'sine', toFreq: 164.81 });
          tone(ctx, master, { freq: 392, start: t + 0.008, dur: 0.1, peak: 0.045, type: 'sine', toFreq: 349.23 });
        }
      } else if (k === 'pop') {
        if (glass) {
          tone(ctx, master, { freq: 1046.5, start: t, dur: 0.1, peak: 0.045, type: 'sine', toFreq: 1318.5 });
        } else {
          tone(ctx, master, { freq: 329.63, start: t, dur: 0.11, peak: 0.06, type: 'sine', toFreq: 440 });
          tone(ctx, master, { freq: 659.25, start: t + 0.015, dur: 0.08, peak: 0.022, type: 'sine' });
        }
      } else if (k === 'connect') {
        const seq = glass ? [783.99, 1046.5, 1318.5] : [392, 523.25, 659.25];
        seq.forEach((f, i) => tone(ctx, master, { freq: f, start: t + i * 0.055, dur: 0.16, peak: 0.05 - i * 0.01, type: 'sine' }));
      } else {
        tone(ctx, master, { freq: 440, start: t, dur: 0.08, peak: 0.07, type: 'sine' });
      }
      return true;
    } catch (e) {
      state.failed = true;
      return false;
    }
  }

  function configure(p) {
    if (!p) return;
    if (typeof p.enabled === 'boolean') state.enabled = p.enabled;
    if (typeof p.volume === 'number' && isFinite(p.volume)) state.volume = Math.max(0, Math.min(1, p.volume));
    if (p.theme === 'soft' || p.theme === 'glass') state.theme = p.theme;
  }

  window.DiaSound = {
    configure,
    play,
    getState() {
      return { enabled: state.enabled, volume: state.volume, theme: state.theme, played: state.played, last: state.last, failed: state.failed, hasCtx: !!state.ctx, outputGain: state.outputGain };
    },
    resetCount() { state.played = 0; state.last = ''; },
  };
})();
