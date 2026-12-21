/* حرب الليزر — الشاشات والواجهة */
"use strict";
window.LW = window.LW || {};

LW.app = (function () {
  const S_KEY = "lw_save_v1";
  const S = {
    coins: 0, owned: { viper: 1, onyx: 1 }, upgrades: {}, equipped: "viper", best: 0, name: "",
    sens: 1, sound: true, music: true, vibe: true, fov: 70, matches: 0,
    xp: 0, soloMode: "waves", attach: {}, attachOwned: {}, secondary: "onyx", lastDaily: 0, seenIntro: 0
  };
  let screenEl = null, appEl = null, hudEl = null, gameLayer = null;
  let lastResult = null, adShownAt = 0, owner = false, pendingStart = null, installEvt = null;
  const IN_APP = /appassets\.local$/.test(location.hostname);
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function load() {
    try {
      const raw = localStorage.getItem(S_KEY);
      if (raw) Object.assign(S, JSON.parse(raw));
    } catch (e) {}
    owner = /(?:\?|&)owner=1/.test(location.search);
  }
  function save() { try { localStorage.setItem(S_KEY, JSON.stringify(S)); } catch (e) {} }

  function coins(n) { return n.toLocaleString("ar-EG"); }
  function weaponById(id) { return LW.WEAPONS.find(w => w.id === id) || LW.WEAPONS[0]; }
  function upgOf(id) { return S.upgrades[id] || (S.upgrades[id] = { dmg: 0, mag: 0, reload: 0 }); }
  function attachOf(id) {
    if (!S.attach[id]) S.attach[id] = { scope: "none", barrel: "std", mag: "std" };
    return S.attach[id];
  }
  function ownedAttach(id) {
    if (!S.attachOwned[id]) S.attachOwned[id] = ["none", "std"];
    return S.attachOwned[id];
  }
  function statsFor(id) {
    const base = LW.play.weaponStats(weaponById(id), upgOf(id));
    const a = attachOf(id);
    const sc = LW.ATTACH.scope.find(x => x.id === a.scope) || LW.ATTACH.scope[0];
    const br = LW.ATTACH.barrel.find(x => x.id === a.barrel) || LW.ATTACH.barrel[0];
    const mg = LW.ATTACH.mag.find(x => x.id === a.mag) || LW.ATTACH.mag[0];
    return Object.assign({}, base, {
      dmg: base.dmg * (br.dmg || 1),
      rate: base.rate * (br.rate || 1),
      spread: base.spread * (br.spread || 1) * (sc.spread || 1),
      zoom: base.zoom * (sc.zoom || 1),
      mag: Math.max(1, Math.round(base.mag * (mg.mag || 1))),
      reload: Math.max(0.3, base.reload * (mg.reload || 1))
    });
  }
  function secondaryId() {
    if (S.secondary && S.owned[S.secondary] && S.secondary !== S.equipped) return S.secondary;
    const other = ownedWeapons().find(w => w.id !== S.equipped);
    return other ? other.id : null;
  }
  function secondaryStats() { const id = secondaryId(); return id ? statsFor(id) : null; }
  function levelOf(xp) { return 1 + Math.floor((xp || 0) / 600); }
  function xpPct(xp) { return Math.round(((xp || 0) % 600) / 6); }
  function ownedWeapons() { return LW.WEAPONS.filter(w => S.owned[w.id]); }
  function inAppBrowser() {
    const ua = navigator.userAgent || "";
    return /WhatsApp|FBAN|FBAV|Instagram|Line\/|Telegram|Twitter/i.test(ua);
  }
  function openInChromeHint() {
    return `<div class="inapp"><b>افتح اللينك في Chrome</b><p>انت فاتح اللعبة جوه ${inAppBrowser() ? "واتساب" : "برنامج تاني"} — الكاميرا والجيرو ممكن ما يشتغلوش هنا. اضغط «انسخ اللينك» والصقه في Chrome.</p><button class="bigbtn wide" data-copylink>انسخ اللينك</button></div>`;
  }
  function wireCopy(el) {
    const b = el.querySelector("[data-copylink]");
    if (!b) return;
    b.onclick = () => {
      const url = location.href.split("?")[0];
      try { const ta = document.createElement("textarea"); ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); } catch (e) {}
      if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
      b.textContent = "اتنسخ ✓ — الصقه في Chrome";
    };
  }
  let wakeLock = null;
  async function keepAwake() {
    try { if ("wakeLock" in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {}
  }
  function releaseAwake() { try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) {} }

  function buzz(ms) { if (S.vibe && navigator.vibrate) { try { navigator.vibrate(ms || 12); } catch (e) {} } }

  function h(html) {
    const d = document.createElement("div");
    d.innerHTML = html.trim();
    return d.firstElementChild;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /* ---------------- تنقل الشاشات ---------------- */
  function show(el) {
    if (screenEl && screenEl.parentNode) screenEl.remove();
    screenEl = el;
    appEl.appendChild(el);
    appEl.classList.add("show");
    window.scrollTo(0, 0);
  }
  function hideApp() { appEl.classList.remove("show"); if (screenEl) { screenEl.remove(); screenEl = null; } }

  function topBar(title, backFn) {
    const el = h(`<div class="topbar">
      <button class="iconbtn" data-back>→</button>
      <div class="topbar-title">${esc(title)}</div>
      <div class="coinpill"><span class="coin">🪙</span><span>${coins(S.coins)}</span></div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); (backFn || home)(); };
    return el;
  }

  /* ---------------- الرئيسية ---------------- */
  function home() {
    LW.play.stop();
    hideGameLayer();
    const best = `<div class="bestline">أحسن نتيجة: <b>${coins(S.best)}</b></div>
      <div class="lvl"><span>${esc(LW.STRINGS.level)} ${levelOf(S.xp)}</span><div class="lvl-track"><i style="width:${xpPct(S.xp)}%"></i></div></div>
      ${S.dailyBonus ? `<div class="daily">مكافأة اليوم: <b>+${coins(S.dailyBonus)}</b> 🪙</div>` : ""}`;
    const el = h(`<div class="screen home">
      <div class="home-top">
        <div class="coinpill"><span class="coin">🪙</span><span>${coins(S.coins)}</span></div>
        <button class="iconbtn ghost" data-settings>⚙️</button>
      </div>
      <div class="logo-wrap">
        <div class="logo-mark">
          <svg viewBox="0 0 120 120" width="112" height="112" aria-hidden="true">
            <defs>
              <radialGradient id="lg" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
                <stop offset="45%" stop-color="#ff3d3d" stop-opacity="0.85"/>
                <stop offset="100%" stop-color="#ff3d3d" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <circle cx="60" cy="60" r="54" fill="url(#lg)" opacity="0.55"/>
            <circle cx="60" cy="60" r="40" fill="none" stroke="#39f2ff" stroke-width="3" opacity="0.85"/>
            <circle cx="60" cy="60" r="26" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.6"/>
            <path d="M60 8v22M60 90v22M8 60h22M90 60h22" stroke="#39f2ff" stroke-width="4" stroke-linecap="round"/>
            <circle cx="60" cy="60" r="7" fill="#ffffff"/>
            <path d="M60 60 L104 26" stroke="#ff3d3d" stroke-width="4" stroke-linecap="round" opacity="0.95"/>
          </svg>
        </div>
        <h1 class="logo-text">${esc(LW.STRINGS.app)}</h1>
        <div class="logo-sub">${esc(LW.STRINGS.tagline)}</div>
      </div>
      ${best}
      <div class="menu">
        <button class="bigbtn primary" data-solo>
          <span class="bb-ico">🎯</span>
          <span class="bb-txt"><b>${esc(LW.STRINGS.playSolo)}</b><i>${esc(LW.STRINGS.playSoloSub)}</i></span>
        </button>
        <button class="bigbtn" data-multi>
          <span class="bb-ico">📶</span>
          <span class="bb-txt"><b>${esc(LW.STRINGS.playMulti)}</b><i>${esc(LW.STRINGS.playMultiSub)}</i></span>
        </button>
        <div class="row2">
          <button class="bigbtn small" data-armory><span class="bb-ico">🔫</span><span class="bb-txt"><b>${esc(LW.STRINGS.armory)}</b></span></button>
          <button class="bigbtn small" data-howto><span class="bb-ico">❓</span><span class="bb-txt"><b>${esc(LW.STRINGS.howto)}</b></span></button>
        </div>
      </div>
      ${inAppBrowser() ? openInChromeHint() : ""}
      <button class="bigbtn wide hidden" data-install>📲 ثبّت اللعبة على الشاشة الرئيسية</button>
      <div class="foot">
        <div class="credit">${esc(LW.STRINGS.credit)}</div>
      </div>
    </div>`);
    wireCopy(el);
    const inst = el.querySelector("[data-install]");
    if (inst) {
      if (installEvt) inst.classList.remove("hidden");
      inst.onclick = async () => {
        if (!installEvt) return;
        installEvt.prompt();
        try { await installEvt.userChoice; } catch (e) {}
        installEvt = null; inst.classList.add("hidden");
      };
    }
    el.querySelector("[data-solo]").onclick = () => { LW.audio.tap(); soloReady(); };
    el.querySelector("[data-multi]").onclick = () => { LW.audio.tap(); multiHome(); };
    el.querySelector("[data-armory]").onclick = () => { LW.audio.tap(); armory(); };
    el.querySelector("[data-settings]").onclick = () => { LW.audio.tap(); settings(); };
    el.querySelector("[data-howto]").onclick = () => { LW.audio.tap(); howto(); };
    show(el);
  }

  /* ---------------- قبل اللعب الفردي ---------------- */
  function soloReady() {
    const list = ownedWeapons();
    const el = h(`<div class="screen">
      ${""}
      <div class="topbar">
        <button class="iconbtn" data-back>→</button>
        <div class="topbar-title">${esc(LW.STRINGS.playSolo)}</div>
        <div class="coinpill"><span class="coin">🪙</span><span>${coins(S.coins)}</span></div>
      </div>
      <div class="pad">
        <div class="seg">
          <button class="segbtn ${S.soloMode === "waves" ? "on" : ""}" data-mode="waves">${esc(LW.STRINGS.modeWaves)}</button>
          <button class="segbtn ${S.soloMode === "endless" ? "on" : ""}" data-mode="endless">${esc(LW.STRINGS.modeEndless)}</button>
        </div>
        <h2 class="h2">اختار سلاحك</h2>
        <div class="wlist" data-list>
          ${list.map(w => weaponCard(w, true)).join("")}
        </div>
        <div class="tipbox">
          <b>قبل ما تبدأ</b>
          <p>${esc(LW.TIPS[Math.floor(Math.random() * LW.TIPS.length)])}</p>
          <p class="warn">${esc(LW.STRINGS.safety)}</p>
        </div>
        <button class="bigbtn primary wide" data-start>${esc(LW.STRINGS.start)}</button>
      </div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); home(); };
    el.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => {
      S.soloMode = b.dataset.mode; save(); LW.audio.tap();
      el.querySelectorAll("[data-mode]").forEach(x => x.classList.toggle("on", x.dataset.mode === S.soloMode));
    });
    el.querySelectorAll("[data-pick]").forEach(c => c.onclick = () => {
      S.equipped = c.dataset.pick; save(); LW.audio.tap();
      el.querySelectorAll("[data-pick]").forEach(x => x.classList.toggle("sel", x.dataset.pick === S.equipped));
    });
    el.querySelector("[data-start]").onclick = () => { LW.audio.tap(); startSoloGame(); };
    show(el);
  }

  function weaponCard(w, compact) {
    const r = LW.RARITY[w.rarity];
    const st = statsFor(w.id);
    const sel = S.equipped === w.id ? "sel" : "";
    return `<div class="wcard ${sel}" data-pick="${w.id}" style="--rc:${r.color}">
      <div class="wc-top"><span class="wc-name">${esc(w.name)}</span><span class="wc-rar">${esc(r.name)}</span></div>
      <div class="wc-bars">
        <span>ضرر ${Math.round(st.dmg)}</span><span>سرعة ${st.rate}</span><span>مخزن ${st.mag}</span>
      </div>
      ${compact ? "" : `<div class="wc-desc">${esc(w.desc || "")}</div>`}
    </div>`;
  }

  /* ---------------- طبقة اللعب ---------------- */
  function gameLayerEl() { return $("#gameLayer"); }
  function showGameLayer() {
    keepAwake();
    const g = gameLayerEl();
    g.classList.add("on");
    hudEl = $("#hud");
    LW.engine.resize();
  }
  function hideGameLayer() {
    releaseAwake();
    const g = gameLayerEl();
    g.classList.remove("on");
    const v = $("#cam"); if (v) v.style.display = "none";
    LW.play.stopCamera();
  }

  async function ensureCamera() {
    const v = $("#cam");
    v.style.display = "block";
    const r = await LW.play.startCamera(v, { sim: false });
    if (!r.ok) return r;
    return r;
  }

  function camErrorScreen() {
    const el = h(`<div class="screen">
      <div class="topbar"><button class="iconbtn" data-back>→</button><div class="topbar-title">${esc(LW.STRINGS.needCam)}</div><div></div></div>
      <div class="pad center">
        <div class="bigemoji">📷</div>
        <h2 class="h2">${esc(LW.STRINGS.needCam)}</h2>
        <p class="muted">${esc(LW.STRINGS.needCamBody)}</p>
        ${inAppBrowser() ? openInChromeHint() : ""}
        <button class="bigbtn primary wide" data-retry>${esc(LW.STRINGS.retry)}</button>
        <button class="bigbtn wide" data-sim>العب من غير كاميرا</button>
      </div>
    </div>`);
    wireCopy(el);
    const inst = el.querySelector("[data-install]");
    if (inst) {
      if (installEvt) inst.classList.remove("hidden");
      inst.onclick = async () => {
        if (!installEvt) return;
        installEvt.prompt();
        try { await installEvt.userChoice; } catch (e) {}
        installEvt = null; inst.classList.add("hidden");
      };
    }
    el.querySelector("[data-back]").onclick = () => { pendingStart = null; home(); };
    el.querySelector("[data-retry]").onclick = async () => {
      LW.audio.tap();
      const r = await ensureCamera();
      if (!r.ok) { camErrorScreen(); return; }
      const f = pendingStart; pendingStart = null;
      if (f) f(false); else startSoloGame(true);
    };
    el.querySelector("[data-sim]").onclick = () => {
      LW.audio.tap();
      const f = pendingStart; pendingStart = null;
      if (f) f(true); else startSoloGame(true, true);
    };
    show(el);
  }

  async function startSoloGame(camAlready, sim) {
    hideApp();
    showGameLayer();
    if (!camAlready) {
      if (sim) { $("#simBg").style.display = "block"; $("#cam").style.display = "none"; LW.play.setSim(true); LW.play.startCamera($("#cam"), { sim: true }); }
      else {
        const r = await ensureCamera();
        if (!r.ok) { hideGameLayer(); pendingStart = (sm) => startSoloGame(true, sm); camErrorScreen(); return; }
      }
    }
    LW.play.setSim(!!sim);
    await LW.play.startSensors();
    LW.audio.resume();
    if (S.music) LW.audio.startMusic();
    buildHud();
    const weapon = statsFor(S.equipped);
    LW.play.onHud(updateHud);
    LW.play.onEvent(onGameEvent);
    LW.play.startSolo({ weapon, weapon2: secondaryStats(), upgrades: upgOf(S.equipped), endless: S.soloMode === "endless" });
    if (!LW.engine.hasGyro()) toast("مفيش جيرو — حرّك صباعك على الشاشة عشان تلف");
  }

  /* ---------------- HUD ---------------- */
  let H = {}, fireTimer = null, firing = false;

  function buildHud(pvpInfo) {
    const waveChip = pvpInfo
      ? `<div class="hud-chip wave"><span class="lbl">لاعبين</span><b>${pvpInfo.players}</b><span class="tot">/${pvpInfo.max}</span></div>`
      : `<div class="hud-chip wave"><span class="lbl">الموجة</span><b data-wave>1</b><span class="tot">/20</span></div>`;
    hudEl.innerHTML = `
      <div class="hud-top">
        ${waveChip}
        <div class="hud-chip score" data-score>0</div>
        <div class="hud-chip coins"><span class="coin">🪙</span><b data-coins>0</b></div>
        <button class="hud-pause" data-pause>❚❚</button>
      </div>
      <canvas class="radar" data-radar width="184" height="184"></canvas>
      <div class="bossbar hidden" data-bossbar><span data-bossname></span><div class="bb-track"><i data-bosshp></i></div></div>
      <div class="feed" data-feed></div>
      <div class="combo hidden" data-combo></div>
      <div class="crosshair" data-cross><i></i><i></i><i></i><i></i><b></b></div>
      <div class="hint hidden" data-hint><span data-hintarrow>◀</span></div>
      <div class="flashov" data-flashov></div>
      <div class="dmgvig" data-vig></div>
      <div class="respawn hidden" data-respawn></div>
      <div class="hud-bottom">
        <div class="hpwrap"><div class="hp-track"><i data-hp></i></div><span data-hpnum>100</span></div>
        <div class="ammo" data-swap title="بدّل السلاح"><b data-ammo>12</b><span data-wname>الأفعى</span></div>
        <div class="btns">
          <button class="rbtn flashbtn" data-flash title="فلاش">⚡<b data-flashn>3</b></button>
          <button class="rbtn" data-reload>↻</button>
          <button class="aimbtn" data-aim>تصويب</button>
          <button class="firebtn" data-fire>اضرب</button>
        </div>
      </div>
      <div class="pauseov hidden" data-pauseov>
        <div class="pausebox">
          <h3>وقفة</h3>
          <button class="bigbtn primary" data-resume>كمّل</button>
          <button class="bigbtn" data-quit>اخرج</button>
        </div>
      </div>`;
    H = {
      wave: $("[data-wave]", hudEl), score: $("[data-score]", hudEl), coins: $("[data-coins]", hudEl),
      bossbar: $("[data-bossbar]", hudEl), bossname: $("[data-bossname]", hudEl), bosshp: $("[data-bosshp]", hudEl),
      feed: $("[data-feed]", hudEl), combo: $("[data-combo]", hudEl), cross: $("[data-cross]", hudEl),
      vig: $("[data-vig]", hudEl), respawn: $("[data-respawn]", hudEl),
      hint: $("[data-hint]", hudEl), hintArrow: $("[data-hintarrow]", hudEl), radar: $("[data-radar]", hudEl),
      hp: $("[data-hp]", hudEl), hpnum: $("[data-hpnum]", hudEl), ammo: $("[data-ammo]", hudEl), wname: $("[data-wname]", hudEl),
      pauseov: $("[data-pauseov]", hudEl)
    };
    $("[data-fire]", hudEl).addEventListener("pointerdown", (e) => { e.preventDefault(); startFiring(); });
    $("[data-fire]", hudEl).addEventListener("pointerup", stopFiring);
    $("[data-fire]", hudEl).addEventListener("pointercancel", stopFiring);
    $("[data-fire]", hudEl).addEventListener("pointerleave", stopFiring);
    const aim = $("[data-aim]", hudEl);
    aim.addEventListener("pointerdown", (e) => { e.preventDefault(); LW.play.setAim(true); aim.classList.add("on"); });
    aim.addEventListener("pointerup", () => { LW.play.setAim(false); aim.classList.remove("on"); });
    aim.addEventListener("pointercancel", () => { LW.play.setAim(false); aim.classList.remove("on"); });
    $("[data-reload]", hudEl).onclick = () => LW.play.startReload();
    $("[data-flash]", hudEl).onclick = () => {
      if (LW.play.useFlash()) syncFlash();
    };
    $("[data-swap]", hudEl).onclick = () => { if (!LW.play.swapWeapon()) toast("مفيش سلاح احتياطي — اشتري سلاح تاني من الورشة"); };
    $("[data-swap]", hudEl).style.pointerEvents = "auto";
    $("[data-pause]", hudEl).onclick = togglePause;
    $("[data-resume]", hudEl).onclick = togglePause;
    $("[data-quit]", hudEl).onclick = () => { togglePause(); LW.play.stop(); hideGameLayer(); home(); };
    // لف باللمس لو مفيش جيرو
    let lastX = 0, lastY = 0, dragging = false;
    hudEl.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) return; dragging = true; lastX = e.clientX; lastY = e.clientY; });
    hudEl.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      LW.engine.dragLook(e.clientX - lastX, e.clientY - lastY, S.sens);
      lastX = e.clientX; lastY = e.clientY;
    });
    hudEl.addEventListener("pointerup", () => dragging = false);
  }

  function syncFlash() {
    if (!hudEl) return;
    const st = LW.play.state;
    const fn = hudEl.querySelector("[data-flashn]");
    if (fn && st) fn.textContent = st.flash;
    const fb = hudEl.querySelector("[data-flash]");
    if (fb && st) fb.classList.toggle("off", !st.flash || st.flashCd > 0);
  }

  function startFiring() {
    firing = true;
    LW.play.fire();
    const w = statsFor(S.equipped);
    if (w.auto) {
      stopFiring();
      firing = true;
      fireTimer = setInterval(() => { if (firing) LW.play.fire(); }, Math.max(60, 1000 / w.rate));
    }
    buzz(10);
  }
  function stopFiring() { firing = false; if (fireTimer) { clearInterval(fireTimer); fireTimer = null; } }

  function togglePause() {
    if (!LW.play.running) return;
    if (LW.play.paused) { LW.play.resume(); H.pauseov.classList.add("hidden"); }
    else { LW.play.pause(); stopFiring(); H.pauseov.classList.remove("hidden"); }
    LW.audio.tap();
  }

  function drawRadar(blips) {
    const cv = H.radar;
    if (!cv) return;
    const g = cv.getContext("2d");
    const W = cv.width, c = W / 2, R = c - 6;
    g.clearRect(0, 0, W, W);
    g.strokeStyle = "rgba(57,242,255,.22)"; g.lineWidth = 2;
    g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c, c, R * 0.55, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = "rgba(57,242,255,.55)"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(c, c - R); g.lineTo(c, c - R * 0.78); g.stroke();
    (blips || []).forEach(b => {
      const a = (b.deg || 0) * Math.PI / 180;
      const r = Math.min(1, (b.dist || 0) / 10) * R * 0.94;
      const x = c + Math.sin(a) * r, y = c - Math.cos(a) * r;
      g.beginPath(); g.arc(x, y, b.boss ? 8 : 5.5, 0, Math.PI * 2);
      g.fillStyle = b.boss ? "#ffd166" : (b.color || "#ff3d3d");
      g.fill();
    });
  }

  function updateHud(s) {
    if (!hudEl || !H.wave) return;
    H.wave.textContent = s.wave || 1;
    H.score.textContent = coins(s.score || 0);
    H.coins.textContent = coins(s.coins || 0);
    H.hp.style.width = Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100)) + "%";
    H.hp.className = s.hp / s.maxHp < 0.3 ? "low" : "";
    H.hpnum.textContent = Math.max(0, Math.round(s.hp));
    H.ammo.textContent = s.reloading ? "…" : (s.ammo + "/" + s.mag);
    H.wname.textContent = s.weapon + (s.weapon2 ? " · " + s.weapon2 + " ⇄" : "");
    H.cross.style.setProperty("--wc", s.weaponColor || "#39f2ff");
    drawRadar(s.blips);
    const fnEl = hudEl.querySelector("[data-flashn]");
    if (fnEl) fnEl.textContent = (s.flash == null ? 0 : s.flash);
    const fbEl = hudEl.querySelector("[data-flash]");
    if (fbEl) fbEl.classList.toggle("off", !s.flash || s.flashCd > 0);
    if (s.boss) {
      H.bossbar.classList.remove("hidden");
      H.bossname.textContent = s.bossName;
      H.bosshp.style.width = Math.max(0, (s.bossHp / s.bossMax) * 100) + "%";
    } else H.bossbar.classList.add("hidden");
    if (s.combo > 1) { H.combo.classList.remove("hidden"); H.combo.textContent = "x" + (1 + Math.floor((s.combo - 1) / 3) * 0.5) + "  (" + s.combo + " متتالية)"; }
    else H.combo.classList.add("hidden");
    if (s.mode !== "solo" && s.respawnIn > 0) { H.respawn.classList.remove("hidden"); H.respawn.textContent = "بترجع بعد " + s.respawnIn + "…"; }
    else H.respawn.classList.add("hidden");
    if (H.hint) {
      const h = s.hint;
      if (h && !h.onScreen) {
        H.hint.classList.remove("hidden");
        const right = h.deg > 0;
        H.hintArrow.textContent = right ? "▶" : "◀";
        H.hint.style.left = right ? "auto" : "8px";
        H.hint.style.right = right ? "8px" : "auto";
        H.hint.style.top = "46%";
        H.hint.title = Math.abs(h.deg) + "°";
      } else H.hint.classList.add("hidden");
    }
  }

  function feed(text) {
    if (!H.feed) return;
    const d = h(`<div class="feedline">${esc(text)}</div>`);
    H.feed.appendChild(d);
    setTimeout(() => { d.classList.add("out"); setTimeout(() => d.remove(), 400); }, 2400);
  }
  function toast(text) {
    if (!H.feed) return;
    feed(text);
  }
  function dmgNumber(txt, good) {
    if (!hudEl) return;
    const d = h(`<div class="dmgnum ${good ? "good" : "bad"}">${esc(txt)}</div>`);
    hudEl.appendChild(d);
    setTimeout(() => d.remove(), 700);
  }

  function onGameEvent(type, data) {
    if (type === "kill") { feed("وقّعت " + (data.name || "درون") + "  +" + data.coins + " 🪙"); dmgNumber("+ " + data.coins, true); buzz(18); }
    else if (type === "feed") feed(data.text);
    else if (type === "wave") { feed(data.boss ? "⚠️ موجة الزعيم!" : "الموجة " + data.wave + " بدأت"); if (data.boss) dmgNumber("زعيم!", false); }
    else if (type === "damaged") { dmgNumber("-" + data.dmg, false); flashDamage(); buzz(30); }
    else if (type === "heal") feed("+١٠ صحة");
    else if (type === "dead") feed("اتضربت…");
    else if (type === "bossDown") feed("وقّعت الزعيم! 🔥");
    else if (type === "flash") { syncFlash(); if (H.flashov) { H.flashov.classList.add("on"); setTimeout(() => H.flashov.classList.remove("on"), 260); } feed("فلاش! الدرونات اتلخبطت"); }
    else if (type === "flashFail") feed("الفلاش مش جاهز");
    else if (type === "end") onMatchEnd(data);
  }

  function flashDamage() {
    if (!H.vig) return;
    H.vig.classList.add("on");
    setTimeout(() => H.vig.classList.remove("on"), 260);
  }

  /* ---------------- النتيجة ---------------- */
  function onMatchEnd(r) {
    stopFiring();
    lastResult = r;
    S.matches++;
    const xpGain = Math.round((r.score || 0) / 10) + (r.kills || 0) * 5 + (r.wave || 1) * 8;
    const lvBefore = levelOf(S.xp);
    S.xp = (S.xp || 0) + xpGain;
    r.xp = xpGain;
    r.levelUp = levelOf(S.xp) > lvBefore;
    S.coins += r.coins || 0;
    const rec = (r.score || 0) > S.best;
    if (rec) S.best = r.score || 0;
    save();
    setTimeout(() => {
      hideGameLayer();
      results(r, rec);
      maybeShowAd();
    }, 800);
  }

  function results(r, rec) {
    const el = h(`<div class="screen results">
      <div class="res-card">
        <div class="res-emoji">${r.win ? "🏆" : "💥"}</div>
        <h2 class="h2">${r.win ? "خلصت اللعبة!" : esc(LW.STRINGS.dead)}</h2>
        ${rec ? `<div class="record">${esc(LW.STRINGS.newRecord)}</div>` : ""}
        <div class="stats">
          <div><b>${coins(r.score || 0)}</b><span>النقاط</span></div>
          <div><b>${r.kills || 0}</b><span>${esc(LW.STRINGS.kills)}</span></div>
          <div><b>${r.accuracy || 0}%</b><span>${esc(LW.STRINGS.accuracy)}</span></div>
          ${r.scores ? `<div><b>${r.deaths || 0}</b><span>مرات موتك</span></div>` : `<div><b>${r.wave || 1}</b><span>الموجة</span></div>`}
        </div>
        <div class="earned"><span class="coin">🪙</span> +${coins(r.coins || 0)} عملة</div>
        <div class="xpnote">+${coins(r.xp || 0)} ${esc(LW.STRINGS.xp)} ${r.levelUp ? "· " + esc(LW.STRINGS.level) + " " + levelOf(S.xp) + " 🎉" : ""}</div>
        <button class="bigbtn primary wide" data-again>${esc(LW.STRINGS.playAgain)}</button>
        <button class="bigbtn wide" data-home>${esc(LW.STRINGS.home)}</button>
      </div>
    </div>`);
    el.querySelector("[data-again]").onclick = () => { LW.audio.tap(); startSoloGame(true); };
    el.querySelector("[data-home]").onclick = () => { LW.audio.tap(); home(); };
    show(el);
    if (r.win) LW.audio.win(); else LW.audio.death();
  }

  /* ---------------- الورشة ---------------- */
  function armory() {
    let sel = S.equipped;
    const el = h(`<div class="screen">
      <div class="topbar">
        <button class="iconbtn" data-back>→</button>
        <div class="topbar-title">${esc(LW.STRINGS.armory)}</div>
        <div class="coinpill"><span class="coin">🪙</span><span>${coins(S.coins)}</span></div>
      </div>
      <div class="pad" data-body></div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); home(); };
    function render() {
      const w = weaponById(sel);
      const r = LW.RARITY[w.rarity];
      const owned = !!S.owned[w.id];
      const up = upgOf(w.id);
      const st = statsFor(w.id);
      const body = el.querySelector("[data-body]");
      body.innerHTML = `
        <div class="wlist">
          ${LW.WEAPONS.map(x => `<div class="wcard ${x.id === sel ? "sel" : ""} ${S.owned[x.id] ? "" : "locked"}" data-sel="${x.id}" style="--rc:${LW.RARITY[x.rarity].color}">
            <div class="wc-top"><span class="wc-name">${esc(x.name)}</span><span class="wc-rar">${esc(LW.RARITY[x.rarity].name)}</span></div>
            <div class="wc-bars"><span>ضرر ${Math.round(LW.play.weaponStats(x, upgOf(x.id)).dmg)}</span><span>${S.owned[x.id] ? (S.equipped === x.id ? "شغال" : "معاك") : "🔒 " + coins(x.price)}</span></div>
          </div>`).join("")}
        </div>
        <div class="detail" style="--rc:${r.color}">
          <h3>${esc(w.name)}</h3>
          <p class="muted">${esc(w.desc || "")}</p>
          <div class="dstats">
            <div><b>${Math.round(st.dmg * (w.pellets > 1 ? w.pellets : 1))}</b><span>ضرر الطلقة</span></div>
            <div><b>${st.rate}</b><span>طلقة/ث</span></div>
            <div><b>${st.mag}</b><span>مخزن</span></div>
            <div><b>${st.reload.toFixed(2)}s</b><span>تلقيم</span></div>
          </div>
          ${owned
            ? `<button class="bigbtn primary wide" data-equip ${S.equipped === w.id ? "disabled" : ""}>${S.equipped === w.id ? esc(LW.STRINGS.equipped) : esc(LW.STRINGS.equip)}</button>
               <button class="bigbtn wide" data-secondary ${S.equipped === w.id ? "disabled" : ""}>${secondaryId() === w.id ? "ده الاحتياطي ✓" : "خليه الاحتياطي"}</button>
               <div class="gunsmith">
                 <div class="gs-title">${esc(LW.STRINGS.gunsmith)}</div>
                 ${["scope", "barrel", "mag"].map(slot => `
                   <div class="gs-row">
                     <span class="gs-label">${slot === "scope" ? "المنظار" : slot === "barrel" ? "الماسورة" : "المخزن"}</span>
                     <div class="gs-chips">
                       ${LW.ATTACH[slot].map(o => {
                         const have = ownedAttach(w.id).indexOf(o.id) >= 0;
                         const on = attachOf(w.id)[slot] === o.id;
                         return `<button class="chip ${on ? "on" : ""} ${have ? "" : "buy"}" data-att="${slot}:${o.id}">${esc(o.name)}${have ? "" : " · " + coins(o.price)}</button>`;
                       }).join("")}
                     </div>
                   </div>`).join("")}
               </div>
               <div class="upgrades">
                 ${LW.UPGRADES.map(u => {
                   const lv = up[u.id] || 0;
                   const max = lv >= u.max;
                   return `<div class="urow">
                     <div class="uinfo"><b>${esc(u.name)}</b><span>${esc(u.desc)}</span></div>
                     <div class="ulv">${"●".repeat(lv)}${"○".repeat(u.max - lv)}</div>
                     <button class="ubtn" data-up="${u.id}" ${max ? "disabled" : ""}>${max ? esc(LW.STRINGS.upgradeMax) : "طوّر · " + coins(u.cost(lv))}</button>
                   </div>`;
                 }).join("")}
               </div>`
            : `<button class="bigbtn primary wide" data-buy>${esc(LW.STRINGS.buy)} · ${coins(w.price)} 🪙</button>`}
        </div>`;
      body.querySelectorAll("[data-sel]").forEach(c => c.onclick = () => { sel = c.dataset.sel; LW.audio.tap(); render(); });
      const buy = body.querySelector("[data-buy]");
      if (buy) buy.onclick = () => {
        if (S.coins < w.price) { feed(LW.STRINGS.noCoins); LW.audio.empty(); return; }
        S.coins -= w.price; S.owned[w.id] = 1; S.equipped = w.id; save(); LW.audio.buy(); buzz(25); render();
      };
      const sec = body.querySelector("[data-secondary]");
      if (sec) sec.onclick = () => { S.secondary = w.id; save(); LW.audio.tap(); feed("بقى " + w.name + " هو السلاح الاحتياطي"); render(); };
      const eq = body.querySelector("[data-equip]");
      if (eq) eq.onclick = () => { S.equipped = w.id; save(); LW.audio.tap(); render(); };
      body.querySelectorAll("[data-att]").forEach(b => b.onclick = () => {
        const parts = b.dataset.att.split(":");
        const slot = parts[0], oid = parts[1];
        const opt = LW.ATTACH[slot].find(x => x.id === oid);
        const have = ownedAttach(w.id).indexOf(oid) >= 0;
        if (!have) {
          if (S.coins < opt.price) { feed(LW.STRINGS.noCoins); LW.audio.empty(); return; }
          S.coins -= opt.price; ownedAttach(w.id).push(oid); LW.audio.buy(); buzz(20);
        } else LW.audio.tap();
        attachOf(w.id)[slot] = oid;
        save(); render();
      });
      body.querySelectorAll("[data-up]").forEach(b => b.onclick = () => {
        const u = LW.UPGRADES.find(x => x.id === b.dataset.up);
        const lv = up[u.id] || 0;
        if (lv >= u.max) return;
        const cost = u.cost(lv);
        if (S.coins < cost) { feed(LW.STRINGS.noCoins); LW.audio.empty(); return; }
        S.coins -= cost; up[u.id] = lv + 1; save(); LW.audio.buy(); buzz(20); render();
      });
    }
    render();
    show(el);
  }

  /* ---------------- الإعدادات ---------------- */
  function settings() {
    const el = h(`<div class="screen">
      <div class="topbar"><button class="iconbtn" data-back>→</button><div class="topbar-title">${esc(LW.STRINGS.settings)}</div><div></div></div>
      <div class="pad">
        <div class="setrow"><span>${esc(LW.STRINGS.sens)}</span><input type="range" min="0.4" max="2.2" step="0.1" value="${S.sens}" data-sens></div>
        <div class="setrow"><span>${esc(LW.STRINGS.sound)}</span><button class="toggle ${S.sound ? "on" : ""}" data-sound>${S.sound ? "شغال" : "مقفول"}</button></div>
        <div class="setrow"><span>${esc(LW.STRINGS.music)}</span><button class="toggle ${S.music ? "on" : ""}" data-music>${S.music ? "شغال" : "مقفول"}</button></div>
        <div class="setrow"><span>${esc(LW.STRINGS.vibe)}</span><button class="toggle ${S.vibe ? "on" : ""}" data-vibe>${S.vibe ? "شغال" : "مقفول"}</button></div>
        <div class="setrow"><span>${esc(LW.STRINGS.calibrate)}</span><button class="toggle" data-cal>ظبّط</button></div>
        <div class="setrow"><span>زاوية الرؤية</span><input type="range" min="55" max="90" step="1" value="${S.fov}" data-fov></div>
        ${IN_APP ? "" : `<a class="bigbtn wide" href="app/laser-wars.apk" download>⬇️ نزّل نسخة التطبيق (APK)</a>`}
        <button class="bigbtn wide danger" data-reset>${esc(LW.STRINGS.resetProgress)}</button>
        <div class="credit">${esc(LW.STRINGS.credit)}</div>
        <div class="ver" data-diag></div>
        <div class="ver">نسخة ١.٠</div>
      </div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); home(); };
    const diag = el.querySelector("[data-diag]");
    if (diag) {
      const camOk = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      const gy = (LW.engine.hasGyro && LW.engine.hasGyro()) ? "موجود" : "مش موجود";
      diag.textContent = `كاميرا: ${camOk ? "المتصفح بيسمح" : "مش متاحة"} · جيرو: ${gy} · ${IN_APP ? "تطبيق" : "متصفح"}`;
    }
    el.querySelector("[data-sens]").oninput = (e) => { S.sens = parseFloat(e.target.value); save(); };
    el.querySelector("[data-fov]").oninput = (e) => { S.fov = parseFloat(e.target.value); LW.engine.setFov(S.fov); save(); };
    el.querySelector("[data-sound]").onclick = (e) => { S.sound = !S.sound; save(); LW.audio.setEnabled(S.sound); e.target.className = "toggle " + (S.sound ? "on" : ""); e.target.textContent = S.sound ? "شغال" : "مقفول"; };
    el.querySelector("[data-music]").onclick = (e) => { S.music = !S.music; save(); LW.audio.setMusicEnabled(S.music); e.target.className = "toggle " + (S.music ? "on" : ""); e.target.textContent = S.music ? "شغال" : "مقفول"; };
    el.querySelector("[data-vibe]").onclick = (e) => { S.vibe = !S.vibe; save(); e.target.className = "toggle " + (S.vibe ? "on" : ""); e.target.textContent = S.vibe ? "شغال" : "مقفول"; };
    el.querySelector("[data-cal]").onclick = () => { LW.engine.setYawOffset(-LW.engine.getCompass()); LW.audio.tap(); feed("اتظبط التصويب"); };
    el.querySelector("[data-reset]").onclick = () => {
      if (!confirm(LW.STRINGS.resetSure)) return;
      localStorage.removeItem(S_KEY);
      Object.assign(S, { coins: 0, owned: { viper: 1, onyx: 1 }, upgrades: {}, equipped: "viper", secondary: "onyx", best: 0, matches: 0, xp: 0 });
      save(); home();
    };
    show(el);
  }

  function howto() {
    const el = h(`<div class="screen">
      <div class="topbar"><button class="iconbtn" data-back>→</button><div class="topbar-title">${esc(LW.STRINGS.howto)}</div><div></div></div>
      <div class="pad">
        <div class="howto">
          <h3>١ · موبايلك هو السلاح</h3>
          <p>امسك الموبايل قدامك. الكاميرا بتوريك أوضتك الحقيقية، والجيرو بيحرّك التصويب. لف بجسمك يمنين وشمال عشان تلاقي الدرونات.</p>
          <h3>٢ · اضرب</h3>
          <p>حط الدرون في وسط الشاشة واضغط «اضرب». «تصويب» بيقرّب الشاشة وبيقلل الانتشار. لو الطلق خلص، اضغط ↻ أو استنى التلقيم.</p>
          <h3>٣ · العب مع صحابك</h3>
          <p>كل الموبايلات على نفس الواي فاي أو هوت سبوت واحد، من غير إنترنت. واحد بيفتح غرفة، والباقي بيدخلوا بكود. قفوا في دايرة، كل واحد في مكانه، ولفوا في مكانكم — ممنوع تجروا في الأوضة.</p>
          <h3>٤ · الورشة</h3>
          <p>العملات اللي بتكسبها من الموجات بتشتري أسلحة أقوى وترقيات للضرر والمخزن والتلقيم.</p>
          <h3>⚠️ الأمان</h3>
          <p>${esc(LW.STRINGS.safety)}</p>
          <div class="credit">${esc(LW.STRINGS.credit)}</div>
        </div>
      </div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); home(); };
    show(el);
  }

  /* ---------------- لعب جماعي ---------------- */
  const mp = { mode: "ffa", name: "", mySlot: 0, arenaOffset: 0, players: [] };

  function qrSvg(text, size) {
    try {
      const qr = qrcode(0, "L");
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: size || 4, margin: 2, scalable: true });
    } catch (e) { return "<div class='muted'>الكود طويل أوي</div>"; }
  }

  function multiHome() {
    mp.name = S.name || "";
    const el = h(`<div class="screen">
      <div class="topbar"><button class="iconbtn" data-back>→</button><div class="topbar-title">${esc(LW.STRINGS.playMulti)}</div><div></div></div>
      <div class="pad">
        <p class="muted">${esc(LW.STRINGS.pairBody)}</p>
        <label class="fld"><span>${esc(LW.STRINGS.enterName)}</span><input data-name value="${esc(mp.name)}" maxlength="12" placeholder="محمد"></label>
        <div class="seg">
          <button class="segbtn ${mp.mode === "ffa" ? "on" : ""}" data-m="ffa">${esc(LW.STRINGS.ffa)}</button>
          <button class="segbtn ${mp.mode === "teams" ? "on" : ""}" data-m="teams">${esc(LW.STRINGS.teams)}</button>
        </div>
        <button class="bigbtn primary wide" data-host>${esc(LW.STRINGS.host)}</button>
        <button class="bigbtn wide" data-join>${esc(LW.STRINGS.join)}</button>
        <div class="tipbox"><b>ملحوظة</b><p>اللعب الجماعي شغال على نفس الشبكة من غير إنترنت. لو الأجهزة مش لاقية بعض، جرّبوا هوت سبوت واحد والباقي يتوصل بيه.</p></div>
      </div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); home(); };
    el.querySelectorAll("[data-m]").forEach(b => b.onclick = () => {
      mp.mode = b.dataset.m;
      el.querySelectorAll("[data-m]").forEach(x => x.classList.toggle("on", x.dataset.m === mp.mode));
      LW.audio.tap();
    });
    const nm = () => { mp.name = (el.querySelector("[data-name]").value || "").trim() || "لاعب"; S.name = mp.name; save(); };
    el.querySelector("[data-host]").onclick = async () => { nm(); LW.audio.tap(); await hostLobby(); };
    el.querySelector("[data-join]").onclick = () => { nm(); LW.audio.tap(); joinScreen(); };
    show(el);
  }

  async function hostLobby() {
    await LW.net.hostRoom(mp.name, mp.mode);
    mp.players = LW.net.players;
    renderLobby();
  }

  function renderLobby() {
    const players = LW.net.players.length ? LW.net.players : mp.players;
    const el = h(`<div class="screen">
      <div class="topbar"><button class="iconbtn" data-back>→</button><div class="topbar-title">${esc(LW.STRINGS.roomCode)}</div><div></div></div>
      <div class="pad">
        <div class="roomcode">${players.length}/${mp.mode === "teams" ? 6 : 4}</div>
        <h3 class="h3">${esc(LW.STRINGS.waitingPlayers)}</h3>
        <div class="plist">${players.map((p, i) => `<div class="prow"><span class="pslot" style="background:${p.color}">${i + 1}</span><span class="pname">${esc(p.name)}</span>${i === 0 ? "<span class='phost'>المضيف</span>" : ""}</div>`).join("")}</div>
        <button class="bigbtn primary wide" data-invite>➕ ضيف موبايل تاني</button>
        <button class="bigbtn wide" data-start ${players.length < 2 ? "disabled" : ""}>${esc(LW.STRINGS.startMatch)}</button>
        <p class="muted small">الترتيب مهم: كل واحد يقف في الدايرة حسب رقمه اللي على شاشته.</p>
      </div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); LW.net.close(); home(); };
    el.querySelector("[data-invite]").onclick = () => { LW.audio.tap(); inviteScreen(); };
    el.querySelector("[data-start]").onclick = () => { LW.audio.tap(); hostStart(); };
    show(el);
  }

  async function inviteScreen() {
    const el = h(`<div class="screen">
      <div class="topbar"><button class="iconbtn" data-back>→</button><div class="topbar-title">${esc(LW.STRINGS.pairTitle)}</div><div></div></div>
      <div class="pad">
        <p class="muted">١) خلّي صاحبك يفتح «ادخل غرفة» ويعمل مسح للكود ده.</p>
        <div class="qrbox" data-qr>${"<div class='spinner'></div>"}</div>
        <textarea class="codebox" data-code readonly></textarea>
        <button class="bigbtn wide" data-copy>${esc(LW.STRINGS.copyCode)}</button>
        <p class="muted">٢) هو هيوريك كود تاني. الصقه هنا أو امسحه:</p>
        <textarea class="codebox" data-answer placeholder="الصق كود الرد هنا"></textarea>
        <div class="row2">
          <button class="bigbtn small" data-scan>${esc(LW.STRINGS.scanQr)}</button>
          <button class="bigbtn small primary" data-done>تم</button>
        </div>
        <p class="muted small" data-status></p>
      </div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); renderLobby(); };
    show(el);
    const status = el.querySelector("[data-status]");
    try {
      const code = await LW.net.makeInviteCode();
      el.querySelector("[data-qr]").innerHTML = qrSvg(code, 4);
      el.querySelector("[data-code]").value = code;
      el.querySelector("[data-copy]").onclick = () => {
        const ta = el.querySelector("[data-code]"); ta.select();
        try { document.execCommand("copy"); } catch (e) {}
        if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
        status.textContent = "اتنسخ ✓";
      };
    } catch (e) { status.textContent = "حصلت مشكلة في توليد الكود"; return; }
    el.querySelector("[data-scan]").onclick = () => scanModal((txt) => { el.querySelector("[data-answer]").value = txt; });
    el.querySelector("[data-done]").onclick = async () => {
      const val = (el.querySelector("[data-answer]").value || "").trim();
      if (!val) { status.textContent = "لسه مفيش كود"; return; }
      status.textContent = LW.STRINGS.pairing;
      try {
        await LW.net.acceptAnswerCode(val);
        status.textContent = LW.STRINGS.connected;
        setTimeout(() => renderLobby(), 700);
      } catch (e) { status.textContent = LW.STRINGS.pairFail + " (" + (e.message || "") + ")"; }
    };
  }

  function joinScreen() {
    const el = h(`<div class="screen">
      <div class="topbar"><button class="iconbtn" data-back>→</button><div class="topbar-title">${esc(LW.STRINGS.join)}</div><div></div></div>
      <div class="pad">
        <p class="muted">خد الكود من اللي فاتح الغرفة: امسحه بالكاميرا أو الصقه.</p>
        <textarea class="codebox" data-code placeholder="كود الدعوة (LW...)"></textarea>
        <div class="row2">
          <button class="bigbtn small" data-scan>${esc(LW.STRINGS.scanQr)}</button>
          <button class="bigbtn small primary" data-go>ادخل</button>
        </div>
        <p class="muted small" data-status></p>
        <div class="qrbox hidden" data-outbox><div data-qr></div><p class="muted small">ورّي الكود ده للمضيف عشان يصوّره</p></div>
        <textarea class="codebox hidden" data-answer readonly></textarea>
        <button class="bigbtn wide hidden" data-copy>${esc(LW.STRINGS.copyCode)}</button>
      </div>
    </div>`);
    el.querySelector("[data-back]").onclick = () => { LW.audio.tap(); LW.net.close(); home(); };
    show(el);
    const status = el.querySelector("[data-status]");
    el.querySelector("[data-scan]").onclick = () => scanModal((txt) => { el.querySelector("[data-code]").value = txt; });
    el.querySelector("[data-go]").onclick = async () => {
      const code = (el.querySelector("[data-code]").value || "").trim();
      if (!code) { status.textContent = "اكتب الكود الأول"; return; }
      status.textContent = LW.STRINGS.pairing;
      try {
        await LW.net.joinRoom(mp.name);
        const answer = await LW.net.answerInvite(code);
        status.textContent = LW.STRINGS.waitingHost;
        el.querySelector("[data-outbox]").classList.remove("hidden");
        el.querySelector("[data-qr]").innerHTML = qrSvg(answer, 4);
        const ta = el.querySelector("[data-answer]");
        ta.classList.remove("hidden"); ta.value = answer;
        const cp = el.querySelector("[data-copy]");
        cp.classList.remove("hidden");
        cp.onclick = () => { ta.select(); try { document.execCommand("copy"); } catch (e) {} if (navigator.clipboard) navigator.clipboard.writeText(answer).catch(() => {}); status.textContent = "اتنسخ ✓"; };
      } catch (e) { status.textContent = LW.STRINGS.pairFail + " (" + (e.message || "") + ")"; }
    };
  }

  function scanModal(cb) {
    const el = h(`<div class="scanov">
      <video data-v playsinline muted autoplay></video>
      <div class="scanfrm"></div>
      <div class="scanhint">وجّه الكاميرا ناحية الكود</div>
      <button class="bigbtn wide" data-close>إلغاء</button>
    </div>`);
    document.body.appendChild(el);
    const v = el.querySelector("[data-v]");
    const cv = document.createElement("canvas");
    let stream = null, stop = false;
    el.querySelector("[data-close]").onclick = () => { stop = true; if (stream) stream.getTracks().forEach(t => t.stop()); el.remove(); };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } }).then(s => {
      stream = s; v.srcObject = s; v.play().catch(() => {});
      const g = cv.getContext("2d", { willReadFrequently: true });
      const tick = () => {
        if (stop) return;
        if (v.videoWidth) {
          cv.width = v.videoWidth; cv.height = v.videoHeight;
          g.drawImage(v, 0, 0, cv.width, cv.height);
          const img = g.getImageData(0, 0, cv.width, cv.height);
          const res = window.jsQR ? window.jsQR(img.data, img.width, img.height) : null;
          if (res && res.data) {
            stop = true; stream.getTracks().forEach(t => t.stop()); el.remove(); cb(res.data); return;
          }
        }
        requestAnimationFrame(tick);
      };
      tick();
    }).catch(() => { el.querySelector(".scanhint").textContent = "مش قادر أفتح الكاميرا — الصق الكود بدل كده"; });
  }

  function hostStart() {
    const players = LW.net.players;
    const data = { mode: mp.mode, players, arenaOffset: LW.engine.getCompass(), t0: Date.now() };
    LW.net.startMatch(data);
    beginPvp(data);
  }

  async function beginPvp(data, camAlready, sim) {
    hideApp();
    showGameLayer();
    if (!camAlready) {
      if (sim) {
        $("#simBg").style.display = "block"; $("#cam").style.display = "none";
        LW.play.setSim(true); LW.play.startCamera($("#cam"), { sim: true });
      } else {
        const r = await ensureCamera();
        if (!r.ok) { hideGameLayer(); pendingStart = (sm) => beginPvp(data, true, sm); camErrorScreen(); return; }
      }
    }
    LW.play.setSim(!!sim);
    await LW.play.startSensors();
    LW.audio.resume();
    buildHud({ players: (data.players || []).length, max: mp.mode === "teams" ? 6 : 4 });
    const myId = LW.net.id;
    const me = (data.players || []).find(p => p.id === myId) || { slot: 0 };
    LW.play.onHud(updateHud);
    LW.play.onEvent(onGameEvent);
    LW.play.startPvp({
      net: LW.net, mode: data.mode, players: data.players, myId,
      mySlot: me.slot || 0, slotCount: (data.players || []).length, arenaOffset: data.arenaOffset || 0,
      weapon: statsFor(S.equipped), weapon2: secondaryStats(), upgrades: upgOf(S.equipped)
    });
  }

  /* ---------------- إعلانات ---------------- */
  const ADS_ZONE = "12444721";                              // Monetag Vignette — eldoctara-lab.github.io
  const ADS_SRC = "https://n6wxm.com/vignette.min.js";
  let adsLoaded = 0;
  function maybeShowAd() {
    if (owner || /(?:\?|&)noads=1/.test(location.search) || !ADS_ZONE) return;
    if (Date.now() - adShownAt < 150000) return;             // مش أكتر من إعلان كل دقيقتين ونص
    adShownAt = Date.now();
    adsLoaded++;
    try {
      const s = document.createElement("script");
      s.dataset.zone = ADS_ZONE;
      s.src = ADS_SRC + (adsLoaded > 1 ? "?r=" + adsLoaded : "");
      s.async = true;
      document.body.appendChild(s);
    } catch (e) {}
  }

  function introOverlay() {
    const el = h(`<div class="introov">
      <div class="introbox">
        <div class="intro-logo">🎯</div>
        <h3>حرب الليزر</h3>
        <div class="istep"><b>١</b><span>امسك الموبايل قدامك واسمح بالكاميرا — هتشوف أوضتك الحقيقية.</span></div>
        <div class="istep"><b>٢</b><span>لف بجسمك يمين وشمال، والدرون هيظهر قدامك. حطّه في وسط الدايرة.</span></div>
        <div class="istep"><b>٣</b><span>اضغط «اضرب». خلّي بالك من الرادار فوق — بيوريك اللي وراك.</span></div>
        <div class="istep warn"><b>⚠️</b><span>${esc(LW.STRINGS.safety)}</span></div>
        <button class="bigbtn primary wide" data-intro-ok>يلا بينا</button>
      </div>
    </div>`);
    el.querySelector("[data-intro-ok]").onclick = () => { S.seenIntro = 1; save(); LW.audio.tap(); el.remove(); };
    document.body.appendChild(el);
  }

  /* ---------------- التشغيل ---------------- */
  let currentScreen = "home";
  const origShow = show;
  show = function (el) { origShow(el); currentScreen = (el.className || "").split(" ").find(c => c !== "screen") || "home"; };

  function boot() {
    load();
    try {
      const today = new Date().toDateString();
      if (S.lastDaily !== today) { S.lastDaily = today; S.coins = (S.coins || 0) + 150; S.dailyBonus = 150; save(); }
      else S.dailyBonus = 0;
    } catch (e) {}
    appEl = document.getElementById("app");
    LW.engine.init(document.getElementById("gl"));
    LW.engine.setFov(S.fov || 70);
    LW.audio.setEnabled(S.sound);
    LW.audio.setMusicEnabled(false);
    window.addEventListener("resize", () => LW.engine.resize());
    window.addEventListener("orientationchange", () => setTimeout(() => LW.engine.resize(), 300));
    document.addEventListener("pointerdown", () => LW.audio.resume(), { once: true });
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; const b = document.querySelector("[data-install]"); if (b) b.classList.remove("hidden"); });
    LW.net.on("lobby", () => {
      if (LW.net.role === "host" && (currentScreen === "lobby" || currentScreen === "pair")) renderLobby();
    });
    LW.net.on("start", (d) => beginPvp(d));
    ["state", "shot", "hit", "kill", "end"].forEach(t => LW.net.on(t, (d) => LW.play.onNetEvent(t, d)));
    LW.net.on("peer-lost", () => { if (LW.play.running) feed("لاعب خرج من الغرفة"); });
    home();
    if (!S.seenIntro) setTimeout(introOverlay, 600);
    const b = document.getElementById("boot");
    if (b) { b.classList.add("is-hidden"); setTimeout(() => b.remove(), 400); }
  }

  return { boot, home, settings, armory, howto, multiHome, maybeShowAd, get save() { return S; } };
})();

function startApp() { try { LW.app.boot(); } catch (e) { console.error(e); } }
if (document.readyState === "complete" || document.readyState === "interactive") startApp();
else window.addEventListener("load", startApp);
