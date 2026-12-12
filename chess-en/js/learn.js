/* Grandmaster Chronicles - learn / tutorials area (Arabic + English) */
(function () {
  'use strict';
  var M = window.__GM;
  if (!M) return;
  var $ = M.$, el = M.el;

  // ---------- tiny diagram board ----------
  var FILES = 'abcdefgh';
  function sq2xy(sq) { var f = FILES.indexOf(sq[0]), r = +sq[1]; return { x: f, y: 8 - r }; }
  function mini(piece, from, targets, opts) {
    opts = opts || {};
    var cell = 26, pad = 4, size = cell * 8;
    var out = '<svg viewBox="0 0 ' + (size + pad * 2) + ' ' + (size + pad * 2) + '" width="100%" style="max-width:230px;display:block;margin:8px auto">';
    for (var y = 0; y < 8; y++) {
      for (var x = 0; x < 8; x++) {
        var dark = (x + y) % 2 === 1;
        out += '<rect x="' + (pad + x * cell) + '" y="' + (pad + y * cell) + '" width="' + cell + '" height="' + cell + '" fill="' + (dark ? '#5b6472' : '#c9d2dc') + '"/>';
      }
    }
    (targets || []).forEach(function (t) {
      var p = sq2xy(t);
      out += '<circle cx="' + (pad + p.x * cell + cell / 2) + '" cy="' + (pad + p.y * cell + cell / 2) + '" r="' + (cell * 0.2) + '" fill="#39d98a" opacity="0.9"/>';
    });
    (opts.arrows || []).forEach(function (a) {
      var p = sq2xy(a);
      out += '<circle cx="' + (pad + p.x * cell + cell / 2) + '" cy="' + (pad + p.y * cell + cell / 2) + '" r="' + (cell * 0.2) + '" fill="#ffd479" opacity="0.9"/>';
    });
    if (from) {
      var q = sq2xy(from);
      out += '<circle cx="' + (pad + q.x * cell + cell / 2) + '" cy="' + (pad + q.y * cell + cell / 2) + '" r="' + (cell * 0.44) + '" fill="#12141c" opacity="0.55"/>';
      out += '<text x="' + (pad + q.x * cell + cell / 2) + '" y="' + (pad + q.y * cell + cell / 2 + 7) + '" text-anchor="middle" font-size="19" fill="#f2e6c8">' + piece + '</text>';
    }
    out += '</svg>';
    return out;
  }

  var GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };

  // ---------- content ----------
  var PIECES = [
    {
      key: 'P', ar: 'البيدق', en: 'Pawn',
      ar1: 'البيدق بيتحرك خطوة واحدة لقدام، وبيمسك القطع اللي قدامه على الجناب. أول نقلة بس مسموحله خطوتين. لو وصل لآخر الصف بيترقّى لأي قطعة (غير الملك).',
      en1: 'The pawn moves one square forward and captures diagonally. On its first move it may go two squares. Reaching the last rank promotes it.',
      from: 'd2', targets: ['d3', 'd4'], note: ['المسموح من البداية', 'from the starting square']
    },
    {
      key: 'N', ar: 'الحصان', en: 'Knight',
      ar1: 'الحصان بيتحرك على شكل حرف L: خطوتين في اتجاه وخطوة على الجناب. هو الوحيد اللي بيقفز فوق القطع.',
      en1: 'The knight moves in an L: two squares one way, one square across. It is the only piece that jumps over others.',
      from: 'd4', targets: ['c6', 'e6', 'b5', 'f5', 'b3', 'f3', 'c2', 'e2']
    },
    {
      key: 'B', ar: 'الفيل', en: 'Bishop',
      ar1: 'الفيل بيمشي على الأقطار لأي مسافة، وكل فيل بيفضل على لون واحد طول الماتش.',
      en1: 'The bishop moves any distance along the diagonals, and each bishop stays on one colour for the whole game.',
      from: 'd4', targets: ['c5', 'b6', 'a7', 'e5', 'f6', 'g7', 'h8', 'c3', 'b2', 'a1', 'e3', 'f2', 'g1']
    },
    {
      key: 'R', ar: 'الرخ', en: 'Rook',
      ar1: 'الرخ بيمشي في خطوط مستقيمة: طول الصف أو طول العمود، لأي مسافة.',
      en1: 'The rook moves in straight lines along ranks and files, any distance.',
      from: 'd4', targets: ['d1', 'd2', 'd3', 'd5', 'd6', 'd7', 'd8', 'a4', 'b4', 'c4', 'e4', 'f4', 'g4', 'h4']
    },
    {
      key: 'Q', ar: 'الملكة', en: 'Queen',
      ar1: 'الملكة أقوى قطعة: بتجمع حركة الرخ والفيل مع بعض، أي اتجاه وأي مسافة.',
      en1: 'The queen is the strongest piece: rook and bishop movement combined, any direction, any distance.',
      from: 'd4', targets: ['d1', 'd2', 'd3', 'd5', 'd6', 'd7', 'd8', 'a4', 'b4', 'c4', 'e4', 'f4', 'g4', 'h4', 'c5', 'b6', 'a7', 'e5', 'f6', 'g7', 'h8', 'c3', 'b2', 'a1', 'e3', 'f2', 'g1']
    },
    {
      key: 'K', ar: 'الملك', en: 'King',
      ar1: 'الملك بيتحرك خطوة واحدة في أي اتجاه. ممنوع يقف في مربع بيتاكله عليه خصم، وممنوع يقف جنب الملك التاني.',
      en1: 'The king moves one square in any direction. It may never stand on an attacked square or next to the other king.',
      from: 'd4', targets: ['c3', 'd3', 'e3', 'c4', 'e4', 'c5', 'd5', 'e5']
    }
  ];

  var SPECIAL = [
    {
      ar: 'التبييت (Castling)', en: 'Castling',
      ar1: 'حركة واحدة بتعمل حاجتين: الملك بيتحرك مربعين ناحية الرخ، والرخ بيقفز على الناحية التانية. شروطها: الملك والرخ ما اتحركوش قبل كده، مفيش قطع بينهم، الملك مش في كش، ومش بيعدي على مربع مهدد.',
      en1: 'One move that does two things: the king moves two squares toward a rook and the rook jumps to the other side. Allowed only if neither has moved, the squares between are empty, the king is not in check and does not pass through an attacked square.',
      from: 'e1', targets: ['g1', 'c1'], arrows: ['f1', 'd1']
    },
    {
      ar: 'الأخذ في المرور (En passant)', en: 'En passant',
      ar1: 'لو بيدق الخصم عدّى جنبك خطوتين ووقف جنب بيدقك، تقدر تاخده كأنه عدّى خطوة واحدة بس. الفرصة متاحة نقلة واحدة بس.',
      en1: 'If an enemy pawn passes next to yours with a two-square move, you may capture it as if it had moved one square. Only on the very next move.',
      from: 'e5', targets: ['d6'], arrows: ['d5']
    },
    {
      ar: 'الترقية (Promotion)', en: 'Promotion',
      ar1: 'أي بيدق يوصل لآخر صف عند الخصم بيترقّى فورًا: ملكة، رخ، فيل، أو حصان. أغلب الوقت الملكة هي الاختيار الصح.',
      en1: 'Any pawn reaching the far rank promotes at once: queen, rook, bishop or knight. The queen is right almost every time.',
      from: 'e7', targets: ['e8']
    }
  ];

  var RULES = [
    { ar: 'الهدف من اللعبة', en: 'The goal', ar1: 'تكسب لما تعمل مات لملك الخصم: الملك في كش ومفيش أي نقلة تخلصه من الكش. مش لازم تاخد الملك نفسه.', en1: 'You win by checkmating the enemy king: it is in check and no move escapes. You never actually capture the king.' },
    { ar: 'الكش (Check)', en: 'Check', ar1: 'لما قطعة بتهدد ملك الخصم، لازم الخصم يرد فورًا: يحرك الملك، ياكل القطعة، أو يحط قطعة في الطريق.', en1: 'When a piece attacks the enemy king, the opponent must answer at once: move the king, capture the attacker, or block.' },
    { ar: 'التعادل (Stalemate)', en: 'Stalemate', ar1: 'لو دور الخصم ومفيش عنده أي نقلة قانونية وملكه مش في كش، الماتش تعادل مش خسارة.', en1: 'If it is your opponent\'s turn, they have no legal move and their king is not in check, the game is a draw, not a loss.' },
    { ar: 'التعادل بالتكرار', en: 'Draw by repetition', ar1: 'نفس الوضع بيتكرر ثلاث مرات، أو ٥٠ نقلة من غير أخذ قطعة أو تحريك بيدق = تعادل.', en1: 'The same position three times, or 50 moves without a capture or pawn move, is a draw.' }
  ];

  var LESSONS = [
    { ar: 'أول ١٠ نقلات', en: 'Your first 10 moves', ar1: 'طلّع البيادق الوسط (e4 أو d4)، طلّع الحصنة والفيلة، وبيّت early لو تقدر. متحركش الملكة بدري ومتطلعش نفس القطعة مرتين من غير سبب.', en1: 'Claim the centre with e4 or d4, develop knights and bishops, castle early. Do not bring the queen out early and do not move the same piece twice without reason.' },
    { ar: 'قيمة القطع', en: 'Piece values', ar1: 'البيدق ١، الحصان ٣، الفيل ٣، الرخ ٥، الملكة ٩. استخدم الأرقام دي عشان تعرف التبادل مكسب ولا خسارة.', en1: 'Pawn 1, knight 3, bishop 3, rook 5, queen 9. Use the numbers to judge whether a trade is good.' },
    { ar: 'الملك في الأمان', en: 'Keep the king safe', ar1: 'التبييت بيحمي الملك وبيوصّل الرخ للّعب في نفس الوقت. افتح عمود ناحية ملك الخصم عشان تهاجم.', en1: 'Castling protects the king and activates a rook at once. Open a file toward the enemy king to attack.' },
    { ar: 'المات الأساسي بالملكة', en: 'Basic queen mate', ar1: 'ملكة + ملك ضد ملك: قرّب ملكك، استخدم الملكة عشان تحصر ملك الخصم على الحرف، وبعدين نزّل الملكة مات. خد بالك من التعادل: سيب مربع واحد على الأقل للملك.', en1: 'Queen and king against king: walk your king up, use the queen to cut the enemy king to the edge, then deliver mate. Beware stalemate: always leave the king one square.' },
    { ar: 'المات الأساسي بالرخين', en: 'Two-rook mate', ar1: 'رخين بيزحزحوا الملك صف ورا صف لحد الحرف. أسهل مات للمبتدئين وأقل خطر تعادل.', en1: 'Two rooks ladder the king to the edge, one rank at a time. The easiest mate for a beginner and hard to stalemate by accident.' },
    { ar: 'خطة المذاكرة', en: 'How to practise', ar1: 'العب التمارين التكتيكية كل يوم ١٠ دقايق، واراجع مبارياتك من مسرح الإعادة، وابدأ بالحملة على مستويات صغيرة قبل الكبيرة.', en1: 'Ten minutes of puzzles a day, review your games in the Replay Theater, and start the campaign at the lower levels.' }
  ];

  function section(title, body) {
    return '<div class="glass" style="padding:14px;margin-bottom:10px"><b>' + title + '</b>' + body + '</div>';
  }
  function para(t) { return '<div class="small" style="margin-top:8px;line-height:1.7">' + t + '</div>'; }

  function listPage() {
    var ar = M.isAR();
    var body = window.__screens.page(ar ? 'اتعلم الشطرنج' : 'Learn chess');
    var html = '<div class="small" style="margin-bottom:10px;opacity:.75">' +
      (ar ? 'كل قطعة بتحرك إزاي، القواعد، النقلات الخاصة، ودروس للمبتدئين من الصفر.' : 'How every piece moves, the rules, the special moves, and lessons from zero.') + '</div>';
    html += '<div class="card wide" data-lp="pieces" style="margin-bottom:8px"><div class="ico">' + M.ico('knight', 22) + '</div><div class="txt"><b>' + (ar ? 'حركة القطع' : 'How the pieces move') + '</b><span>' + (ar ? 'الست قطع بالرسم' : 'All six, with diagrams') + '</span></div></div>';
    html += '<div class="card wide" data-lp="special" style="margin-bottom:8px"><div class="ico">' + M.ico('flag', 22) + '</div><div class="txt"><b>' + (ar ? 'النقلات الخاصة' : 'Special moves') + '</b><span>' + (ar ? 'تبييت · مرور · ترقية' : 'Castling · en passant · promotion') + '</span></div></div>';
    html += '<div class="card wide" data-lp="rules" style="margin-bottom:8px"><div class="ico">' + M.ico('medal', 22) + '</div><div class="txt"><b>' + (ar ? 'قواعد اللعب' : 'The rules') + '</b><span>' + (ar ? 'كش · مات · تعادل' : 'Check · mate · draws') + '</span></div></div>';
    html += '<div class="card wide" data-lp="lessons" style="margin-bottom:8px"><div class="ico">' + M.ico('bulb', 22) + '</div><div class="txt"><b>' + (ar ? 'دروس للمبتدئين' : 'Beginner lessons') + '</b><span>' + (ar ? 'من أول نقلة لحد أول مات' : 'From the first move to your first mate') + '</span></div></div>';
    html += '<div class="card wide" data-lp="how" style="margin-bottom:8px"><div class="ico">' + M.ico('gear', 22) + '</div><div class="txt"><b>' + (ar ? 'إزاي تلعب هنا' : 'How to play in this app') + '</b><span>' + (ar ? 'الضغط على القطع · الأدوار · الساعة' : 'Tapping pieces · turns · the clock') + '</span></div></div>';
    body.innerHTML = html;
    body.querySelectorAll('[data-lp]').forEach(function (n) {
      n.addEventListener('click', function () { detail(n.dataset.lp); });
    });
  }

  function detail(kind) {
    var ar = M.isAR();
    var title = { pieces: ['حركة القطع', 'How the pieces move'], special: ['النقلات الخاصة', 'Special moves'], rules: ['قواعد اللعب', 'The rules'], lessons: ['دروس للمبتدئين', 'Beginner lessons'], how: ['إزاي تلعب هنا', 'How to play here'] }[kind];
    var body = window.__screens.page(ar ? title[0] : title[1]);
    var html = '<div class="row" style="margin-bottom:10px"><div class="btn sm" data-lback="1">' + (ar ? '→ رجوع' : '← Back') + '</div></div>';

    if (kind === 'pieces') {
      PIECES.forEach(function (p) {
        html += section((ar ? p.ar : p.en) + ' <span class="small" style="opacity:.5">' + GLYPH[p.key] + '</span>',
          mini(GLYPH[p.key], p.from, p.targets) + para(ar ? p.ar1 : p.en1) +
          '<div class="tiny" style="opacity:.5;margin-top:4px">' + (ar ? 'النقط الخضراء = المربعات المسموحة' : 'Green dots = legal squares') + '</div>');
      });
    } else if (kind === 'special') {
      SPECIAL.forEach(function (p) {
        html += section(ar ? p.ar : p.en, mini(GLYPH.K, p.from, p.targets, { arrows: p.arrows }) + para(ar ? p.ar1 : p.en1));
      });
    } else if (kind === 'rules') {
      RULES.forEach(function (r) { html += section(ar ? r.ar : r.en, para(ar ? r.ar1 : r.en1)); });
    } else if (kind === 'lessons') {
      LESSONS.forEach(function (l) { html += section(ar ? l.ar : l.en, para(ar ? l.ar1 : l.en1)); });
      html += section(ar ? 'جرّب بنفسك' : 'Try it yourself',
        para(ar ? 'التمارين فيها مات في نقلة، والحملة فيها ٢٤ خصم من الأسهل للأصعب.' : 'Puzzles hold mate-in-one positions, and the campaign runs 24 rivals from easiest to hardest.') +
        '<div class="row" style="gap:8px;margin-top:10px"><div class="btn gold" id="lGoPuz" style="flex:1">' + (ar ? 'التمارين' : 'Puzzles') + '</div>' +
        '<div class="btn" id="lGoCamp" style="flex:1">' + (ar ? 'الحملة' : 'Campaign') + '</div></div>');
    } else {
      html += section(ar ? 'الشاشة' : 'The screen', para(ar ?
        'فوق: ساعة الخصم واسمه. تحت: ساعتك واسمك. الزرار اللي تحت بيفتح القائمة: كاميرا، استسلام، تعادل، تراجع، تلميح. النقلات المكتوبة على الشمال بتتحدث لوحدها.' :
        'Top: the opponent clock and name. Bottom: yours. The menu button opens camera, resign, draw, takeback and hint. The move list updates on its own.'));
      html += section(ar ? 'اللعب' : 'Playing', para(ar ?
        'دوس على القطعة، المربعات المسموحة بتنوّر، ودوس على المربع اللي عايزه. لو غلطت في الضغط، دوس على القطعة تاني.' :
        'Tap a piece: its legal squares light up. Tap the square you want. Tap the piece again to cancel.'));
      html += section(ar ? 'الأوضاع' : 'The modes', para(ar ?
        'لعب ضد الكمبيوتر بست شخصيات وثمانية مستويات، لاعبان على جهاز واحد، هوت سبوت بدون إنترنت، أونلاين بكود غرفة، بطولة محلية، وحملة ٢٤ خصم.' :
        'Play vs AI with six personalities and eight levels, pass and play on one device, tactical puzzles, the 24-rival campaign, the shop and the daily challenge.'));
    }
    body.innerHTML = html;
    var back = body.querySelector('[data-lback]');
    if (back) back.addEventListener('click', listPage);
    if (body.querySelector('#lGoPuz')) body.querySelector('#lGoPuz').addEventListener('click', function () { window.__pages.puzzlesPage(); });
    if (body.querySelector('#lGoCamp')) body.querySelector('#lGoCamp').addEventListener('click', function () { window.__campaign.open(); });
  }

  function injectHomeCard() {
    var g = $('#homeGrid');
    if (!g || g.querySelector('[data-go="learn"]')) return;
    var card = el('div', 'card', '<div class="ico">' + M.ico('bulb', 24) + '</div>' +
      '<div class="txt"><b>' + (M.isAR() ? 'اتعلم' : 'Learn') + '</b><span>' +
      (M.isAR() ? 'القطع والقواعد' : 'Pieces & rules') + '</span></div>');
    card.dataset.go = 'learn';
    card.addEventListener('click', function () { listPage(); });
    g.appendChild(card);
  }

  function watch() {
    var home = document.getElementById('home');
    if (home) new MutationObserver(function () { if (home.classList.contains('on')) injectHomeCard(); })
      .observe(home, { attributes: true, attributeFilter: ['class'] });
    injectHomeCard();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else setTimeout(watch, 700);

  window.__learn = { open: listPage, detail: detail, pieces: PIECES };
})();
