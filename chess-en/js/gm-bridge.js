/* gm-bridge.js — ads, saves, pause and audio through the Playgama Bridge. */
(function () {
  'use strict';
  var B = window.bridge;
  if (!B) return;

  // ---- saves: batch the changed keys, write once ----
  var dirty = {}, timer = null;
  window.__gmSave = function (key, value) {
    dirty[key] = value;
    if (timer) return;
    timer = setTimeout(function () {
      timer = null;
      var keys = Object.keys(dirty);
      if (!keys.length) return;
      var vals = keys.map(function (k) { return dirty[k]; });
      dirty = {};
      try { B.storage.set(keys, vals); } catch (e) {}
    }, 600);
  };
  window.addEventListener('pagehide', function () {
    var keys = Object.keys(dirty);
    if (!keys.length) return;
    var vals = keys.map(function (k) { return dirty[k]; });
    dirty = {};
    try { B.storage.set(keys, vals); } catch (e) {}
  });

  // ---- platform language: this build ships English, and English is the fallback ----
  window.__platformLang = (function () {
    try { return (B.platform.language || 'en').toLowerCase(); } catch (e) { return 'en'; }
  })();

  // ---- first playable frame ----
  window.__gmReady = function () {
    try { B.platform.sendMessage('game_ready'); } catch (e) {}
  };

  // ---- ads: only at a finished match ----
  window.__gmMatchEnded = function () {
    try {
      if (B.advertisement && B.advertisement.isInterstitialSupported) {
        B.advertisement.showInterstitial('level_completed');
      }
    } catch (e) {}
  };

  // ---- audio and pause from the platform ----
  function audioFromPlatform(enabled) {
    try {
      var S = window.__GM && window.__GM.S;
      if (S) S.mute(!enabled);
    } catch (e) {}
  }
  function paused(paused) {
    var g = window.__game, G = window.G;
    if (!g || !G) return;
    if (paused) {
      try { g.stopClock(); } catch (e) {}
      audioFromPlatform(false);
    } else {
      var on = window.__GM && window.__GM.settings ? window.__GM.settings.sound : true;
      audioFromPlatform(on !== false);
      if (!G.over && G.st && G.base > 0) { try { g.startClock(); } catch (e) {} }
    }
  }
  try {
    B.platform.on(B.EVENT_NAME.AUDIO_STATE_CHANGED, audioFromPlatform);
    B.platform.on(B.EVENT_NAME.PAUSE_STATE_CHANGED, paused);
    B.platform.on(B.EVENT_NAME.VISIBILITY_STATE_CHANGED, function (visible) { if (!visible) paused(true); });
  } catch (e) {}
  if (B.platform.isAudioEnabled === false) audioFromPlatform(false);

  // ---- lifecycle messages ----
  var levels = {
    start: function () { try { B.platform.sendMessage('level_started'); } catch (e) {} },
    done: function () { try { B.platform.sendMessage('level_completed'); } catch (e) {} },
    failed: function () { try { B.platform.sendMessage('level_failed'); } catch (e) {} }
  };
  window.__gmLevel = levels;
})();
