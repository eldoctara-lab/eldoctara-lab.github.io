/* update.js — forced-update gate. Compares the native versionCode with the
 * minimum in update.json on our Pages host; below it, a blocking screen asks
 * for the update. Online-only check: never blocks offline play. */
(function () {
  'use strict';
  var CONF = 'https://eldoctara-lab.github.io/sharng-el-dok/update.json';
  var FALLBACK_URL = 'https://github.com/eldoctara-lab/sharng-el-dok/releases/latest/download/SharngElDok-latest.apk';

  function ar() { return window.__GM && window.__GM.isAR && window.__GM.isAR(); }
  function nativeCode() {
    try { if (window.Android && window.Android.versionCode) { var v = window.Android.versionCode(); if (v > 0) return v; } } catch (e) {}
    return 21; // v7.0 (versionCode 21) is the only bundle-capable build without the bridge
  }
  function get(u) {
    if (window.Android && window.Android.http) {
      try { var r = JSON.parse(window.Android.http('GET', u, '', '')); return Promise.resolve({ s: r.s, text: r.b }); }
      catch (e) { return Promise.resolve({ s: 0, text: '' }); }
    }
    return fetch(u, { cache: 'no-store' }).then(function (res) {
      return res.text().then(function (t) { return { s: res.status, text: t }; });
    }).catch(function () { return { s: 0, text: '' }; });
  }
  function block(url) {
    if (document.getElementById('forceUpd')) return;
    var d = document.createElement('div');
    d.id = 'forceUpd';
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:radial-gradient(120% 80% at 50% 0%,#141020 0%,#07070c 60%);color:#eae6df;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:26px;text-align:center;font-family:inherit';
    d.innerHTML =
      '<div style="font-size:11px;letter-spacing:3px;color:#c8a44a">DR MOHAMED HAMADA</div>' +
      '<h1 style="font-size:26px;margin:10px 0 4px">' + (ar() ? 'تحديث مطلوب' : 'Update required') + '</h1>' +
      '<div style="font-size:13px;opacity:.78;line-height:1.9;max-width:330px">' +
        (ar()
          ? 'في نسخة جديدة من شطرنج الدوك. حمّلها وثبّتها — أندرويد هيسألك عن التثبيت، دوس "تثبيت". حسابك وحفظك ونقاطك بيفضلوا زي ما هما.'
          : 'A new version of the game is out. Download and install it — Android will ask you to confirm the install. Your account, save and points carry over.') +
      '</div>' +
      '<div id="fuBtn" style="margin-top:24px;background:linear-gradient(180deg,#f3d98a,#c8a44a);color:#1a1408;font-weight:700;border-radius:14px;padding:15px 36px;font-size:16px">' +
        (ar() ? 'حمّل التحديث' : 'Download the update') + '</div>' +
      '<div style="margin-top:14px;font-size:11px;opacity:.5">' + (ar() ? 'لازم تدوس "تثبيت" في أندرويد بنفسك — مفيش تثبيت تلقائي.' : 'You must tap "Install" in Android yourself — no automatic install.') + '</div>';
    document.body.appendChild(d);
    document.getElementById('fuBtn').addEventListener('click', function () {
      if (window.Android && window.Android.openUrl) { try { window.Android.openUrl(url); return; } catch (e) {} }
      try { window.open(url, '_blank'); } catch (e) {}
    });
  }
  function check() {
    if (!window.Android) return; // web/PWA build: always current by nature
    get(CONF).then(function (r) {
      if (r.s !== 200) return;
      var j; try { j = JSON.parse(r.text); } catch (e) { return; }
      var min = parseInt(j.minVersionCode || '0', 10) || 0;
      var url = (typeof j.url === 'string' && j.url.indexOf('https://') === 0) ? j.url : FALLBACK_URL;
      if (min > 0 && nativeCode() < min) block(url);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(check, 800); });
  else setTimeout(check, 800);

  // ask the native layer to fetch the newest signed bundle (no-op on repeat per process)
  function poke() { try { if (window.Android && window.Android.checkBundle) window.Android.checkBundle(); } catch (e) {} }
  poke();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poke(); });
})();
