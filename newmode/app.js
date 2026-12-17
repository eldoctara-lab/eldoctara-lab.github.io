(function(){
  var q=document.getElementById('q'), grid=document.getElementById('grid'), chips=document.querySelectorAll('.chip');
  if(!grid) return;
  var cat='الكل';
  function apply(){
    var t=(q&&q.value||'').trim().toLowerCase(), n=0;
    grid.querySelectorAll('.card').forEach(function(c){
      var okC = cat==='الكل' || c.dataset.cat===cat;
      var okT = !t || (c.dataset.name||'').toLowerCase().indexOf(t)>-1 || (c.dataset.tag||'').toLowerCase().indexOf(t)>-1;
      var show = okC&&okT; c.style.display = show?'':'none'; if(show) n++;
    });
    var e=document.getElementById('empty'); if(e) e.style.display=n?'none':'block';
  }
  if(q) q.addEventListener('input', apply);
  chips.forEach(function(ch){ ch.addEventListener('click', function(){
    chips.forEach(function(x){x.classList.remove('on')}); ch.classList.add('on'); cat=ch.dataset.cat; apply();
    if(history.replaceState) history.replaceState(null,'',cat==='الكل'?'/':'/?cat='+encodeURIComponent(cat));
  });});
  var m=location.search.match(/cat=([^&]+)/);
  if(m){ var c=decodeURIComponent(m[1]); chips.forEach(function(x){ if(x.dataset.cat===c){x.classList.add('on')} else {x.classList.remove('on')} }); cat=c; apply(); }
})();
