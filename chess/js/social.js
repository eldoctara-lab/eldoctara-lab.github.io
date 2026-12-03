/* social.js — presence, friend invites and the owner challenge (all on Firestore REST). */
(function () {
  'use strict';
  var M = window.__GM; if (!M || !window.__cloud) return;
  var PROJ = 'mizaniya-gifts-eg', BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJ + '/databases/(default)/documents';
  var OWNER = 'Vvve0q82ugeFm2d1VpspvsB5O2K3';      // Dr Mohamed's account
  var NEED = 1500;                                   // points needed to challenge the owner
  function T(a, b) { return M.isAR() ? a : b; }
  function ses() { try { return window.__cloud.session(); } catch (e) { return null; } }
  function tok() { var s = ses(); return s && s.idToken; }
  function online(at) { return at && (Date.now() - Number(at) < 180000); }

  function req(method, url, body) {
    var t = tok(); if (!t) return Promise.reject(new Error('no session'));
    var o = { method: method, headers: { Authorization: 'Bearer ' + t } };
    if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    return fetch(url, o).then(function (r) { return r.text().then(function (x) { return { s: r.status, t: x }; }); });
  }
  function fv(v) {
    if (typeof v === 'number') return { integerValue: String(v) };
    if (typeof v === 'boolean') return { booleanValue: v };
    return { stringValue: String(v) };
  }
  function putDoc(path, obj) {
    var f = {}, m = [];
    Object.keys(obj).forEach(function (k) { f[k] = fv(obj[k]); m.push('updateMask.fieldPaths=' + k); });
    return req('PATCH', BASE + '/' + path + '?' + m.join('&'), { fields: f })
      .then(function (r) { if (r.s >= 300) throw new Error('write ' + r.s); return true; });
  }
  function delDoc(path) { return req('DELETE', BASE + '/' + path).then(function () { return true; }); }
  function fields(d) {
    var o = {}, f = (d.fields || {});
    Object.keys(f).forEach(function (k) { var v = f[k]; o[k] = v.stringValue != null ? v.stringValue : (v.integerValue != null ? Number(v.integerValue) : (v.booleanValue != null ? v.booleanValue : null)); });
    return o;
  }
  function getDoc(path) {
    return req('GET', BASE + '/' + path).then(function (r) { if (r.s === 404) return null; if (r.s >= 300) throw new Error('read ' + r.s); return fields(JSON.parse(r.t)); });
  }
  function listDocs(path) {
    return req('GET', BASE + '/' + path + '?pageSize=100').then(function (r) {
      if (r.s === 404) return [];
      if (r.s >= 300) throw new Error('list ' + r.s);
      var j = JSON.parse(r.t);
      return (j.documents || []).map(function (d) { var o = fields(d); o.id = (d.name || '').split('/').pop(); return o; });
    });
  }

  var beat = null;
  function presence() {
    var s = ses(); if (!s || document.hidden) return Promise.resolve(false);
    return putDoc('gm_presence/' + s.uid, { display: (M.profile && M.profile.name) || 'Player', at: Date.now() }).catch(function () { return false; });
  }
  function startBeat() { if (beat) return; presence(); beat = setInterval(function () { presence(); tick(); }, 300000); }

  function friendPresence(list) {
    return Promise.all(list.map(function (f) {
      return getDoc('gm_presence/' + f.id).then(function (p) { return { id: f.id, name: f.name, display: f.display, on: online(p && p.at) }; }).catch(function () { return { id: f.id, name: f.name, display: f.display, on: false }; });
    }));
  }
  function sendInvite(toUid, kind) {
    var s = ses(); if (!s) return Promise.reject(new Error('no session'));
    var code = '';
    try { window.__online.host(); var st = window.__online.state(); code = (st && st.code) || ''; } catch (e) {}
    return putDoc('gm_users/' + toUid + '/invites/' + s.uid, {
      fromName: (M.profile && M.profile.name) || 'Player', code: code || '', kind: kind || 'friend', createdAt: Date.now()
    }).then(function () { return code; });
  }
  function myInvites() { var s = ses(); return s ? listDocs('gm_users/' + s.uid + '/invites').catch(function () { return []; }) : Promise.resolve([]); }
  function acceptInvite(inv) {
    var s = ses(); if (!s) return;
    if (inv.code) {
      try {
        M.screen('game');
        window.__online.join(inv.code);
        setTimeout(function () { try { window.__online.startClientGame(); } catch (e) {} }, 1400);
      } catch (e) {}
    } else M.toast(T('الدعوة من غير كود — اطلب منه يبعت تاني', 'No room code in that invite'), 2400);
    delDoc('gm_users/' + s.uid + '/invites/' + inv.id).catch(function () {});
  }

  function downloadsInto(el) {
    var cached = 0, at = 0;
    try { cached = M.DB.get('ghDl', 0); at = M.DB.get('ghDlAt', 0); } catch (e) {}
    if (cached && Date.now() - at < 21600000) { el.textContent = T('تحميلات اللعبة: ', 'Game downloads: ') + cached; return; }
    fetch('https://api.github.com/repos/eldoctara-lab/sharng-el-dok/releases').then(function (r) { return r.json(); }).then(function (rels) {
      var n = 0;
      (rels || []).forEach(function (rel) { (rel.assets || []).forEach(function (a) { n += a.download_count || 0; }); });
      try { M.DB.set('ghDl', n); M.DB.set('ghDlAt', Date.now()); } catch (e) {}
      el.textContent = T('تحميلات اللعبة: ', 'Game downloads: ') + n;
    }).catch(function () { el.textContent = T('تحميلات اللعبة: مش متاح دلوقتي', 'Downloads: unavailable'); });
  }
  function relWhen(at) {
    if (!at) return T('لسه', 'never');
    var d = Date.now() - Number(at);
    if (d < 180000) return T('متصل دلوقتي', 'online now');
    if (d < 3600000) return T('من ', '') + Math.max(1, Math.round(d / 60000)) + T(' دقيقة', 'm ago');
    if (d < 86400000) return T('من ', '') + Math.round(d / 3600000) + T(' ساعة', 'h ago');
    return T('من ', '') + Math.round(d / 86400000) + T(' يوم', 'd ago');
  }
  function fillAdmin() {
    var el = document.getElementById('socUsers');
    if (!el || !ses() || ses().uid !== OWNER) return;
    Promise.all([listDocs('gm_users'), listDocs('gm_presence').catch(function () { return []; })]).then(function (r) {
      var users = r[0] || [], pres = {};
      (r[1] || []).forEach(function (p) { if (p && p.id) pres[p.id] = p.at; });
      if (!users.length) { el.textContent = T('مفيش لاعبين لسه', 'No players yet'); return; }
      var rows = users.map(function (u) {
        var at = pres[u.id], on = online(at);
        return '<div style="display:flex;align-items:center;gap:7px;padding:3px 0">' +
          '<span style="width:7px;height:7px;border-radius:50%;background:' + (on ? '#5ad07a' : '#555') + '"></span>' +
          '<span style="flex:1">@' + (u.name || '?') + (u.display ? ' \u00b7 ' + u.display : '') + '</span>' +
          '<span style="opacity:.6">' + relWhen(at) + '</span></div>';
      });
      el.innerHTML = '<b>' + T('اللاعبين المسجلين', 'Registered players') + ' (' + users.length + ')</b><div style="margin-top:4px">' + rows.join('') + '</div>';
    }).catch(function () { el.textContent = T('قايمة اللاعبين مش متاحة دلوقتي', 'Player list unavailable'); });
  }
  function fillOwnerPanel() {
    var sel = document.getElementById('socPtsFriend');
    if (!sel) return;
    window.__cloud.friends().then(function (l) {
      sel.innerHTML = (l || []).map(function (x) {
        var f = x.f || {};
        return '<option value="' + x.id + '">@' + (f.name || x.id) + (f.display ? ' \u00b7 ' + f.display : '') + '</option>';
      }).join('') || '<option value="">\u2014</option>';
    }).catch(function () {});
    var dl = document.getElementById('socDl');
    if (dl) downloadsInto(dl);
    fillAdmin();
  }
  function card() {
    if (!ses()) return;
    var el = document.getElementById('socCard'); if (!el) return;
    myInvites().then(function (list) {
      var pts = (window.__meta && window.__meta.meta && window.__meta.meta.pts) | 0;
      var h = '';
      if (list.length) {
        h += list.map(function (i) {
          return '<div class="glass" style="padding:9px;margin-bottom:7px;display:flex;align-items:center;gap:8px">' +
            '<div style="flex:1"><b>' + (i.fromName || 'Player') + '</b><div class="small">' + (i.kind === 'owner' ? T('تحدي مباشر', 'Direct challenge') : T('دعوة لعبة', 'Game invite')) + '</div></div>' +
            '<div class="btn" data-soc-accept="' + i.id + '">' + T('اقبل', 'Accept') + '</div>' +
            '<div class="btn ghost" data-soc-decline="' + i.id + '">✕</div></div>';
        }).join('');
      }
      h += '<div class="glass" style="padding:10px;display:flex;align-items:center;gap:8px">' +
        '<div style="flex:1"><b>' + T('العب مع د. محمد', 'Play with Dr Mohamed') + '</b><div class="small">' +
        (pts >= NEED ? T('ابعتله تحدي', 'Send him a challenge') : T('محتاج ' + NEED + ' نقطة (عندك ' + pts + ')', NEED + ' points needed (you have ' + pts + ')')) +
        '</div></div><div class="btn' + (pts >= NEED ? '' : ' ghost') + '" id="socOwner">' + T('تحدي', 'Challenge') + '</div></div>';
      if (ses() && ses().uid === OWNER) {
        h += '<div class="glass" style="padding:10px;margin-top:7px">' +
          '<b>' + T('لوحة المالك', 'Owner panel') + '</b>' +
          '<div class="small" id="socDl" style="margin-top:4px">' + T('تحميلات اللعبة: …', 'Game downloads: …') + '</div>' +
          '<div class="small" id="socUsers" style="margin-top:8px">…</div>' +
          '<div class="small" style="margin-top:8px">' + T('ابعت نقاط لصاحب:', 'Send points to a friend:') + '</div>' +
          '<div style="display:flex;gap:6px;margin-top:6px;align-items:center"><select class="inp" id="socPtsFriend" style="flex:1"></select>' +
          '<input class="inp" id="socPtsAmt" type="number" min="1" max="10000000" placeholder="1000" style="width:96px">' +
          '<div class="btn" id="socPtsGo">' + T('ابعت', 'Send') + '</div></div></div>';
        setTimeout(fillOwnerPanel, 0);
      }
      el.innerHTML = h;
    });
  }
  function decorateFriends() {
    var list = document.getElementById('fList'); if (!list || !ses()) return;
    window.__cloud.friends().then(friendPresence).then(function (arr) {
      var rows = list.querySelectorAll('[data-unfriend]');
      arr.forEach(function (f) {
        for (var i = 0; i < rows.length; i++) {
          if (rows[i].dataset.unfriend === f.id) {
            var row = rows[i].parentNode;
            if (row.querySelector('[data-soc-dot]')) continue;
            var dot = document.createElement('span');
            dot.dataset.socDot = '1';
            dot.style.cssText = 'width:8px;height:8px;border-radius:50%;display:inline-block;background:' + (f.on ? '#5ad07a' : '#555');
            row.insertBefore(dot, row.firstChild);
            var b = document.createElement('span');
            b.className = 'btn ghost'; b.style.cssText = 'padding:4px 8px;font-size:11px';
            b.textContent = f.on ? T('دعوة', 'Invite') : T('أوفلاين', 'Offline');
            if (f.on) b.dataset.socInvite = f.id;
            row.appendChild(b);
          }
        }
      });
    }).catch(function () {});
  }
  function tick() { card(); decorateFriends(); }

  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var a = t.closest('[data-soc-accept]');
    if (a) {
      var id = a.dataset.socAccept;
      myInvites().then(function (l) { var inv = l.filter(function (x) { return x.id === id; })[0]; if (inv) acceptInvite(inv); });
      return;
    }
    var d = t.closest('[data-soc-decline]');
    if (d) { var s0 = ses(); if (s0) delDoc('gm_users/' + s0.uid + '/invites/' + d.dataset.socDecline).catch(function () {}); setTimeout(tick, 400); return; }
    var inv = t.closest('[data-soc-invite]');
    if (inv) { sendInvite(inv.dataset.socInvite, 'friend').then(function (c) { M.toast(T('اتبعتت الدعوة ✓', 'Invite sent ✓') + (c ? ' · ' + c : ''), 2600); }).catch(function (er) { M.toast(er.message, 2200); }); return; }
    if (t.closest('#socPtsGo')) {
      var sel = document.getElementById('socPtsFriend'), amtEl = document.getElementById('socPtsAmt');
      var fid = sel && sel.value, amt = amtEl && amtEl.value;
      var nm = sel && sel.options && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].textContent : '';
      if (!fid) { M.toast(T('مفيش أصحاب لسه — ضيف صاحبك من الحساب', 'No friends yet — add one in Account'), 2400); return; }
      window.__cloud.sendPoints(fid, nm, amt).then(function (n) {
        M.toast(T('اتبعتت', 'Sent') + ' ★ ' + n + ' ✓', 2600);
        if (amtEl) amtEl.value = '';
      }).catch(function (er) { M.toast(er.message, 2400); });
      return;
    }
    if (t.closest('#socOwner')) {
      var pts = (window.__meta && window.__meta.meta && window.__meta.meta.pts) | 0;
      if (pts < NEED) { M.toast(T('محتاج ' + NEED + ' نقطة', NEED + ' points needed'), 2200); return; }
      sendInvite(OWNER, 'owner').then(function (c) { M.toast(T('وصل التحدي لـ د. محمد ✓', 'Challenge sent to Dr Mohamed ✓') + (c ? ' · ' + c : ''), 2800); }).catch(function (er) { M.toast(er.message, 2200); });
    }
  }, true);

  function mount() {
    var grid = document.getElementById('homeGrid');
    var home = document.getElementById('home');
    if (!grid && !home) return;
    if (!document.getElementById('socCard')) {
      var el = document.createElement('div');
      el.id = 'socCard';
      el.style.cssText = 'margin:10px 0';
      if (grid && grid.parentNode) grid.parentNode.insertBefore(el, grid.nextSibling);
      else home.appendChild(el);
    }
    tick();
  }
  var mo = new MutationObserver(function () { if (ses() && !document.getElementById('socCard')) mount(); });
  try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  setInterval(function () { if (ses()) { startBeat(); mount(); tick(); } }, 120000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { presence(); tick(); } });
  window.__social = { presence: presence, sendInvite: sendInvite, myInvites: myInvites, NEED: NEED, OWNER: OWNER };
})();
