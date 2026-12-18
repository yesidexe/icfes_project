/* ==========================================================================
   audio.js — sintetizador de efectos sonoros con Web Audio API.
   Se expone como window.SPAudio.
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'saberpro.sound';
  var ctx = null;
  var enabled = true;

  try {
    var saved = window.localStorage.getItem(KEY);
    if (saved === 'false') enabled = false;
  } catch (e) { /* ignorar */ }

  function isEnabled() { return enabled; }

  function setEnabled(val) {
    enabled = !!val;
    try { window.localStorage.setItem(KEY, String(enabled)); } catch (e) { /* ignorar */ }
    return enabled;
  }

  function toggle() { return setEnabled(!enabled); }

  function play(type) {
    if (!enabled) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();

      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'correct') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.28);
      } else if (type === 'incorrect') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(185, now);
        osc.frequency.setValueAtTime(140, now + 0.08);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.22);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(760, now);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        osc.start(now);
        osc.stop(now + 0.04);
      }
    } catch (e) { /* entorno sin audio */ }
  }

  window.SPAudio = {
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    toggle: toggle,
    play: play
  };
})();
