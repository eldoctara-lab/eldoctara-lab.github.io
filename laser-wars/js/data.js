/* حرب الليزر — البيانات: الأسلحة، الدرونات، الموجات، الكلام */
"use strict";
window.LW = window.LW || {};

LW.RARITY = {
  common:    { name: "عادي",      color: "#9aa7b8", glow: "#cfd8e3" },
  uncommon:  { name: "نادر شوية", color: "#39d98a", glow: "#7ef7bd" },
  rare:      { name: "نادر",      color: "#3aa0ff", glow: "#8ccbff" },
  epic:      { name: "جامد",      color: "#b06bff", glow: "#d9b3ff" },
  legendary: { name: "أسطوري",    color: "#ffb703", glow: "#ffe08a" }
};

/* كل سلاح: ضرر الطلقة، سرعة الضرب (طلقة/ثانية)، المخزن، التلقيم بالثانية، الانتشار بالدرجات، عدد الخردق، التقريب */
LW.WEAPONS = [
  { recoil:0.5, id:"viper",  name:"الأفعى",    rarity:"common",    price:0,     dmg:20, rate:4.5,  mag:12, reload:1.15, spread:1.3, pellets:1, zoom:1.0, color:"#39f2ff", auto:false, desc:"المسدس اللي بتبدأ بيه. خفيف وسريع في الإيد." },
  { recoil:0.7, id:"onyx",   name:"الشبح",     rarity:"common",    price:450,   dmg:30, rate:3.6,  mag:10, reload:1.05, spread:1.0, pellets:1, zoom:1.0, color:"#8fe8ff", auto:false, desc:"مسدس تقيل شوية، الطلقة بتوجع أكتر." },
  { recoil:0.35, id:"hornet", name:"الدبور",    rarity:"uncommon",  price:900,   dmg:13, rate:12.0, mag:30, reload:1.5,  spread:2.2, pellets:1, zoom:1.0, color:"#ffe066", auto:true,  desc:"رشاش صغير بيولّع. مش دقيق أوي بس بيغرق اللي قدامه." },
  { recoil:0.4, id:"locust", name:"الجرادة",   rarity:"rare",      price:1800,  dmg:15, rate:11.0, mag:34, reload:1.35, spread:1.8, pellets:1, zoom:1.05,color:"#a7ff4d", auto:true,  desc:"رشاش أسرع وأظبط، أحسن نسخة من الدبور." },
  { recoil:0.55, id:"gepard", name:"الفهد",     rarity:"rare",      price:2400,  dmg:24, rate:8.0,  mag:26, reload:1.6,  spread:1.2, pellets:1, zoom:1.15,color:"#5ec8ff", auto:true,  desc:"بندقية متوسطة، تظبيط حلو من بعيد." },
  { recoil:1.4, id:"breaker",name:"المدمر",    rarity:"epic",      price:3000,  dmg:17, rate:1.5,  mag:6,  reload:2.0,  spread:7.5, pellets:8, zoom:1.0, color:"#ff8a3d", auto:false, desc:"شوزن. قريب بس بيمسح اللي قدامك." },
  { recoil:1.8, id:"longbow",name:"القوس",     rarity:"epic",      price:3600,  dmg:150,rate:1.1,  mag:5,  reload:2.1,  spread:0.15,pellets:1, zoom:2.4, color:"#ff5ec8", auto:false, desc:"قناص بتقريب قوي. طلقة واحدة تكفي." },
  { recoil:0.6, id:"glacier",name:"التلج",     rarity:"epic",      price:4400,  dmg:44, rate:4.0,  mag:18, reload:1.5,  spread:1.1, pellets:1, zoom:1.1, color:"#7fe4ff", auto:false, slow:0.45, slowTime:2.2, desc:"بيبطّأ الدرون اللي بتضربه." },
  { recoil:1.2, id:"hammer", name:"المطرقة",   rarity:"epic",      price:5000,  dmg:14, rate:1.0,  mag:2,  reload:2.2,  spread:9.0, pellets:12,zoom:1.0, color:"#ffb03d", auto:false, desc:"دبل شوزن. طلقتين بس، بس لو قريب مفيش حاجة بتقيف." },
  { recoil:2.0, id:"havoc",  name:"الصاروخ",   rarity:"legendary", price:6000,  dmg:180,rate:0.75, mag:3,  reload:2.6,  spread:0.6, pellets:1, zoom:1.0, color:"#ff3d3d", auto:false, splash:2.4, desc:"قاذف. بيضرب مكان ويولّع حواليه." },
  { recoil:0.9, id:"spark",  name:"الشرارة",   rarity:"legendary", price:7000,  dmg:70, rate:2.2,  mag:8,  reload:1.8,  spread:0.8, pellets:1, zoom:1.2, color:"#ffd166", auto:false, splash:1.4, desc:"بندقية طلقاتها بتنفجر. بتوجع اللي حوالين اللي بتضربه." },
  { recoil:0.8, id:"kestrel",name:"العقرب",    rarity:"legendary", price:8000,  dmg:42, rate:6.5,  mag:20, reload:1.4,  spread:0.6, pellets:1, zoom:1.3, color:"#ffd166", auto:true,  desc:"أقوى بندقية في اللعبة. بتقطع أي حاجة." }
];

/* الدرونات */
LW.DRONES = {
  scout:   { name:"الراصدة",  hp:34,  speed:1.5, coins:9,  size:0.9,  color:"#39f2ff", attack:"none",  score:10 },
  gunner:  { name:"الضاربة",  hp:70,  speed:1.1, coins:16, size:1.0,  color:"#ff5d5d", attack:"bolt",  score:20 },
  tank:    { name:"المدرعة",  hp:160, speed:0.65,coins:28, size:1.35, color:"#b06bff", attack:"bolt",  score:35 },
  shade:   { name:"الظل",     hp:60,  speed:1.8, coins:22, size:0.95, color:"#8a7dff", attack:"dash",  score:25, cloak:true },
  hoarder: { name:"الكنز",    hp:55,  speed:1.3, coins:60, size:1.0,  color:"#ffd166", attack:"none",  score:30 }
};

/* الزعماء — كل واحدة ليها طريقة لعب */
LW.BOSSES = [
  { id:"warden",   name:"الوصي",   hp:520,  speed:0.55, coins:180, size:2.6, color:"#ff3d3d", attack:"barrage", score:200, desc:"بيرمي رشقات على طول" },
  { id:"twins",    name:"التوأم",  hp:300,  speed:0.9,  coins:200, size:2.0, color:"#ff8a3d", attack:"bolt",    score:220, desc:"اتنين في واحد" , pair:true },
  { id:"hydra",    name:"الهيدرا", hp:700,  speed:0.5,  coins:240, size:2.9, color:"#b06bff", attack:"spawn",   score:260, desc:"بيطلّع درونات صغيرة" },
  { id:"hoarder",  name:"الكنز",   hp:420,  speed:1.1,  coins:320, size:2.3, color:"#ffd166", attack:"dash",    score:240, desc:"سريع وبيجري عليك" },
  { id:"shade",    name:"الظل الكبير", hp:600, speed:0.8, coins:260, size:2.5, color:"#8a7dff", attack:"barrage", score:280, desc:"بيختفي ويرجع" }
];

/* إعداد الموجات */
LW.WAVES = {
  total: 20,
  bossEvery: 5,
  dronesInWave: (n) => 3 + Math.round(n * 1.15),
  maxAlive: (n) => Math.min(6, 2 + Math.floor(n / 2)),
  hpScale: (n) => 1 + (n - 1) * 0.14,
  speedScale: (n) => 1 + (n - 1) * 0.05
};

/* الترقيات في الورشة */
LW.UPGRADES = [
  { id:"dmg",    name:"قوة الطلقة",  max:3, cost:(l)=>120*l+100, pct:0.15, desc:"+١٥٪ ضرر كل مستوى" },
  { id:"mag",    name:"حجم المخزن",  max:3, cost:(l)=>100*l+80,  pct:0.20, desc:"+٢٠٪ طلقات في المخزن" },
  { id:"reload", name:"سرعة التلقيم",max:3, cost:(l)=>90*l+70,   pct:0.15, desc:"-١٥٪ وقت التلقيم" }
];

LW.ATTACH = {
  scope: [
    { id:"none", slot:"scope", name:"من غير منظار", price:0, zoom:1, spread:1 },
    { id:"x2",   slot:"scope", name:"منظار ×٢",     price:600,  zoom:1.6, spread:0.8 },
    { id:"x4",   slot:"scope", name:"منظار ×٤",     price:1500, zoom:2.4, spread:0.65 }
  ],
  barrel: [
    { id:"std",   slot:"barrel", name:"ماسورة عادية", price:0,    dmg:1,    rate:1,   spread:1 },
    { id:"long",  slot:"barrel", name:"ماسورة طويلة", price:900,  dmg:1.18, rate:0.9, spread:0.85 },
    { id:"short", slot:"barrel", name:"ماسورة قصيرة", price:900,  dmg:0.9,  rate:1.2, spread:1.25 }
  ],
  mag: [
    { id:"std",  slot:"mag", name:"مخزن عادي",  price:0,    mag:1,    reload:1 },
    { id:"big",  slot:"mag", name:"مخزن كبير",  price:800,  mag:1.35, reload:1.15 },
    { id:"fast", slot:"mag", name:"تلقيم سريع", price:1100, mag:0.9,  reload:0.7 }
  ]
};

LW.STRINGS = {
  app: "حرب الليزر",
  tagline: "موبايلك هو السلاح",
  sub: "ليزر تاج في أوضتك — من غير أي أجهزة",
  playSolo: "العب لوحدك",
  playSoloSub: "درونات بتهجم على أوضتك",
  playMulti: "العب مع صحابك",
  playMultiSub: "٢ لـ ٦ موبايلات على نفس الواي فاي",
  armory: "الورشة",
  settings: "الإعدادات",
  howto: "ازاي تلعب",
  coins: "عملات",
  back: "رجوع",
  home: "الرئيسية",
  loading: "بنجهز السلاح…",
  needCam: "محتاجين الكاميرا",
  needCamBody: "اللعبة بتستخدم الكاميرا الخلفية عشان تشوف أوضتك الحقيقية. لازم تسمح بالكاميرا.",
  allow: "اسمح بالكاميرا",
  retry: "جرّب تاني",
  gyroFail: "مفيش جيرو",
  gyroFailBody: "مش لاقي حساس الحركة. تقدر تلعب باللمس: حرّك صباعك على الشاشة عشان تلف.",
  touchMode: "العب باللمس",
  wave: "الموجة",
  boss: "زعيم!",
  score: "النقاط",
  hp: "الصحة",
  ammo: "الطلق",
  reloading: "بتلقّم…",
  fire: "اضرب",
  aim: "تصويب",
  switchWeapon: "بدّل السلاح",
  paused: "وقفة",
  resume: "كمّل",
  quit: "اخرج",
  dead: "متت",
  results: "النتيجة",
  kills: "اللي وقعته",
  accuracy: "الدقة",
  waveReached: "أعلى موجة",
  coinsEarned: "عملات كسبتها",
  playAgain: "العب تاني",
  best: "أحسن نتيجة",
  newRecord: "رقم قياسي جديد!",
  armoryTitle: "الورشة",
  owned: "معاك",
  buy: "اشتري",
  equip: "استخدم",
  equipped: "شغال",
  upgrade: "طوّر",
  upgradeMax: "أعلى مستوى",
  noCoins: "معاكش عملات كفاية",
  bought: "اتشرى!",
  multiTitle: "العب مع صحابك",
  host: "افتح غرفة",
  join: "ادخل غرفة",
  roomCode: "كود الغرفة",
  waitingPlayers: "استنى صحابك يدخلوا",
  startMatch: "ابدأ الماتش",
  ffa: "كل واحد لوحده",
  teams: "فرق ٣ ضد ٣",
  pairTitle: "توصيل الموبايلات",
  pairBody: "من غير إنترنت: كل الموبايلات على نفس الواي فاي أو الهوت سبوت.",
  showQr: "ورّي الكود",
  scanQr: "امسح الكود",
  copyCode: "انسخ الكود",
  pasteCode: "الصق الكود هنا",
  connected: "اتوصل!",
  pairing: "بنوصّل…",
  pairFail: "التوصيل فشل. جرّب تاني.",
  waitingHost: "استنى صاحب الغرفة يبدأ",
  settingsTitle: "الإعدادات",
  sens: "حساسية اللف",
  sound: "الصوت",
  music: "المزيكا",
  vibe: "الاهتزاز",
  calibrate: "ظبّط التصويب",
  calibrateHint: "وجّه الموبايل قدامك بالظبط واضغط",
  resetProgress: "امسح التقدم",
  resetSure: "متأكد؟ هتمسح العملات والأسلحة",
  yes: "أيوه",
  no: "لأ",
  credit: "من تطوير Dr Mohamed Hamada",
  safety: "العب في مكان آمن، بعيد عن أي حاجة قابلة للتكسير. خليك واقف في مكانك ولف كويس حواليك.",
  start: "يلا بينا",
  ready: "جاهز",
  you: "انت",
  respawnIn: "بترجع بعد",
  killFeed: "وقّعت",
  gotHit: "اتضربت!",
  matchOver: "الماتش خلص",
  winner: "الكسبان",
  players: "لاعبين",
  enterName: "اسمك إيه؟",
  save: "احفظ",
  tip1: "لف الموبايل ببطء… الدرونات بتيجي من كل ناحية.",
  tip2: "كل موجة أصعب من اللي قبلها. خد بالك من الزعيم كل ٥ موجات.",
  tip3: "العملات بتشتري أسلحة أقوى في الورشة.",
  adWait: "ثانية وهنكمّل…",
  gunsmith: "تظبيط السلاح",
  waves: "موجات",
  endless: "بقاء",
  level: "المستوى",
  xp: "خبرة",
  modeWaves: "موجات (٢٠ موجة وزعماء)",
  modeEndless: "بقاء (مفيش آخر… أعلى موجة)"
};

LW.TIPS = [
  "لف الموبايل ببطء… الدرونات بتيجي من كل ناحية.",
  "الزعيم بييجي كل ٥ موجات. جهّز سلاحك.",
  "العملات بتشتري أسلحة أقوى في الورشة.",
  "الشوزن جبار قريب، والقناص من بعيد.",
  "لو الدرون قرّب أوي، اضربه الأول."
];
