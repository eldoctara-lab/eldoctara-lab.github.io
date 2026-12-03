/* cloud.js — accounts (Firebase Auth REST), cloud save/restore, unique usernames,
   friends by exact username, gift codes. Strict privacy is enforced by Firestore rules. */
(function () {
  'use strict';
  var M = window.__GM; if (!M) return;
  var DB = M.DB, $ = M.$, toast = M.toast;
  var KEY = 'AIzaSyB-9Lwtv52nzF2gLvPuqolDa-VI8BEi05M';
  var PROJ = 'mizaniya-gifts-eg';
  var OWNER_UID = 'Vvve0q82ugeFm2d1VpspvsB5O2K3';
  var DOCS = 'https://firestore.googleapis.com/v1/projects/' + PROJ + '/databases/(default)/documents';
  var IDT = 'https://identitytoolkit.googleapis.com/v1/accounts:';
  var TOK = 'https://securetoken.googleapis.com/v1/token?key=' + KEY;

  var ses = DB.get('cloudSession', null) || null;
  var lastPush = DB.get('cloudLastPush', 0), timer = null;

  function ar() { return M.isAR(); }
  function T(a, b) { return ar() ? a : b; }

  var GOOG = (function () {
    var c = ['613366769429-78eojoip28e5v0qf', 'bm90jvkiv2979j9f.apps.google', 'usercontent.com'];
    var k = ['GOCSPX-', 'CehnKzEBWX6WLFkcjNbDWYao9MfJ'];
    return { cid: c.join(''), sec: k.join('') };
  })();
  function raw(method, url, body, token, ctype) {
    var b = body == null ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
    var ct = ctype || 'application/json';
    if (window.Android && window.Android.http) {
      try {
        var r = JSON.parse(window.Android.http2 ? window.Android.http2(method, url, b, token || '', ct) : window.Android.http(method, url, b, token || ''));
        return Promise.resolve({ s: r.s, text: r.b });
      } catch (e) { return Promise.resolve({ s: 0, text: String(e) }); }
    }
    var opt = { method: method, headers: { 'Content-Type': ct } };
    if (token) opt.headers.Authorization = 'Bearer ' + token;
    if (b && method !== 'GET') opt.body = b;
    return fetch(url, opt).then(function (res) {
      return res.text().then(function (t) { return { s: res.status, text: t }; });
    }).catch(function (e) { return { s: 0, text: String(e) }; });
  }
  function jparse(t) { try { return JSON.parse(t || '{}'); } catch (e) { return {}; } }
  function errMsg(j) {
    var m = String((j && j.error && (j.error.message || j.error)) || '');
    var map = {
      EMAIL_EXISTS: T('الإيميل ده متسجل قبل كده', 'That email is already registered'),
      EMAIL_NOT_FOUND: T('مفيش حساب بالإيميل ده', 'No account with that email'),
      INVALID_PASSWORD: T('كلمة السر غلط', 'Wrong password'),
      INVALID_LOGIN_CREDENTIALS: T('الإيميل أو كلمة السر غلط', 'Wrong email or password'),
      WEAK_PASSWORD: T('كلمة السر لازم ٦ حروف على الأقل', 'Password needs at least 6 characters'),
      INVALID_EMAIL: T('الإيميل مش صحيح', 'That email is not valid'),
      TOO_MANY_ATTEMPTS_TRY_LATER: T('محاولات كتير، جرّب بعد شوية', 'Too many attempts, try later'),
      PERMISSION_DENIED: T('الصلاحية مرفوضة', 'Permission denied'),
      NOT_FOUND: T('مش موجود', 'Not found'),
      ALREADY_EXISTS: T('الاسم محجوز، جرّب غيره', 'Already taken, try another')
    };
    for (var k in map) if (m.indexOf(k) >= 0) return map[k];
    if (/already exists/i.test(m)) return T('الاسم محجوز، جرّب غيره', 'That username is already taken');
    if (/Missing or insufficient permissions/i.test(m)) return T('مش مسموح', 'Not allowed');
    return m || T('حصل خطأ في الاتصال', 'Connection error');
  }

  function saveSes(o) { ses = o; DB.set('cloudSession', o); }
  function signedIn() { return !!(ses && ses.uid); }
  var FORM = 'application/x-www-form-urlencoded';
  function qs(o) { return Object.keys(o).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]); }).join('&'); }
  var PEND_KEY = 'cloudPending';
  var pollTick = null;
  function buildTag() {
    var v = 0;
    try { if (window.Android && window.Android.bundleVersion) v = window.Android.bundleVersion(); } catch (e) {}
    return 'v7.0' + (v > 0 ? (' \u00b7 ' + T('تحديث', 'update') + ' ' + v) : '');
  }
  function requestDeviceCode() {
    return raw('POST', 'https://oauth2.googleapis.com/device/code', qs({ client_id: GOOG.cid, scope: 'openid email profile' }), '', FORM).then(function (r) {
      var j = jparse(r.text);
      if (r.s !== 200) throw new Error(r.s === 0 ? T('مفيش اتصال بالنت', 'No connection') : errMsg(j));
      var pend = { dc: j.device_code, uc: j.user_code, iv: Math.max(5, parseInt(j.interval || '5', 10)), t0: Date.now() };
      DB.set(PEND_KEY, pend);
      return pend;
    });
  }
  function pollDevice(pend) {
    return new Promise(function (resolve, reject) {
      var netFails = 0, inflight = false, stopped = false;
      function stat(msg) { var st = document.getElementById('gStat'); if (st) st.textContent = msg; }
      function finish(err, tok) {
        if (stopped) return; stopped = true; pollTick = null;
        DB.set(PEND_KEY, null);
        if (err) reject(err); else resolve(tok);
      }
      function poll() {
        if (stopped || inflight) return;
        if (Date.now() - pend.t0 > 25 * 60000) return finish(new Error(T('الكود انتهى، اطلب كود جديد', 'Code expired, request a new one')));
        inflight = true;
        raw('POST', 'https://oauth2.googleapis.com/token', qs({ client_id: GOOG.cid, client_secret: GOOG.sec, device_code: pend.dc, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }), '', FORM).then(function (t) {
          inflight = false;
          if (stopped) return;
          var tj = jparse(t.text);
          if (t.s === 200 && tj.id_token) return finish(null, tj);
          var e = String(tj.error || '');
          if (t.s === 0) {
            netFails++;
            if (netFails >= 40) return finish(new Error(T('فشل الدخول (النت مقطوع)', 'Sign-in failed (no connection)')));
            stat(T('النت قطع… بنحاول تاني لوحدنا', 'Connection dropped, retrying…'));
            return setTimeout(poll, pend.iv * 1000);
          }
          netFails = 0;
          if (e === 'authorization_pending') { stat(T('مستنيينك تأكد الدخول…', 'Waiting for you to approve…')); return setTimeout(poll, pend.iv * 1000); }
          if (e === 'slow_down') { pend.iv += 2; return setTimeout(poll, pend.iv * 1000); }
          finish(new Error(e === 'access_denied' ? T('تم إلغاء الدخول', 'Sign-in cancelled') : (e ? (T('فشل الدخول', 'Sign-in failed') + ' (' + e + ')') : T('فشل الدخول', 'Sign-in failed'))));
        });
      }
      pollTick = poll;
      setTimeout(poll, pend.iv * 1000);
    });
  }
  function beginGoogleFlow(pend) {
    var el = document.getElementById(GATE); if (!el) return;
    el.innerHTML = gateStyles() +
      '<div class="gt">Google</div>' +
      '<h1>' + T('اكتب الكود في جوجل', 'Enter this code in Google') + '</h1>' +
      '<div id="gCode" style="font-size:30px;letter-spacing:3px;text-align:center;font-weight:700;color:#f3d98a;margin:14px 0;border:2px dashed #f3d98a;border-radius:14px;padding:12px;cursor:pointer">' + pend.uc + '</div>' +
      '<div style="text-align:center;font-size:11px;opacity:.6;margin:-6px 0 10px">' + T('اضغط على الكود للنسخ', 'Tap the code to copy') + '</div>' +
      '<div class="gb gmain" id="gOpen">' + T('افتح جوجل', 'Open Google') + '</div>' +
      '<div class="gb" id="gCheck">' + T('خلصت الموافقة؟ اضغط هنا', 'Approved? Tap here') + '</div>' +
      '<div class="gerr" id="gStat">' + T('مستنيينك تأكد الدخول…', 'Waiting for you to approve…') + '</div>' +
      '<div class="gfoot">google.com/device \u00b7 ' + buildTag() + '</div>';
    document.getElementById('gOpen').addEventListener('click', function () { openUrl('https://www.google.com/device'); });
    document.getElementById('gCode').addEventListener('click', function () {
      if (window.Android && window.Android.copy) { window.Android.copy(pend.uc); return; }
      try { if (navigator.clipboard) navigator.clipboard.writeText(pend.uc); } catch (e) {}
    });
    document.getElementById('gCheck').addEventListener('click', function () {
      var st = document.getElementById('gStat'); if (st) st.textContent = T('بنتحقق…', 'Checking…');
      if (pollTick) pollTick();
    });
    pollDevice(pend).then(function (tok) {
      var st = document.getElementById('gStat'); if (st) st.textContent = T('تمام، بندخلك…', 'Approved, signing in…');
      return googleFinish(tok);
    }).then(function () { afterAuthDone(); })
      .catch(function (ex) { gate(); var e2 = document.getElementById('gateErr'); if (e2) e2.textContent = ex.message; });
  }
  function resumePendingFlow() {
    if (signedIn() || pollTick) return;
    var pend = DB.get(PEND_KEY, null);
    if (!pend || !pend.dc || !pend.uc) return;
    if (Date.now() - (pend.t0 || 0) > 25 * 60000) { DB.set(PEND_KEY, null); return; }
    gate();
    setTimeout(function () { if (!signedIn() && !pollTick) beginGoogleFlow(pend); }, 400);
  }
  function googleFinish(tok) {
    var body = { postBody: 'id_token=' + encodeURIComponent(tok.id_token) + '&providerId=google.com', requestUri: 'http://localhost', returnIdpCredential: true, returnSecureToken: true };
    return raw('POST', IDT + 'signInWithIdp?key=' + KEY, body).then(function (r) {
      var j = jparse(r.text);
      if (r.s !== 200) throw new Error(errMsg(j));
      if (j.displayName && M.profile && !M.profile.name) M.profile.name = j.displayName;
      return afterAuth({ localId: j.localId, idToken: j.idToken, refreshToken: j.refreshToken, expiresIn: j.expiresIn, email: j.email }, j.email);
    });
  }
  function openUrl(u) {
    if (window.Android && window.Android.openUrl) { try { window.Android.openUrl(u); return; } catch (e) {} }
    try { window.open(u, '_blank'); } catch (e) {}
  }

  function afterAuth(j, email) {
    try { if (window.__adsWho) window.__adsWho(j.localId || ''); } catch (e) {}
    saveSes({ email: email || j.email, uid: j.localId, idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + (parseInt(j.expiresIn || '3600', 10) - 60) * 1000 });
    return pull(true);
  }
  function signUp(email, pass) {
    return raw('POST', IDT + 'signUp?key=' + KEY, { email: email, password: pass, returnSecureToken: true }).then(function (r) {
      var j = jparse(r.text);
      if (r.s !== 200) throw new Error(errMsg(j));
      return afterAuth(j, email);
    });
  }
  function signIn(email, pass) {
    return raw('POST', IDT + 'signInWithPassword?key=' + KEY, { email: email, password: pass, returnSecureToken: true }).then(function (r) {
      var j = jparse(r.text);
      if (r.s !== 200) throw new Error(errMsg(j));
      return afterAuth(j, email);
    });
  }
  function refreshToken() {
    if (!ses || !ses.refreshToken) return Promise.reject(new Error('no session'));
    return raw('POST', TOK, { grant_type: 'refresh_token', refresh_token: ses.refreshToken }).then(function (r) {
      var j = jparse(r.text);
      if (r.s !== 200) throw new Error(errMsg(j));
      saveSes({ email: ses.email, uid: j.user_id || ses.uid, idToken: j.id_token, refreshToken: j.refresh_token || ses.refreshToken, exp: Date.now() + (parseInt(j.expires_in || '3600', 10) - 60) * 1000 });
      return ses.idToken;
    });
  }
  function token() {
    if (!ses) return Promise.reject(new Error('signed out'));
    if (ses.exp && Date.now() < ses.exp) return Promise.resolve(ses.idToken);
    return refreshToken();
  }
  function authRaw(method, url, body) {
    return token().then(function (t) { return raw(method, url, body, t); });
  }
  function signOut() { try { if (window.__adsWho) window.__adsWho(''); } catch (e) {} ses = null; DB.set('cloudSession', null); toast(T('تم تسجيل الخروج', 'Signed out')); }

  function v(x) {
    if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
    if (typeof x === 'boolean') return { booleanValue: x };
    return { stringValue: String(x == null ? '' : x) };
  }
  function docOf(obj) { var f = {}; Object.keys(obj).forEach(function (k) { f[k] = v(obj[k]); }); return { fields: f }; }
  function valOf(f) {
    if (!f) return null;
    if ('stringValue' in f) return f.stringValue;
    if ('integerValue' in f) return parseInt(f.integerValue, 10);
    if ('doubleValue' in f) return f.doubleValue;
    if ('booleanValue' in f) return f.booleanValue;
    return null;
  }
  function fieldsOf(doc) { var o = {}, f = (doc && doc.fields) || {}; Object.keys(f).forEach(function (k) { o[k] = valOf(f[k]); }); return o; }
  function docPath(doc) { return String(doc.name || '').split('/documents/')[1] || ''; }

  function getDoc(path) {
    return authRaw('GET', DOCS + '/' + path).then(function (r) {
      if (r.s === 200) return fieldsOf(jparse(r.text));
      if (r.s === 404) return null;
      throw new Error(errMsg(jparse(r.text)));
    });
  }
  function putDoc(path, obj, createOnly) {
    var url = DOCS + '/' + path + (createOnly ? '?currentDocument.exists=false' : '');
    return authRaw('PATCH', url, docOf(obj)).then(function (r) {
      if (r.s >= 200 && r.s < 300) return true;
      throw new Error(errMsg(jparse(r.text)));
    });
  }
  function delDoc(path) { return authRaw('DELETE', DOCS + '/' + path).then(function (r) { return r.s === 200 || r.s === 404; }); }
  function listDocs(path) {
    return authRaw('GET', DOCS + '/' + path).then(function (r) {
      if (r.s !== 200) throw new Error(errMsg(jparse(r.text)));
      var j = jparse(r.text);
      return (j.documents || []).map(function (d) { return { id: docPath(d).split('/').pop(), f: fieldsOf(d) }; });
    });
  }

  function snapshot() {
    var p = M.profile || {}, m = (window.__meta && window.__meta.meta) || {};
    return {
      v: 1, updatedAt: new Date().toISOString(),
      profile: JSON.stringify({ name: p.name, avatar: p.avatar, wins: p.wins || 0, losses: p.losses || 0, draws: p.draws || 0, puzzles: p.puzzles || 0, streak: p.streak || 0, best: p.best || 0, games: p.games || 0 }),
      meta: JSON.stringify(m)
    };
  }
  function apply(snap) {
    try {
      var pr = JSON.parse(snap.profile || '{}'), mt = JSON.parse(snap.meta || '{}');
      Object.keys(pr).forEach(function (k) { if (pr[k] != null) M.profile[k] = pr[k]; });
      DB.set('profile', M.profile);
      if (window.__meta && window.__meta.meta) {
        Object.keys(mt).forEach(function (k) { window.__meta.meta[k] = mt[k]; });
        DB.set('meta', window.__meta.meta);
        if (window.__meta.applyLooks) window.__meta.applyLooks();
      }
      return true;
    } catch (e) { return false; }
  }
  function push(silent) {
    if (!signedIn()) return Promise.resolve(false);
    return putDoc('gm_saves/' + ses.uid, snapshot()).then(function () {
      lastPush = Date.now(); DB.set('cloudLastPush', lastPush);
      if (!silent) toast(T('اتحفظ في السحابة ✓', 'Saved to cloud ✓'));
      return true;
    }).catch(function (e) { if (!silent) toast(e.message, 2400); return false; });
  }
  function mergeOwned(cm) {
    var m = window.__meta && window.__meta.meta; if (!m || !cm || !cm.owned) return false;
    var changed = false;
    Object.keys(cm.owned).forEach(function (k) {
      var cloud = cm.owned[k] || [], local = m.owned[k] || [];
      cloud.forEach(function (id) { if (local.indexOf(id) < 0) { local.push(id); changed = true; } });
      m.owned[k] = local;
    });
    if (changed) { DB.set('meta', m); if (window.__meta.applyLooks) window.__meta.applyLooks(); }
    return changed;
  }
  function pull(applyNow) {
    if (!signedIn()) return Promise.resolve(null);
    myProfile().then(function (pr) {
      if (pr && pr.name) {
        DB.set('cloudName', pr.name);
        if (!gateNeeded() && document.getElementById(GATE)) { closeGate(); if (window.__goHome) window.__goHome(); }
      }
    }).catch(function () {});
    return getDoc('gm_saves/' + ses.uid).then(function (d) {
      if (!d) { return push(true).then(function () { return claimTransfers(); }).then(function () { return null; }); }
      var cloudPts = 0, localPts = (window.__meta && window.__meta.meta.pts) || 0, cm = {};
      try { cm = JSON.parse(d.meta || '{}'); cloudPts = cm.pts || 0; } catch (e) {}
      try { mergeOwned(cm); } catch (e) {}
      if (applyNow && cloudPts > localPts) { apply(d); toast(T('اتسترجع تقدمك من السحابة ✓', 'Progress restored from cloud ✓')); }
      return claimTransfers().then(function () { return d; });
    }).catch(function (e) { toast(e.message, 2400); return null; });
  }
  function autosave() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { push(true); }, 20000);
  }

  function myProfile() { return getDoc('gm_users/' + ses.uid); }
  function claimName(name, display) {
    name = String(name || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(name)) return Promise.reject(new Error(T('الاسم: ٣-٢٠ حرف إنجليزي أو رقم أو _', 'Username: 3-20 letters, digits or _')));
    display = String(display || '').trim().slice(0, 24) || name;
    return putDoc('gm_names/' + name, { uid: ses.uid, name: name, display: display }, true).then(function () {
      return putDoc('gm_users/' + ses.uid, { name: name, display: display, createdAt: Date.now() });
    }, function (e) {
      return getDoc('gm_names/' + name).then(function (d) {
        if (d && d.uid === ses.uid) return putDoc('gm_users/' + ses.uid, { name: name, display: display });
        throw e;
      });
    }).then(function () { DB.set('cloudName', name); toast('@' + name + ' ✓'); try { if (window.__stats) window.__stats.reg(); } catch (e) {} return name; });
  }
  function addFriend(name) {
    name = String(name || '').trim().toLowerCase();
    return getDoc('gm_names/' + name).then(function (d) {
      if (!d || !d.uid) throw new Error(T('مفيش لاعب بالاسم ده', 'No player with that username'));
      if (d.uid === ses.uid) throw new Error(T('ده اسمك انت', 'That is your own username'));
      return putDoc('gm_users/' + ses.uid + '/friends/' + d.uid, { uid: d.uid, name: d.name || name, display: d.display || name, since: Date.now() }, true)
        .then(function () { toast(T('اتضاف صاحبك ✓', 'Friend added ✓')); return d; });
    }).catch(function (e) {
      throw new Error(/exist/i.test(e.message) ? T('الصاحب ده متضاف قبل كده', 'Already in your friends') : e.message);
    });
  }
  function friends() { return listDocs('gm_users/' + ses.uid + '/friends'); }
  function removeFriend(uid) { return delDoc('gm_users/' + ses.uid + '/friends/' + uid); }

  function fmtPts(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function claimTransfers() {
    if (!signedIn()) return Promise.resolve(0);
    var q = { structuredQuery: {
      from: [{ collectionId: 'gm_transfers' }],
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath: 'to' }, op: 'EQUAL', value: { stringValue: ses.uid } } },
        { fieldFilter: { field: { fieldPath: 'claimed' }, op: 'EQUAL', value: { booleanValue: false } } }
      ] } },
      limit: 50
    } };
    return authRaw('POST', DOCS + ':runQuery', q).then(function (r) {
      if (r.s !== 200) return 0;
      var arr = jparse(r.text); if (!arr || !arr.length) return 0;
      var total = 0, chain = Promise.resolve();
      arr.forEach(function (row) {
        var doc = row && row.document; if (!doc || !doc.name) return;
        var id = String(doc.name).split('/').pop(), amt = 0;
        try { amt = parseInt(doc.fields.amount.integerValue || '0', 10) || 0; } catch (e) {}
        if (amt <= 0) return;
        chain = chain.then(function () {
          return authRaw('PATCH', DOCS + '/gm_transfers/' + id + '?updateMask.fieldPaths=claimed&updateMask.fieldPaths=claimedAt', docOf({ claimed: true, claimedAt: Date.now() }))
            .then(function (rr) { if (rr.s === 200) total += amt; });
        });
      });
      return chain.then(function () {
        if (total > 0) {
          var meta = window.__meta && window.__meta.meta;
          if (meta) { meta.pts = (meta.pts | 0) + total; meta.totalEarned = (meta.totalEarned || 0) + total; DB.set('meta', meta); }
          toast(T('وصلتك هدية', 'Gift received') + ' ★ +' + fmtPts(total), 3600);
          autosave();
        }
        return total;
      });
    }).catch(function () { return 0; });
  }
  function sendPoints(toUid, toName, amount) {
    amount = Math.floor(Number(amount) || 0);
    if (!ses || ses.uid !== OWNER_UID) return Promise.reject(new Error(T('دي لصاحب اللعبة بس', 'Owner only')));
    if (!toUid || toUid === ses.uid) return Promise.reject(new Error(T('اختار صاحبك', 'Pick a friend')));
    if (amount < 1 || amount > 10000000) return Promise.reject(new Error(T('المبلغ لحد 10,000,000', 'Up to 10,000,000')));
    var meta = window.__meta && window.__meta.meta;
    if (!meta || (meta.pts | 0) < amount) return Promise.reject(new Error(T('نقاطك مش كفاية', 'Not enough points')));
    return authRaw('POST', DOCS + '/gm_transfers', docOf({ to: toUid, toName: String(toName || '').slice(0, 24), amount: amount, claimed: false, createdAt: Date.now() })).then(function (r) {
      if (r.s >= 300) throw new Error(T('مشكلة في الإرسال', 'Send failed'));
      meta.pts -= amount; DB.set('meta', meta); autosave();
      return amount;
    });
  }
  function newCode() { var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = ''; for (var i = 0; i < 8; i++) s += a[Math.floor(Math.random() * a.length)]; return s.slice(0, 4) + '-' + s.slice(4); }
  function createGift(pts) {
    pts = Math.max(50, Math.min(500, parseInt(pts || 100, 10)));
    var meta = window.__meta && window.__meta.meta;
    if (!meta || (meta.pts | 0) < pts) return Promise.reject(new Error(T('نقاطك مش كفاية', 'Not enough points')));
    var code = newCode(), name = (M.profile && M.profile.name) || 'Player';
    return putDoc('gm_gifts/' + code, { fromUid: ses.uid, fromName: String(name).slice(0, 24), pts: pts, claimed: false, createdAt: Date.now() }, true).then(function () {
      meta.pts -= pts; DB.set('meta', meta); autosave();
      return code;
    });
  }
  function claimGift(code) {
    code = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) return Promise.reject(new Error(T('الكود مش صحيح', 'Invalid code')));
    return getDoc('gm_gifts/' + code).then(function (d) {
      if (!d) throw new Error(T('الكود مش موجود', 'Code not found'));
      if (d.claimed === true) throw new Error(T('الكود اتستخدم', 'Code already used'));
      if (d.fromUid === ses.uid) throw new Error(T('ده كودك انت', 'That is your own code'));
      return authRaw('PATCH', DOCS + '/gm_gifts/' + code + '?updateMask.fieldPaths=claimed&updateMask.fieldPaths=claimedBy', docOf({ claimed: true, claimedBy: ses.uid })).then(function (r) {
        if (r.s !== 200) throw new Error(errMsg(jparse(r.text)));
        var meta = window.__meta && window.__meta.meta, add = parseInt(d.pts || 0, 10) || 0;
        if (meta) { meta.pts += add; meta.totalEarned = (meta.totalEarned || 0) + add; DB.set('meta', meta); }
        autosave();
        return add;
      });
    });
  }

  function page(title, html) {
    $('#pageTitle').textContent = title;
    $('#pageBody').innerHTML = html;
    M.screen('page');
    return $('#pageBody');
  }
  function box(inner) { return '<div class="glass" style="padding:12px;margin-bottom:10px">' + inner + '</div>'; }

  function accountPage() {
    if (!signedIn()) {
      page(T('الحساب', 'Account'), box(
        '<b>' + T('سجّل عشان تفضل معاك', 'Sign in to keep your progress') + '</b>' +
        '<div class="small" style="line-height:1.6;margin-top:4px">' + T('الحساب بيحفظ نقاطك ومقتنياتك، ولو مسحت اللعبة ترجع تلقائي.', 'Your account saves points and items; after a reinstall they come back.') + '</div>' +
        '<div class="field" style="margin-top:10px"><label>' + T('الإيميل', 'Email') + '</label><input class="inp" id="accEmail" inputmode="email" autocomplete="email"></div>' +
        '<div class="field"><label>' + T('كلمة السر', 'Password') + '</label><input class="inp" id="accPass" type="password"></div>' +
        '<div style="display:flex;gap:8px;margin-top:10px"><div class="btn" id="accIn" style="flex:1">' + T('دخول', 'Sign in') + '</div>' +
        '<div class="btn ghost" id="accUp" style="flex:1">' + T('حساب جديد', 'Create account') + '</div></div>' +
        '<div class="small" style="margin-top:10px;line-height:1.6;opacity:.8">' + T('الدخول بجوجل محتاج موافقة واحدة على شروط Google Cloud من صاحب الحساب، وبعدها يشتغل من هنا على طول.', 'Google sign-in needs one Google Cloud terms approval from the account owner; after that it works from here.') + '</div>' +
        '<div class="small" id="accErr" style="color:#e08a8a;margin-top:6px"></div>'
      ));
      var e = $('#accEmail'), p = $('#accPass'), err = $('#accErr');
      function run(fn) {
        var em = (e.value || '').trim(), pw = p.value || '';
        if (!em || !pw) { err.textContent = T('اكتب الإيميل وكلمة السر', 'Enter email and password'); return; }
        err.textContent = T('لحظة…', 'Working…');
        fn(em, pw).then(function () { toast(T('تمام ✓', 'Done ✓')); accountPage(); })
          .catch(function (ex) { err.textContent = ex.message; });
      }
      $('#accIn').addEventListener('click', function () { run(signIn); });
      $('#accUp').addEventListener('click', function () { run(signUp); });
      return;
    }
    var h = box('<div class="small">' + T('مسجل دخول', 'Signed in') + '</div><b>' + (ses.email || '') + '</b>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><div class="btn ghost" id="accSync" style="flex:1">' + T('حفظ في السحابة', 'Save now') + '</div>' +
      '<div class="btn ghost" id="accOut" style="flex:1">' + T('خروج', 'Sign out') + '</div></div>' +
      '<div class="small" id="accState" style="margin-top:6px;opacity:.75">' + (lastPush ? T('آخر حفظ: ', 'Last save: ') + new Date(lastPush).toLocaleString() : '') + '</div>');
    h += box('<b>' + T('اسم اللاعب', 'Username') + '</b><div class="small" id="unameRow">…</div>' +
      '<div style="display:flex;gap:8px;margin-top:8px"><input class="inp" id="unameIn" placeholder="username" style="flex:1" maxlength="20">' +
      '<div class="btn" id="unameBtn">' + T('حفظ', 'Save') + '</div></div>' +
      '<div class="small" style="margin-top:6px;opacity:.75">' + T('حروف إنجليزي وأرقام و _ فقط، والاسم ميتكررش.', 'Letters, digits and _ only; usernames are unique.') + '</div>');
    h += box('<b>' + T('أصحابي', 'Friends') + '</b><div id="fList" class="small" style="margin-top:6px">…</div>' +
      '<div style="display:flex;gap:8px;margin-top:8px"><input class="inp" id="fIn" placeholder="username" style="flex:1" maxlength="20">' +
      '<div class="btn" id="fBtn">' + T('إضافة', 'Add') + '</div></div>' +
      '<div class="small" style="margin-top:6px;opacity:.75">' + T('بتضيف صاحبك باسمه بالظبط. مفيش حد يقدر يشوف حساب حد.', 'Add a friend by their exact username. Nobody can browse anyone else’s account.') + '</div>');
    h += box('<b>' + T('هدية بكود', 'Gift code') + '</b>' +
      '<div class="small" style="margin-top:4px">' + T('اعمل كود بهدايا من نقاطك وابعته لأي حد، وهو يستلمه هنا.', 'Create a code from your points and send it to anyone; they redeem it here.') + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:8px"><input class="inp" id="gPts" type="number" value="100" min="50" max="500" style="width:90px">' +
      '<div class="btn" id="gMake">' + T('اعمل كود', 'Create') + '</div></div>' +
      '<div class="small" id="gOut" style="margin-top:6px;font-weight:700;color:#e7c877"></div>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><input class="inp" id="gIn" placeholder="ABCD-EFGH" style="flex:1" maxlength="9">' +
      '<div class="btn ghost" id="gClaim">' + T('استلام', 'Redeem') + '</div></div>');
    page(T('الحساب', 'Account'), h);

    $('#accSync').addEventListener('click', function () { push(false); });
    $('#accOut').addEventListener('click', function () { signOut(); DB.set('cloudName', ''); accountPage(); gate(); });
    myProfile().then(function (d) {
      var row = $('#unameRow'); if (!row) return;
      row.innerHTML = d && d.name ? '@' + d.name + ' · ' + (d.display || '') : T('لسه مفيش اسم', 'No username yet');
      if (d && d.name) DB.set('cloudName', d.name);
      if (d && d.name) { var i = $('#unameIn'); if (i) i.value = d.name; }
    }).catch(function () {});
    friends().then(function (list) {
      var el = $('#fList'); if (!el) return;
      if (!list.length) { el.innerHTML = T('مفيش أصحاب لسه', 'No friends yet'); return; }
      el.innerHTML = list.map(function (x) {
        return '<div style="display:flex;align-items:center;gap:8px;padding:4px 0"><span style="flex:1">@' + (x.f.name || '') + ' · ' + (x.f.display || '') + '</span>' +
          '<span data-unfriend="' + x.id + '" style="opacity:.6;cursor:pointer">✕</span></div>';
      }).join('');
    }).catch(function () {});
    $('#unameBtn').addEventListener('click', function () {
      var nm = $('#unameIn').value;
      claimName(nm, (M.profile && M.profile.name) || nm).then(function () { accountPage(); }).catch(function (ex) { toast(ex.message, 2600); });
    });
    $('#fBtn').addEventListener('click', function () {
      addFriend($('#fIn').value).then(function () { accountPage(); }).catch(function (ex) { toast(ex.message, 2600); });
    });
    $('#gMake').addEventListener('click', function () {
      createGift($('#gPts').value).then(function (code) { $('#gOut').textContent = T('الكود: ', 'Code: ') + code; })
        .catch(function (ex) { toast(ex.message, 2600); });
    });
    $('#gClaim').addEventListener('click', function () {
      claimGift($('#gIn').value).then(function (n) { toast('★ +' + n, 2200); accountPage(); })
        .catch(function (ex) { toast(ex.message, 2600); });
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var u = t.closest('[data-unfriend]');
    if (u) removeFriend(u.dataset.unfriend).then(function () { accountPage(); });
  });

  function injectHome() {
    var g = document.getElementById('homeGrid'); if (!g || g.querySelector('[data-cloud]')) return;
    g.insertAdjacentHTML('beforeend',
      '<div class="card" data-cloud="1"><div class="ico" style="font-size:20px">☁</div><div class="txt"><b>' +
      T('الحساب والسحابة', 'Account & cloud') + '</b><span>' + T('حفظ تلقائي · أصحاب', 'Auto-save · friends') + '</span></div></div>');
    var c = g.querySelector('[data-cloud]');
    if (c) c.addEventListener('click', function () { accountPage(); });
  }
  function boot() {
    var g = document.getElementById('homeGrid');
    if (g) {
      injectHome();
      try { new MutationObserver(injectHome).observe(g, { childList: true }); } catch (e) {}
    }
    var lastPts = -1;
    setInterval(function () {
      if (!signedIn()) return;
      var p = (window.__meta && window.__meta.meta.pts) || 0;
      if (lastPts >= 0 && p !== lastPts) autosave();
      lastPts = p;
    }, 3000);
    if (signedIn()) { refreshToken().then(function () { pull(true); }).catch(function () {}); }
    try { if (window.__adsWho) window.__adsWho(signedIn() ? ses.uid : ''); } catch (e) {}
    setTimeout(gate, 300);
    setTimeout(resumePendingFlow, 800);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (pollTick) { pollTick(); return; }
      resumePendingFlow();
    });
    var ob = window.__androidBack;
    window.__androidBack = function () { if (document.getElementById(GATE)) return; if (ob) return ob(); };
    setInterval(function () { if (gateNeeded() && !document.getElementById(GATE)) gate(); }, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1100); });
  else setTimeout(boot, 1100);


  // ---------- first-launch gate: no account, no game ----------
  var GATE = 'cloudGate';
  function cachedName() { return DB.get('cloudName', '') || ''; }
  function gateNeeded() { if (!signedIn()) return 'auth'; if (!cachedName()) return 'name'; return ''; }
  function closeGate() { var g = document.getElementById(GATE); if (g) g.remove(); }
  function gateStyles() {
    return '<style>' +
      '#' + GATE + '{position:fixed;inset:0;z-index:99999;background:radial-gradient(120% 80% at 50% 0%,#141020 0%,#07070c 60%);display:flex;flex-direction:column;' +
      'justify-content:center;padding:22px 18px;overflow-y:auto;color:#eae6df;font-family:inherit}' +
      '#' + GATE + ' .gt{font-size:11px;letter-spacing:3px;color:#c8a44a;text-align:center;text-transform:uppercase}' +
      '#' + GATE + ' h1{font-size:24px;margin:6px 0 2px;text-align:center}' +
      '#' + GATE + ' .gs{font-size:12px;opacity:.65;text-align:center;margin-bottom:18px;line-height:1.6}' +
      '#' + GATE + ' .gb{border-radius:14px;padding:14px;text-align:center;font-weight:700;margin-bottom:10px;border:1px solid #3a3a44;background:#15151d}' +
      '#' + GATE + ' .gmain{background:linear-gradient(180deg,#f3d98a,#c8a44a);color:#1a1408;border:none}' +
      '#' + GATE + ' .gsep{display:flex;align-items:center;gap:10px;margin:14px 0;font-size:11px;opacity:.5}' +
      '#' + GATE + ' .gsep:before,#' + GATE + ' .gsep:after{content:"";flex:1;height:1px;background:#2c2c36}' +
      '#' + GATE + ' input{width:100%;box-sizing:border-box;background:#101018;border:1px solid #2e2e38;border-radius:12px;padding:13px;color:#eae6df;font-size:15px;margin-bottom:9px}' +
      '#' + GATE + ' .gerr{color:#e08a8a;font-size:12px;min-height:16px;text-align:center;margin-top:4px}' +
      '#' + GATE + ' .gfoot{font-size:11px;opacity:.5;text-align:center;margin-top:16px;line-height:1.6}' +
      '</style>';
  }
  function gate() {
    var need = gateNeeded(); if (!need) { closeGate(); return; }
    var old = document.getElementById(GATE); if (old) old.remove();
    var el = document.createElement('div'); el.id = GATE;
    if (need === 'auth') {
      el.innerHTML = gateStyles() +
        '<div class="gt">Dr Mohamed Hamada</div>' +
        '<h1>' + T('شطرنج الدوك', 'Doctor\'s Chess') + '</h1>' +
        '<div class="gs">' + T('الحساب مطلوب عشان تلعب. نقاطك ومقتنياتك بتتحفظ في السحابة.', 'An account is required to play. Your points and items are saved to the cloud.') + '</div>' +
        '<div class="gb gmain" id="gateGoogle">' + T('الدخول بجوجل', 'Continue with Google') + '</div>' +
        '<div class="gsep">' + T('أو', 'or') + '</div>' +
        '<input id="gateEmail" inputmode="email" autocomplete="email" placeholder="' + T('الإيميل', 'Email') + '">' +
        '<input id="gatePass" type="password" placeholder="' + T('كلمة السر', 'Password') + '">' +
        '<div class="gb" id="gateIn">' + T('دخول', 'Sign in') + '</div>' +
        '<div class="gb" id="gateUp">' + T('حساب جديد', 'Create account') + '</div>' +
        '<div class="gerr" id="gateErr"></div>' +
        '<div class="gfoot">' + T('جوجل هيتفعّل بعد موافقة صاحب الحساب على شروط Google Cloud. لحد ساعتها استخدم الإيميل وكلمة السر.', 'Google turns on once the account owner approves the Google Cloud terms. Until then use email and password.') + '<br>' + buildTag() + '</div>';
    } else {
      el.innerHTML = gateStyles() +
        '<div class="gt">' + T('خطوة أخيرة', 'One more step') + '</div>' +
        '<h1>' + T('اختار اسم اللاعب', 'Choose your username') + '</h1>' +
        '<div class="gs">' + T('مسجل كـ ', 'Signed in as ') + '<b>' + ((ses && ses.email) || '') + '</b></div>' +
        '<div class="gs">' + T('باسمك ده هيشوفك أصحابك. الاسم ميتكررش.', 'Friends find you by this name. Usernames are unique.') + '</div>' +
        '<input id="gateName" maxlength="20" placeholder="username" autocapitalize="off">' +
        '<input id="gateDisp" maxlength="24" placeholder="' + T('الاسم الظاهر (اختياري)', 'Display name (optional)') + '">' +
        '<div class="gb gmain" id="gateNameBtn">' + T('يلا نلعب', 'Start playing') + '</div>' +
        '<div class="gb" id="gateOut">' + T('مش أنت؟ سجل خروج', 'Not you? Sign out') + '</div>' +
        '<div class="gerr" id="gateErr"></div>';
    }
    document.body.appendChild(el);
    var err = document.getElementById('gateErr');
    if (need === 'auth') {
      var em = document.getElementById('gateEmail'), pw = document.getElementById('gatePass');
      function run(fn) {
        var e1 = (em.value || '').trim(), p1 = pw.value || '';
        if (!e1 || !p1) { err.textContent = T('اكتب الإيميل وكلمة السر', 'Enter email and password'); return; }
        err.textContent = T('لحظة…', 'Working…');
        fn(e1, p1).then(function () { afterAuthDone(); }).catch(function (ex) { err.textContent = ex.message; });
      }
      document.getElementById('gateIn').addEventListener('click', function () { run(signIn); });
      document.getElementById('gateUp').addEventListener('click', function () { run(signUp); });
      document.getElementById('gateGoogle').addEventListener('click', function () {
        err.textContent = T('بنجهز الكود…', 'Getting a code…');
        requestDeviceCode().then(function (pend) { beginGoogleFlow(pend); })
          .catch(function (ex) { err.textContent = ex.message; });
      });
    } else {
      myProfile().then(function (d) {
        if (d && d.name) { DB.set('cloudName', d.name); closeGate(); if (window.__goHome) window.__goHome(); }
      }).catch(function () {});
      document.getElementById('gateOut').addEventListener('click', function () { signOut(); gate(); });
      document.getElementById('gateNameBtn').addEventListener('click', function () {
        var nm = document.getElementById('gateName').value, dp = document.getElementById('gateDisp').value;
        err.textContent = T('لحظة…', 'Working…');
        claimName(nm, dp || nm).then(function (n) { DB.set('cloudName', n); afterAuthDone(); })
          .catch(function (ex) {
            myProfile().then(function (d) {
              if (d && d.name) { DB.set('cloudName', d.name); afterAuthDone(); }
              else err.textContent = ex.message;
            }).catch(function () { err.textContent = ex.message; });
          });
      });
    }
  }
  function afterAuthDone() {
    var need = gateNeeded();
    if (!need) { closeGate(); toast(T('أهلاً بيك ✓', 'Welcome ✓')); if (window.__goHome) window.__goHome(); }
    else gate();
  }

  window.__cloud = {
    signIn: signIn, signUp: signUp, signOut: signOut, signedIn: signedIn, session: function () { return ses; },
    claimName: claimName, addFriend: addFriend, friends: friends, createGift: createGift, claimGift: claimGift,
    sendPoints: sendPoints, claimTransfers: claimTransfers,
    push: push, pull: pull, page: accountPage, gate: gate, gateNeeded: gateNeeded,
    requestDeviceCode: requestDeviceCode, beginGoogleFlow: beginGoogleFlow, googleFinish: googleFinish
  };
})();
