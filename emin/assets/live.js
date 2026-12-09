(function(){
  var sel='nav,nav .navplus span,.iconbtn';
  document.addEventListener('pointermove',function(e){
    document.querySelectorAll(sel).forEach(function(el){
      var r=el.getBoundingClientRect();
      if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){
        el.style.setProperty('--mx',((e.clientX-r.left)/r.width*100).toFixed(1)+'%');
        el.style.setProperty('--my',((e.clientY-r.top)/r.height*100).toFixed(1)+'%');
      }
    });
  },{passive:true});
  document.addEventListener('pointerdown',function(e){
    var el=e.target.closest&&e.target.closest('nav .navplus span,.iconbtn,nav button');
    if(el){el.classList.add('mf-press');}
  });
  document.addEventListener('pointerup',function(){
    document.querySelectorAll('.mf-press').forEach(function(el){el.classList.remove('mf-press');});
  });
})();
