(function () {
  // in-place search on index / category pages
  var grid = document.getElementById('grid');
  var q = document.getElementById('q');
  var chips = document.querySelectorAll('.chip');
  if (grid) {
    var cat = 'الكل';
    function apply() {
      var t = (q && q.value || '').trim().toLowerCase();
      var n = 0;
      grid.querySelectorAll('.card').forEach(function (c) {
        var okC = cat === 'الكل' || c.dataset.cat === cat;
        var okT = !t || (c.dataset.name || '').toLowerCase().indexOf(t) > -1;
        var show = okC && okT;
        c.style.display = show ? '' : 'none';
        if (show) n++;
      });
      var e = document.getElementById('empty');
      if (e) e.style.display = n ? 'none' : 'block';
    }
    if (q) q.addEventListener('input', apply);
    chips.forEach(function (ch) {
      ch.addEventListener('click', function () {
        chips.forEach(function (x) { x.classList.remove('on'); });
        ch.classList.add('on');
        cat = ch.dataset.cat;
        apply();
      });
    });
  }

  // search page: fuzzy-ish match over the keyword index
  var res = document.getElementById('sresults');
  if (res) {
    var qs = document.getElementById('qs');
    var count = document.getElementById('scount');
    var data = null;
    function norm(s) {
      return (s || '').toLowerCase()
        .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
        .replace(/[ًٌٍَُِّْ]/g, '').replace(/\s+/g, ' ').trim();
    }
    function render(list, term) {
      res.innerHTML = list.slice(0, 60).map(function (g) {
        var r = g.r ? ' · ★ ' + g.r : '';
        return '<a class="card" href="/g/' + g.s + '.html"><div class="thumb"><img src="' + g.t +
          '" alt="" loading="lazy"></div><h3>' + g.n + '</h3><p>' + g.c + r + '</p>' +
          '<div class="tagline"><span class="tag">' + g.z + '</span></div></a>';
      }).join('');
      count.textContent = term ? (list.length + ' نتيجة') : '';
    }
    function run(term) {
      if (!data) return;
      var t = norm(term);
      if (!t) { render(data.slice(0, 40), ''); return; }
      var words = t.split(' ').filter(Boolean);
      var scored = [];
      data.forEach(function (g) {
        var hay = norm(g.n + ' ' + g.c + ' ' + g.k);
        var score = 0;
        words.forEach(function (w) {
          if (norm(g.n).indexOf(w) > -1) score += 6;
          if (hay.indexOf(w) > -1) score += 2;
        });
        if (score > 0) scored.push([score, g]);
      });
      scored.sort(function (a, b) { return b[0] - a[0]; });
      render(scored.map(function (x) { return x[1]; }), term);
    }
    fetch('/newmode/data/search.json').then(function (r) { return r.json(); }).then(function (d) {
      data = d;
      var m = location.search.match(/[?&]q=([^&]*)/);
      var term = m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
      if (qs) qs.value = term;
      run(term);
    });
    if (qs) qs.addEventListener('input', function () { run(qs.value); });
  }

  // in-page downloads: no new tab, no navigation
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest ? ev.target.closest('a.dl') : null;
    if (!a) return;
    ev.preventDefault();
    var url = a.getAttribute('href');
    var label = a.textContent;
    a.textContent = 'بينزل…';
    fetch(url, { mode: 'cors' }).then(function (r) {
      if (!r.ok) throw new Error('bad');
      return r.blob();
    }).then(function (blob) {
      var u = URL.createObjectURL(blob);
      var tmp = document.createElement('a');
      tmp.href = u;
      tmp.download = (url.split('/').pop() || 'download.apk');
      document.body.appendChild(tmp);
      tmp.click();
      setTimeout(function () { URL.revokeObjectURL(u); tmp.remove(); }, 4000);
      a.textContent = label;
    }).catch(function () {
      // cross-origin without CORS: let the attachment response download in place
      var tmp = document.createElement('a');
      tmp.href = url;
      tmp.download = '';
      document.body.appendChild(tmp);
      tmp.click();
      tmp.remove();
      a.textContent = label;
    });
  });
})();
