/* Share the game — one tap: native share sheet, else copy the link. */
(function () {
  var M = window.__GM;
  if (!M) return;
  var LINK = 'https://eldoctara-lab.github.io/chess/';

  function T(ar, en) { return M.isAR() ? ar : en; }
  function msg() {
    return T(
      'شطرنج الدوك ♔ لعبة شطرنج مجانية، بدون إنترنت ولا حساب. العب من هنا: ' + LINK,
      "Doctor's Chess ♔ free chess, no internet, no account. Play here: " + LINK
    );
  }

  function copy(t) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t);
        M.toast(T('اللينك اتنسخ ✓ ابعتة لأصحابك', 'Link copied ✓ send it to friends'), 2600);
        return;
      }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = t;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      M.toast(T('اللينك اتنسخ ✓', 'Link copied ✓'), 2600);
    } catch (e2) {
      M.toast(LINK, 4000);
    }
  }

  function share() {
    var t = msg();
    if (navigator.share) {
      navigator.share({ title: T('شطرنج الدوك', "Doctor's Chess"), text: t, url: LINK })
        .catch(function () { copy(t); });
      return;
    }
    copy(t);
  }

  function mount() {
    if (document.getElementById('shareCard')) return;
    var grid = document.getElementById('homeGrid');
    var home = document.getElementById('home');
    if (!grid && !home) return;
    var card = document.createElement('div');
    card.id = 'shareCard';
    card.className = 'card wide';
    card.style.cssText = 'margin:10px 0';
    card.innerHTML = '<div class="ico">' + M.ico('globe', 22) + '</div>' +
      '<div class="txt"><b>' + T('شارك اللعبة', 'Share the game') + '</b>' +
      '<span>' + T('ابعت اللينك لأصحابك', 'Send the link to friends') + '</span></div>';
    card.addEventListener('click', share);
    if (grid && grid.parentNode) grid.parentNode.insertBefore(card, grid.nextSibling);
    else home.appendChild(card);
  }

  var mo = new MutationObserver(function () { mount(); });
  try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  setInterval(mount, 3000);
  document.addEventListener('DOMContentLoaded', mount);
  mount();

  window.__share = { share: share, link: LINK, msg: msg };
})();
