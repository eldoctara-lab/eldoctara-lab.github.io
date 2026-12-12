/* boot.js — Playgama Bridge first, then the game.
   Order is fixed by the platform: initialize the SDK, load the saved keys,
   then load the game and report its progress. */
(function () {
  'use strict';
  var SCRIPTS = [
    'js/three.min.js', 'js/engine.js', 'js/ai.js', 'js/audio.js', 'js/net.js',
    'js/app.js', 'js/tracks.js', 'js/board3d.js', 'js/campaign.js', 'js/learn.js',
    'js/meta.js', 'js/fx.js', 'js/store2.js', 'js/gm-bridge.js'
  ];
  var KEYS = ['profile', 'settings', 'games', 'meta', 'campaign', 'events', 'tournament', 'learn'];
  var B = window.bridge;
  window.__gmStore = {};

  function progress(p) {
    try { if (B && B.setGameLoadingProgress) B.setGameLoadingProgress(Math.max(0, Math.min(100, Math.round(p)))); } catch (e) {}
  }
  function say(msg) {
    var el = document.getElementById('splashMsg');
    if (el) el.textContent = 'Dr Mohamed Hamada · ' + msg;
  }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('failed: ' + src)); };
      document.body.appendChild(s);
    });
  }
  function normalize(data) {
    var out = {};
    if (!data) return out;
    if (Array.isArray(data)) {
      for (var i = 0; i < KEYS.length; i++) {
        if (data[i] !== null && data[i] !== undefined) out[KEYS[i]] = data[i];
      }
    } else if (typeof data === 'object') {
      Object.keys(data).forEach(function (k) {
        if (data[k] !== null && data[k] !== undefined) out[k] = data[k];
      });
    }
    return out;
  }

  function loadGame() {
    var done = 0;
    var base = 12, span = 82;
    progress(base);
    return SCRIPTS.reduce(function (chain, src) {
      return chain.then(function () {
        return loadScript(src).then(function () {
          done++;
          progress(base + span * done / SCRIPTS.length);
        });
      });
    }, Promise.resolve());
  }

  function start() {
    var ready = (B && B.initialize) ? B.initialize() : Promise.resolve();
    ready.catch(function () { /* a mock platform is fine: the game still runs */ }).then(function () {
      progress(8);
      say('Loading…');
      var got = Promise.resolve(null);
      try {
        if (B && B.storage && B.storage.get) got = B.storage.get(KEYS);
      } catch (e) {}
      return got.then(function (data) {
        window.__gmStore = normalize(data);
        return loadGame();
      }).catch(function () {
        return loadGame();
      });
    }).then(function () {
      progress(100);
    }).catch(function (err) {
      say('Could not start: ' + (err && err.message ? err.message : 'unknown error'));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
