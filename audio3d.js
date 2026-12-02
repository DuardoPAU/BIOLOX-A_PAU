/* ============================================================
   XOGO PAU · FASE 5 — Audio procedural (WebAudio, sen ficheiros)
   ------------------------------------------------------------
   Todo o son xérase por síntese: non hai mp3/ogg que descargar,
   así que o xogo segue sendo 100% offline e lixeiro.

   API pública (window.XOGO_AUDIO):
     play(name)        click | pickup | portal | correct | wrong | step | open
     toggle()          silencia / activa (persistente)
     isMuted()
     unlock()          desbloquea o AudioContext tras un xesto
     ambience(theme)   drone ambiental do mundo
     stopAmbience()
     state()           {supported, muted, running, ambience}

   Eventos que escoita (lanzados polo xogo):
     xogo:world-opened, xogo:world-closed, xogo:sample-collected,
     xogo:portal-powered, xogo:answer, xogo:enter-mission
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'xogopau_audio_muted';
  var ctx = null, master = null;
  var ambNodes = null;
  var muted = false;
  var supported = !!(window.AudioContext || window.webkitAudioContext);
  var lastClick = 0;

  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) { /* almacenamento bloqueado */ }

  function ensureCtx() {
    if (ctx) { return ctx; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { return null; }
    try {
      ctx = new AC();
    } catch (e) {
      supported = false;
      return null;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    return ctx;
  }

  function unlock() {
    var c = ensureCtx();
    if (!c) { return false; }
    if (c.state === 'suspended' && c.resume) {
      try { c.resume(); } catch (e) { /* segue suspendido */ }
    }
    return true;
  }

  function now() { return ctx ? ctx.currentTime : 0; }

  /* -------- primitivas de síntese -------- */
  function tone(opts) {
    if (!ctx || muted) { return; }
    var t0 = now() + (opts.delay || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.from, t0);
    if (opts.to && opts.to !== opts.from) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t0 + opts.dur);
    }
    var peak = Math.max(0.0001, opts.gain == null ? 0.12 : opts.gain);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.03, opts.dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + opts.dur + 0.02);
  }

  function noiseBurst(dur, peak, freq, q) {
    if (!ctx || muted) { return; }
    var t0 = now();
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq || 900;
    filter.Q.value = q || 1.1;
    var gain = ctx.createGain();
    gain.gain.value = peak;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
  }

  /* -------- sons do xogo -------- */
  var SOUNDS = {
    click: function () { tone({ from: 620, to: 520, dur: 0.07, type: 'sine', gain: 0.05 }); },
    pickup: function () {
      tone({ from: 660, to: 660, dur: 0.09, type: 'triangle', gain: 0.1 });
      tone({ from: 880, to: 880, dur: 0.09, type: 'triangle', gain: 0.09, delay: 0.08 });
      tone({ from: 1180, to: 1180, dur: 0.14, type: 'sine', gain: 0.08, delay: 0.16 });
    },
    portal: function () {
      tone({ from: 180, to: 760, dur: 0.55, type: 'sawtooth', gain: 0.07 });
      tone({ from: 90, to: 380, dur: 0.55, type: 'sine', gain: 0.09 });
    },
    open: function () {
      tone({ from: 392, to: 392, dur: 0.5, type: 'sine', gain: 0.06 });
      tone({ from: 494, to: 494, dur: 0.5, type: 'sine', gain: 0.05, delay: 0.04 });
      tone({ from: 587, to: 587, dur: 0.6, type: 'sine', gain: 0.045, delay: 0.08 });
    },
    correct: function () {
      tone({ from: 523, to: 523, dur: 0.12, type: 'triangle', gain: 0.1 });
      tone({ from: 659, to: 659, dur: 0.12, type: 'triangle', gain: 0.09, delay: 0.1 });
      tone({ from: 784, to: 784, dur: 0.2, type: 'triangle', gain: 0.09, delay: 0.2 });
    },
    wrong: function () {
      tone({ from: 240, to: 130, dur: 0.28, type: 'square', gain: 0.07 });
      tone({ from: 180, to: 96, dur: 0.32, type: 'sawtooth', gain: 0.05, delay: 0.06 });
    },
    step: function () { noiseBurst(0.055, 0.035, 720, 1.6); }
  };

  function play(name) {
    if (!supported || muted) { return false; }
    if (!ensureCtx()) { return false; }
    if (ctx.state === 'suspended') { unlock(); }
    var fn = SOUNDS[name];
    if (!fn) { return false; }
    try { fn(); } catch (e) { return false; }
    return true;
  }

  /* -------- ambiente do mundo -------- */
  function ambience(theme) {
    if (!supported || muted) { return false; }
    if (!ensureCtx()) { return false; }
    if (ctx.state === 'suspended') { unlock(); }
    stopAmbience();
    try {
      var base = 55;
      if (theme && /universe|galaxy|solar/i.test(theme)) { base = 48; }
      if (theme && /neuron|brain/i.test(theme)) { base = 62; }
      if (theme && /dna|mito/i.test(theme)) { base = 70; }

      var gain = ctx.createGain();
      gain.gain.value = 0.0001;
      gain.gain.exponentialRampToValueAtTime(0.05, now() + 1.6);
      gain.connect(master);

      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.Q.value = 0.6;
      filter.connect(gain);

      var oscA = ctx.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.value = base;
      var oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = base * 1.5 + 0.6;

      var lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.08;
      var lfoGain = ctx.createGain();
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      oscA.connect(filter);
      oscB.connect(filter);
      oscA.start();
      oscB.start();
      lfo.start();

      ambNodes = { gain: gain, oscA: oscA, oscB: oscB, lfo: lfo };
      return true;
    } catch (e) {
      return false;
    }
  }

  function stopAmbience() {
    if (!ambNodes || !ctx) { return; }
    var nodes = ambNodes;
    ambNodes = null;
    try {
      nodes.gain.gain.cancelScheduledValues(now());
      nodes.gain.gain.setValueAtTime(Math.max(0.0001, nodes.gain.gain.value), now());
      nodes.gain.gain.exponentialRampToValueAtTime(0.0001, now() + 0.6);
      var stopAt = now() + 0.7;
      nodes.oscA.stop(stopAt);
      nodes.oscB.stop(stopAt);
      nodes.lfo.stop(stopAt);
    } catch (e) { /* xa parado */ }
  }

  /* -------- botón global de son -------- */
  function paint() {
    var btn = document.getElementById('xogo-audio-btn');
    if (!btn) { return; }
    btn.textContent = muted ? '🔇' : '🔊';
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btn.setAttribute('aria-label', muted ? 'Activar o son' : 'Silenciar o son');
    btn.title = muted ? 'Son desactivado (M)' : 'Son activado (M)';
    btn.classList.toggle('is-muted', muted);
  }

  function ensureButton() {
    if (!document.body || document.getElementById('xogo-audio-btn')) { paint(); return; }
    var btn = document.createElement('button');
    btn.id = 'xogo-audio-btn';
    btn.type = 'button';
    btn.className = 'xogo-audio-btn';
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggle();
    });
    document.body.appendChild(btn);
    paint();
  }

  function toggle() {
    muted = !muted;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) { /* almacenamento bloqueado */ }
    if (master) {
      try { master.gain.value = muted ? 0 : 0.9; } catch (e) { /* sen contexto */ }
    }
    if (muted) { stopAmbience(); }
    paint();
    try {
      window.dispatchEvent(new CustomEvent('xogo:audio-changed', { detail: { muted: muted } }));
    } catch (e) { /* sen efecto */ }
    return muted;
  }

  function state() {
    return {
      supported: supported,
      muted: muted,
      running: !!ctx && ctx.state === 'running',
      ambience: !!ambNodes
    };
  }

  /* -------- ponte cos eventos do xogo -------- */
  function wire() {
    ensureButton();

    document.addEventListener('pointerdown', function () { unlock(); }, { passive: true });
    document.addEventListener('keydown', function (ev) {
      var tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') { return; }
      if (ev.key === 'm' || ev.key === 'M') { toggle(); }
    });

    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) { return; }
      if (t.closest('#xogo-audio-btn')) { return; }
      if (!t.closest('button, a, .opt, .tile')) { return; }
      var ts = Date.now();
      if (ts - lastClick < 60) { return; }
      lastClick = ts;
      play('click');
    }, true);

    window.addEventListener('xogo:world-opened', function (ev) {
      var theme = ev && ev.detail ? ev.detail.theme : '';
      play('open');
      ambience(theme);
    });
    window.addEventListener('xogo:world-closed', function () { stopAmbience(); });
    window.addEventListener('xogo:sample-collected', function () { play('pickup'); });
    window.addEventListener('xogo:portal-powered', function () { play('portal'); });
    window.addEventListener('xogo:enter-mission', function () { play('portal'); stopAmbience(); });
    window.addEventListener('xogo:answer', function (ev) {
      var ok = !!(ev && ev.detail && ev.detail.ok);
      play(ok ? 'correct' : 'wrong');
    });
    window.addEventListener('xogo:audio-changed', function () { paint(); });

    paint();
  }

  window.XOGO_AUDIO = {
    play: play,
    toggle: toggle,
    isMuted: function () { return muted; },
    unlock: unlock,
    ambience: ambience,
    stopAmbience: stopAmbience,
    state: state
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
