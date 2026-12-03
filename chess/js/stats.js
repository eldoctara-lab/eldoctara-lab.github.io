/* stats.js — anonymous daily counters plus the owner-only stats screen.
   Only aggregate numbers are stored: no names, no uids, no per-player data. */
(function () {
  'use strict';
  var M = window.__GM; if (!M) return;
  var PROJ = 'mizaniya-gifts-eg';
  var BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJ + '/databases/(default)/documents';
  var OWNER = 'Vvve0q82ugeFm2d1VpspvsB5O2K3';
  function T(a, b) { return M.isAR() ? a : b; }
  function ses() { try { return window.__cloud && window.__cloud.session(); } catch (e) { return null; } }
  function uid() { var s = ses(); return s && s.uid; }
  function isOwner() { return uid() === OWNER; }
  function day() { return new Date().toISOString().slice(0, 10); }

  function commit(path, field, n) {
    var s = ses(); if (!s) return Promise.resolve(false);
    var body = { writes: [{ transform: {
      document: 'projects/' + PROJ + '/databases/(default)/documents/' + path,
      fieldTransforms: [{ fieldPath: field, increment: { integerValue: String(n || 1) } }]
    } }] };
    return fetch(BASE + ':commit', {
      method: 'POST', headers: { Authorization: 'Bearer ' + s.idToken, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) { return r.ok; }).catch(function () { return false; });
  }
  function bumpToday(field) { return commit('gm_stats/' + day(), field, 1); }
  function bumpTotal(field) { return commit('gm_stats/totals', field, 1); }
  function reg() { return bumpTotal('reg'); }
  function game() { return bumpTotal('games').then(function () { return bumpToday('games'); }); }

  var DB = M.DB;
  function activeOnce() {
    var s = ses(); if (!s) return;
    if (DB.get('statDay') === day()) return;
    DB.set('statDay', day());
    bumpToday('active');
  }

  function readDoc(path) {
    var s = ses(); if (!s) return Promise.resolve(null);
    return fetch(BASE + '/' + path, { headers: { Authorization: 'Bearer ' + s.idToken } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.fields) return null;
        var o = {}; Object.keys(j.fields).forEach(function (k) {
          var v = j.fields[k]; o[k] = v.integerValue != null ? Number(v.integerValue) : (v.stringValue || v.timestampValue || null);
        }); return o;
      }).catch(function () { return null; });
  }
  function lastDays(n) {
    var out = [];
    for (var i = 0; i < n; i++) { var d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10); out.push(d); }
    return out;
  }
  function page() {
    if (!isOwner()) return;
    var days = lastDays(7);
    Promise.all([readDoc('gm_stats/totals')].concat(days.map(function (d) { return readDoc('gm_stats/' + d); }))).then(function (res) {
      var tot = res[0] || { reg: 0, games: 0 }, daily = res.slice(1);
      var activeToday = (daily[0] && daily[0].active) || 0;
      var active7 = daily.reduce(function (a, x) { return a + ((x && x.active) || 0); }, 0);
      var games7 = daily.reduce(function (a, x) { return a + ((x && x.games) || 0); }, 0);
      function row(label, val, hint) {
        return '<div class="glass" style="padding:10px;margin-bottom:7px;display:flex;align-items:center;gap:10px"><div style="flex:1"><b>' + label + '</b>' +
          (hint ? '<div class="small">' + hint + '</div>' : '') + '</div><b style="font-size:19px;color:#e7c877">' + val + '</b></div>';
      }
      var h = row(T('مسجلين', 'Registered'), tot.reg | 0, T('حسابات اتعملت', 'accounts created')) +
        row(T('نشطين النهاردة', 'Active today'), activeToday, T('فتحوا اللعبة', 'opened the game')) +
        row(T('نشطين آخر ٧ أيام', 'Active last 7 days'), active7, T('مجموع الأيام', 'summed over the days')) +
        row(T('مباريات (إجمالي)', 'Games (all time)'), tot.games | 0, '') +
        row(T('مباريات آخر ٧ أيام', 'Games last 7 days'), games7, '') +
        row(T('الأرباح', 'Earnings'), '0', T('مفيش إعلانات لسه', 'no ads yet')) +
        '<div class="small" style="margin-top:8px;line-height:1.7">' + T('أرقام مجمعة بس — مفيش أي بيانات لاعب هنا. التحميلات من لينك التحميل مش بتتعد.', 'Aggregate numbers only — no player data here. Downloads from the download link cannot be counted.') + '</div>';
      M.screen('page');
      M.$('#pageTitle').textContent = T('إحصائيات اللعبة', 'Game stats');
      M.$('#pageBody').innerHTML = h;
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    if (t.closest('[data-stats-owner]')) { e.preventDefault(); e.stopPropagation(); page(); }
  }, true);

  function mount() {
    if (!isOwner() || !ses()) return;
    var grid = document.getElementById('homeGrid'), home = document.getElementById('home');
    if (!grid && !home) return;
    if (document.getElementById('statsCard')) return;
    var el = document.createElement('div');
    el.id = 'statsCard';
    el.className = 'glass';
    el.style.cssText = 'padding:11px;margin:10px 0;display:flex;align-items:center;gap:10px';
    el.innerHTML = '<div style="flex:1"><b>' + T('إحصائيات اللعبة', 'Game stats') + '</b><div class="small">' + T('لصاحب اللعبة فقط', 'Owner only') + '</div></div>' +
      '<div class="btn ghost" data-stats-owner="1" style="padding:6px 10px;font-size:12px">' + T('افتح', 'Open') + '</div>';
    if (grid && grid.parentNode) grid.parentNode.insertBefore(el, grid.nextSibling); else home.appendChild(el);
  }
  setInterval(function () { if (ses()) { activeOnce(); mount(); } }, 120000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ses()) { activeOnce(); mount(); } });
  window.__stats = { reg: reg, game: game, page: page, activeOnce: activeOnce, isOwner: isOwner };
})();
