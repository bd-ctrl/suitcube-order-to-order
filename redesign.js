/* SUITCUBE — "Atelier" redesign layer.
   Builds the new shell around the existing form. It only calls the page's own
   functions (goNext, goBack, goTo, selG, buildReceipt, saveDraft...) and never
   changes field ids or submitted values. */
(function(){
  'use strict';

  /* Trying the page on this computer must never write to the real order sheet
     or query real customers. Does nothing on the live site. */
  if(location.hostname==='localhost'||location.hostname==='127.0.0.1'){
    var realFetch=window.fetch.bind(window);
    window.fetch=function(u,o){
      var url=String(u&&u.url||u), post=o&&String(o.method||'').toUpperCase()==='POST';
      if(url.indexOf('script.google.com')>=0&&post){
        console.info('[local trial] order not sent');
        return Promise.resolve(new Response('{"ok":true}',{status:200,headers:{'Content-Type':'application/json'}}));
      }
      if(url.indexOf('suitcube-o2o-proxy')>=0){
        return Promise.resolve(new Response('{"contact":null,"orders":[],"text":"{}"}',{status:200,headers:{'Content-Type':'application/json'}}));
      }
      return realFetch(u,o);
    };
  }
  var $ = function(s,r){return (r||document).querySelector(s)};
  var $$ = function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
  var el = function(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e};

  var STEPS = ['ข้อมูลลูกค้า','วัดตัว','ออกแบบ','สรุปรายการ'];
  var DET = ['suit','trouser','vest','shirt'];
  var BASE = {suit:'presets/db_suit.jpg',vest:'presets/sb_vest_notch.jpg'};
  /* Tailoring Type picker: garment photos (black suit/trousers/vest, white shirt; trousers and shirt are AI-generated). */
  var TYPE_IMG = {suit:'presets/type/suit.jpg',trouser:'presets/type/trouser.jpg',vest:'presets/type/vest.jpg',shirt:'presets/type/shirt.jpg'};
  var sub = 'measure';

  function currentStep(){
    if(S.page===1) return 1;
    if(S.page===3) return 4;
    return sub==='measure'?2:3;
  }
  function baseImg(type){
    if(BASE[type]) return BASE[type];
    if(typeof TYPE_IMG!=='undefined'&&TYPE_IMG[type]) return TYPE_IMG[type];   // trousers / shirt: photo, not the line drawing
    var m = /src="([^"]+)"/.exec((GSVG&&GSVG[type])||'');
    return m?m[1]:'';
  }

  /* ── Shell ─────────────────────────────────────────── */
  function buildTop(){
    var top = el('header','sc-top');
    top.innerHTML =
      '<div class="sc-logo" aria-label="Suitcube">SUIT<span>CUBE</span></div>'+
      '<nav class="sc-nav" aria-label="ขั้นตอน">'+STEPS.map(function(t,i){
        return '<button type="button" data-step="'+(i+1)+'"><b>0'+(i+1)+'</b><span>'+t+'</span></button>';
      }).join('')+'</nav>'+
      '<div class="sc-chip"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l1 13H5L6 8z"/><path d="M9 8V6a3 3 0 016 0v2"/></svg><span id="scChip">ออเดอร์ใหม่</span></div>';
    $('.app').prepend(top);
    top.addEventListener('click',function(e){
      var b = e.target.closest('button[data-step]'); if(!b) return;
      var target = +b.dataset.step, cur = currentStep();
      if(target<cur){ while(currentStep()>target) goBack(); }
      else if(target===cur+1){ goNext(); }
      else if(target>cur){ while(currentStep()<target){ var before=currentStep(); goNext(); if(currentStep()===before) break; } }
    });
  }

  function buildBar(){
    var ftr = $('.ftr'), btns = $('#ftrBtns');
    var left = el('div','sc-bar-left');
    var heart = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 5.6a5.5 5.5 0 00-7.8 0L12 6.7l-1-1.1a5.5 5.5 0 00-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 000-7.8z"/></svg>';
    var save = $('.draft-save-btn'), view = $('.draft-view-btn'), panel = $('#draftPanel');
    var draftCard = save.closest('.card');
    draftCard.classList.add('sc-draft-card');
    save.innerHTML = heart+'บันทึกฉบับร่าง';
    left.append(save,view,panel);
    ftr.insertBefore(left,ftr.firstChild);

    var pager = el('div','sc-pager');
    pager.setAttribute('aria-hidden','true');
    pager.innerHTML = '<span id="scPagerNow">01</span><i></i><i></i><i></i><i></i><span>04</span>';
    ftr.insertBefore(pager,btns);

    var back = $('#ftrBack'), next = $('#ftrNext');
    back.insertAdjacentHTML('beforeend','<span>ย้อนกลับ</span>');
    next.innerHTML = '<span id="scNextLbl">ถัดไป</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg>';
    var submit = $('.submit-btn');
    submit.textContent = 'บันทึกรายการ';
    btns.appendChild(submit);
  }

  /* ── Step 1 ────────────────────────────────────────── */
  function buildCustomer(){
    var pg = $('#pg1'), cards = $$('#pg1 > .card');
    ['sc-a-cust','sc-a-mem','sc-a-hist','sc-a-type'].forEach(function(c,i){ cards[i].classList.add(c); });
    var hero = el('div','sc-a-hero');
    hero.innerHTML = '<h2 class="sc-title" id="scTypeTitle">เลือกประเภทการสั่งตัด</h2>'+
      '<img class="sc-type-img empty" id="scTypeImg" src="'+TYPE_IMG.suit+'" alt=""><div class="sc-type-cap" id="scTypeCap">เลือกจากรายการด้านขวา</div>';
    pg.appendChild(hero);
    $$('.gtype').forEach(function(g){
      var img = $('img',g), disc = el('div','sc-disc'), inner = el('span');
      var photo = TYPE_IMG[g.dataset.type];
      if(img&&photo){ img.src = photo; img.alt = GLBL[g.dataset.type]||''; g.classList.add('sc-type-photo'); }
      inner.appendChild(img); disc.appendChild(inner); g.insertBefore(disc,g.firstChild);
    });
  }
  function syncCustomer(){
    var t = S.gtype, img = $('#scTypeImg'); if(!img) return;
    if(!t) return;
    var src = TYPE_IMG[t]||baseImg(t);
    if(img.getAttribute('src')!==src){ img.src = src; }
    img.classList.remove('empty');
    img.classList.toggle('contain',!!TYPE_IMG[t]||!BASE[t]);
    img.alt = GLBL[t]||'';
    $('#scTypeTitle').textContent = GLBL[t]||'';
    $('#scTypeCap').textContent = 'สั่งตัดใหม่';
  }

  function scConfirm(title,body,yes,onYes){
    var d=document.createElement('dialog');d.className='sc-dialog';
    d.innerHTML='<h3></h3><p></p><div class="sc-dlg-btns"><button type="button" class="sc-dlg-no">ยกเลิก</button><button type="button" class="sc-dlg-yes"></button></div>';
    d.querySelector('h3').textContent=title;d.querySelector('p').textContent=body;d.querySelector('.sc-dlg-yes').textContent=yes;
    d.querySelector('.sc-dlg-no').onclick=function(){d.close()};
    d.querySelector('.sc-dlg-yes').onclick=function(){d.close();onYes()};
    d.addEventListener('click',function(e){if(e.target===d)d.close()});     /* tap outside = cancel */
    d.addEventListener('close',function(){d.remove()});
    document.body.appendChild(d);d.showModal();d.querySelector('.sc-dlg-no').focus();  /* safe default */
  }

  /* ── Step 2: measurement cards (black = empty, grey = filled) ── */
  function syncMeasure(){
    $$('#measContent .mf').forEach(function(card){
      var inp=$('.mf-inp',card), v=parseFloat(inp&&inp.value);
      card.classList.toggle('sc-filled',!isNaN(v)&&v>0);
    });
    var hasDia=$('#measContent img:not(.sc-broken)'), btn=$('#scDiaBtn');
    if(btn){
      btn.style.display=hasDia?'':'none';
      btn.textContent=document.body.classList.contains('sc-show-dia')?'ซ่อนรูปจุดวัด':'ดูรูปจุดวัด';
    }
  }
  function buildMeasure(){
    var meas=$('.sc-meas'), wrap=$('#bodySelectWrap'), row=$('.sc-meas .voice-row');
    var btn=el('button','vbtn upload'); btn.type='button'; btn.id='scDiaBtn';
    btn.addEventListener('click',function(){ document.body.classList.toggle('sc-show-dia'); syncMeasure(); });
    row.insertBefore(btn,row.firstChild);
    var card=el('div','card sc-body-card');
    meas.after(card); card.appendChild(wrap);
    /* Body-shape tiles: side-view photos (AI-generated) instead of the line drawings */
    var BODY_IMG={'ผอมบาง':'slim','หุ่นปกติ':'normal','มีหน้าท้อง':'belly','รูปร่างใหญ่':'large'};
    $$('#bodyPickGrid .body-pick').forEach(function(b){ var f=BODY_IMG[b.dataset.v], im=$('img',b); if(f&&im){ im.src='presets/body/'+f+'.jpg'; im.alt=b.dataset.v; } });
    document.addEventListener('input',function(e){ if(e.target&&e.target.classList&&e.target.classList.contains('mf-inp')) syncMeasure(); });
    document.addEventListener('click',function(e){
      var c=e.target.closest&&e.target.closest('#measContent .mf');
      if(c&&!e.target.classList.contains('mf-inp')) $('.mf-inp',c).focus();
    });
    /* Original used the browser's confirm(), which embedded views can block. */
    window.clearMeasurements=function(){
      var inputs=$$('#measContent .mf-inp'), n=inputs.filter(function(i){return (i.value||'').trim()!==''}).length;
      var status=$('#vstatus'), say=function(m){ status.textContent=m; setTimeout(function(){status.textContent=''},2500); };
      if(!n){ say('ยังไม่มีข้อมูลให้ลบ'); return; }
      scConfirm('ยืนยันลบข้อมูลใช่ไหม','ค่าการวัดที่กรอกไว้ '+n+' ค่าจะถูกลบ และเรียกคืนไม่ได้','ยืนยันลบ',function(){
        inputs.forEach(function(i){ i.value=''; i.classList.remove('filled'); });
        syncMeasure(); say('ลบเรียบร้อย');
      });
    };
    ['parseSpeech','selG'].forEach(function(name){
      var fn=window[name]; if(typeof fn!=='function') return;
      window[name]=function(){ var r=fn.apply(this,arguments); syncMeasure(); return r; };
    });
  }

  /* ── Step 3 ────────────────────────────────────────── */
  function wrapDiscs(root){
    $$('.collar-pick,.vent-pick,.emb-pos-item,.bstyle',root).forEach(function(p){
      if($('.sc-disc',p)) return;
      var disc = el('div','sc-disc'), inner = el('span');
      var media = $('.bstyle-icon',p)||$('img',p);
      if(media) inner.appendChild(media);
      disc.appendChild(inner); p.insertBefore(disc,p.firstChild);
    });
  }
  function buildDesign(){
    DET.forEach(function(type){
      var det = $('#det-'+type); if(!det) return;
      var layout = $('.suit-layout',det);
      var hero = el('div','sc-hero');
      hero.innerHTML = '<div class="sc-eyebrow" data-count></div><h2 class="sc-title" data-title></h2>'+
        '<div class="sc-hero-frame"><img data-img alt=""><div class="sc-3d-host" data-host hidden></div>'+
        ((type==='suit'||type==='vest')?'<button type="button" class="sc-3d-toggle" data-toggle hidden>ดูรูปถ่าย</button>':'')+'</div>'+
        '<div class="sc-hero-cap" data-cap></div><div data-panel></div>';
      if(type==='suit'||type==='vest') setup3D(type,hero);
      var presets = $('.preset-section',det) || (function(){
        var row = $('.preset-row',det); return row?row.parentElement:null;
      })();
      layout.insertBefore(hero,layout.children[1]);
      if(presets){ presets.classList.add('sc-presets'); layout.insertBefore(presets,hero.nextSibling); }
      wrapDiscs(det);
      /* Suit fit (standard / relaxed): a quiet text link beside the section title with a small menu.
         It drives the page's own pills (#d_suitFit), so saving and the summary are unchanged. */
      var fit=$('#d_suitFit',det);
      if(fit){
        var fx=el('div','sc-fitx');
        fx.innerHTML='<button type="button" class="sc-fitx-btn" aria-haspopup="listbox" aria-expanded="false">\u0e17\u0e23\u0e07 <b></b>'+
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg></button>'+
          '<div class="sc-fitx-menu" role="listbox" hidden></div>';
        var fb=$('.sc-fitx-btn',fx), fm=$('.sc-fitx-menu',fx);
        var fitSync=function(){
          var s=$('.pill.sel',fit); $('b',fb).textContent=s?s.dataset.v:'\u0e40\u0e25\u0e37\u0e2d\u0e01';
          fm.innerHTML=$$('.pill',fit).map(function(p){var on=p.classList.contains('sel');
            return '<button type="button" role="option" aria-selected="'+on+'" data-v="'+p.dataset.v+'"'+(on?' class="on"':'')+'>'+p.dataset.v+
              (on?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>':'')+'</button>';}).join('');
        };
        var fitOpen=function(o){ fm.hidden=!o; fb.setAttribute('aria-expanded',o); if(o) fitSync(); };
        fb.addEventListener('click',function(e){ e.stopPropagation(); fitOpen(fm.hidden); });
        fm.addEventListener('click',function(e){ var b=e.target.closest('[data-v]'); if(!b) return; e.stopPropagation();
          var p=$$('.pill',fit).find(function(x){return x.dataset.v===b.dataset.v}); if(p) p.click(); fitSync(); fitOpen(false); });
        document.addEventListener('click',function(){ if(!fm.hidden) fitOpen(false); });
        fit.addEventListener('click',function(){ setTimeout(fitSync); });
        hero.appendChild(fx); fitSync(); window.__scFitSync=function(){ if(fm.hidden) fitSync(); };
      }
      /* Sections the shop does not use on the tablet: fit (moved above) and shoulder slope */
      if(type==='suit') ['fit','shoulder'].forEach(function(k){
        var n=$$('.suit-nav-item',det).find(function(x){return (x.getAttribute('onclick')||'').indexOf("'"+k+"'")>=0});
        if(n) n.classList.add('sc-hide');
        var p=$('#sp-'+k,det); if(p) p.classList.add('sc-hide');
      });
      var act=$('.suit-panel.active',det);
      if(!act||act.classList.contains('sc-hide')){ var first=firstNav(det); if(first) first.click(); }
    });
  }
  /* ── 360° viewer wiring ────────────────────────────── */
  var views = {}, photoMode = {};
  function selV(q,root){ var n=$(q,root); return n?n.dataset.v:''; }
  function readConfig(type,det){
    if(type==='vest') return {collar:selV('#d_vCollar .sel',det)};
    return {collar:selV('#d_collar .sel',det),button:selV('#bstyleGrid .sel',det),
      sidePocket:selV('#d_sidePocket .sel',det),vent:selV('#d_backVent .sel',det),chest:selV('#d_chestPocket .sel',det)};
  }
  function presetId(det){ var c=$('.preset-card.sel',det); return c?c.dataset.pid:null; }
  function setup3D(type,hero){
    if(!window.Sc360||!Sc360.supported()) return;   // no WebGL: the photo stays
    var host=$('[data-host]',hero), img=$('[data-img]',hero), toggle=$('[data-toggle]',hero), panel=$('[data-panel]',hero);
    host.hidden=false; img.style.display='none';
    Sc360.mount(host,panel,type).then(function(v){
      views[type]=v; toggle.hidden=!!v.isPhoto;
      toggle.addEventListener('click',function(){
        var photo=photoMode[type]=!photoMode[type];
        host.hidden=photo; img.style.display=photo?'':'none';
        toggle.textContent=photo?'ดูแบบ 360°':'ดูรูปถ่าย';
        if(!photo) v.resize();
        sync();
      });
      queue();
    }).catch(function(){ host.hidden=true; img.style.display=''; queue(); });  // CDN blocked: fall back to photo
  }
  function selectedLabel(panel){
    return $$('.sel[data-v]',panel).filter(function(n){return n.offsetParent!==null||n.closest('svg')})
      .map(function(n){return n.dataset.v}).join(' · ');
  }
  function firstNav(det){ return $('.suit-nav-item:not(.sc-hide)',det); }
  function syncDesign(){
    var type = S.gtype, det = type&&$('#det-'+type); if(!det) return;
    // old switchSuitPanel clears other garments' panels: make sure one stays open.
    var panel = $('.suit-panel.active',det);
    if(!panel||panel.classList.contains('sc-hide')){ var first=firstNav(det); if(first){ first.click(); panel=$('.suit-panel.active',det); } }
    var hero = $('.sc-hero',det); if(!hero||!panel) return;
    var navs = $$('.suit-nav-item:not(.sc-hide)',det), idx = navs.findIndex(function(n){return n.classList.contains('active')});
    if(idx<0){ idx = $$('.suit-panel',det).indexOf(panel); }
    navs.forEach(function(n,i){ n.setAttribute('aria-current',i===idx?'true':'false'); });
    var hd = $('.suit-panel-hd',panel);
    $('[data-title]',hero).textContent = 'เลือก'+(hd?hd.textContent.trim():'');
    $('[data-count]',hero).textContent = pad(idx+1)+' / '+pad(navs.length);
    $('[data-cap]',hero).textContent = selectedLabel(panel);

    var v3 = views[type];
    if(v3){ v3.setConfig(readConfig(type,det),presetId(det)); if(!photoMode[type]) return; }
    var pick = $$('.sel img',panel).filter(function(i){return !i.classList.contains('sc-broken')})[0];
    var prv = $('#presetPreview'+(type==='suit'?'Suit':'Vest')+'Img');
    var preset = (type==='suit'||type==='vest')&&prv&&prv.parentElement.style.display==='block'?prv.getAttribute('src'):'';
    var src = pick?pick.getAttribute('src'):(preset||baseImg(type));
    var img = $('[data-img]',hero);
    if(img.getAttribute('src')!==src){ img.setAttribute('src',src); restart(img); }
    img.classList.toggle('is-diagram',!!pick||!BASE[type]);
    img.alt = $('[data-cap]',hero).textContent||GLBL[type]||'';
  }
  function restart(n){ n.style.animation='none'; void n.offsetWidth; n.style.animation=''; }
  function pad(n){return (n<10?'0':'')+n}

  /* ── Step 4 ────────────────────────────────────────── */
  function decorateReceipt(){
    var head = $('.receipt-header'); if(!head||$('.sc-rc-title',head)) return;
    var type = S.gtype, v = function(id){return ((document.getElementById(id)||{}).value||'').trim()};
    var sub = $('.receipt-sub',head);
    var title = el('div','sc-rc-title'); title.textContent = GLBL[type]||'ใบรับงานสั่งตัด';
    var name = el('div','sc-rc-name'); name.textContent = v('f_name')||'ไม่ระบุชื่อลูกค้า';
    var img = el('img','sc-rc-img');
    var prv = $('#presetPreview'+(type==='suit'?'Suit':'Vest')+'Img');
    var preset = prv&&prv.parentElement.style.display==='block'?prv.getAttribute('src'):'';
    img.src = preset||baseImg(type); img.alt = title.textContent;
    if(!BASE[type]&&!preset) img.classList.add('is-diagram');
    sub.after(title,name,img);
  }

  /* Tablet landscape keeps the left arc menu (ref: Material / Colors / Logo / Text) */
  var NAV_ARC_Q='(min-width:900px) and (max-width:1180px) and (orientation:landscape),(min-width:900px) and (max-width:1400px) and (pointer:coarse) and (orientation:landscape)';
  /* ── Arc geometry ──────────────────────────────────── */
  function noArcs(){ return window.innerWidth<1024||matchMedia('(max-width:1180px),(max-width:1400px) and (pointer:coarse)').matches; }
  function arcify(box,side,opts){
    var old = $(':scope > svg.sc-arc',box); if(old) old.remove();
    var items = Array.prototype.filter.call(box.children,function(c){return c.tagName!=='svg'&&c.tagName!=='SVG'&&!c.classList.contains('sc-hide')});
    items.forEach(function(i){i.style.removeProperty('--arc')});
    box.style.removeProperty('--arcmax');
    if((noArcs()&&!opts.force)||!box.offsetHeight||items.length<2) return;
    var H = box.clientHeight, W = box.clientWidth, cy = H/2;
    var R = Math.max(H*(opts.k||1), opts.min||320);
    var reach = Math.max(cy+opts.over,1);
    var dx = function(y){ var a=Math.min(Math.abs(y),R-1); return R-Math.sqrt(R*R-a*a); };
    var maxDx = Math.max.apply(null,items.map(function(it){return dx(it.offsetTop+it.offsetHeight/2-cy)}));
    if(side==='left'){ box.style.setProperty('--arcmax',maxDx+'px'); W = box.clientWidth; }
    items.forEach(function(it){
      var d = dx(it.offsetTop+it.offsetHeight/2-cy);
      it.style.setProperty('--arc',(side==='left'?d:maxDx-d).toFixed(1)+'px');
    });
    var x0 = side==='left' ? W-opts.d/2 : maxDx+opts.d/2, pts=[];
    for(var y=-reach;y<=reach;y+=8){
      var x = side==='left' ? x0+dx(y) : x0-dx(y);
      pts.push((pts.length?'L':'M')+x.toFixed(1)+' '+(cy+y).toFixed(1));
    }
    var svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('class','sc-arc'); svg.setAttribute('aria-hidden','true');
    var p = document.createElementNS('http://www.w3.org/2000/svg','path');
    p.setAttribute('d',pts.join(' ')); svg.appendChild(p);
    box.insertBefore(svg,box.firstChild);
  }
  function refreshArcs(){
    if(S.page===1){
      var g=$('#gtypeGrid1'); if(g) arcify(g,'right',{d:104,over:32,k:1.15,min:380});
    }
    if(S.page===2&&sub==='design'&&S.gtype){
      var det=$('#det-'+S.gtype); if(!det) return;
      var nav=$('.suit-nav',det); if(nav) var fNav=matchMedia(NAV_ARC_Q).matches; arcify(nav,'left',{d:34,over:fNav?6:32,k:1.2,min:520,force:fNav});
      $$('.suit-panel.active :is(.collar-pick-grid,.vent-pick-grid,.emb-pos-grid,.bstyle-grid)',det).forEach(function(b){
        arcify(b,'right',{d:76,over:4,k:1.3,min:320});
      });
    }
  }

  /* ── Master sync ───────────────────────────────────── */
  var lastStep = 1;
  function animateStep(step){
    if(step===lastStep) return;
    var host = step===1?$('#pg1'):step===2?$('.sc-meas'):step===3?(S.gtype&&$('#det-'+S.gtype)):$('#pg3');
    document.body.style.setProperty('--sc-dir',step>lastStep?'1':'-1');
    lastStep = step;
    if(!host) return;
    host.classList.remove('sc-enter'); void host.offsetWidth; host.classList.add('sc-enter');
    setTimeout(function(){ host.classList.remove('sc-enter'); },700);
  }
  function followNav(){
    if(window.innerWidth>1400) return;
    var det=S.gtype&&$('#det-'+S.gtype), a=det&&$('.suit-nav-item.active',det), nav=a&&a.parentElement;
    if(nav&&nav.scrollWidth>nav.clientWidth&&nav._last!==a){
      nav._last=a;
      nav.scrollTo({left:a.offsetLeft-nav.clientWidth/2+a.offsetWidth/2,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
    }
  }
  function sync(){
    var step = currentStep(), body = document.body;
    animateStep(step);
    body.dataset.step = step; body.dataset.sub = sub;
    $$('.sc-nav button').forEach(function(b){
      var n = +b.dataset.step;
      if(n===step) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current');
      b.classList.toggle('done',n<step);
    });
    var now = $('#scPagerNow'); if(now) now.textContent = pad(step);
    $$('.sc-pager i').forEach(function(i,k){ i.classList.toggle('on',k<step); });
    var lbl = $('#scNextLbl'); if(lbl) lbl.textContent = step===3?'สรุปรายการ':(step===2?'ออกแบบ':'ถัดไป');
    var chip = $('#scChip');
    if(chip){
      var nm = (($('#f_nickname')||{}).value||($('#f_name')||{}).value||'').trim();
      var t = GLBL[S.gtype]||'';
      chip.textContent = [nm,t].filter(Boolean).join(' · ')||'ออเดอร์ใหม่';
    }
    if(typeof refreshAllNavDone==='function') refreshAllNavDone();
    syncCustomer(); syncMeasure(); syncDesign(); refreshArcs(); followNav(); knockoutAll(); if(window.__scFitSync) window.__scFitSync();
  }

  /* ── Garment photos without their white studio backdrop ──
     Near-white pixels connected to the image border become a black veil as dark as the photo's own
     shading (looks like multiply on any light background, so the soft floor shadow stays).
     White inside the garment (lining, pocket square) is not connected to the border and stays. */
  var KO = {};
  function knockout(img){
    var src = img.getAttribute('src')||'';
    if(!src||/^data:/.test(src)||img.dataset.koFrom===src) return;
    if(KO[src]){ if(KO[src]!=='busy'){ img.dataset.koFrom=KO[src].from; img.src=KO[src].url; } return; }
    if(!img.complete||!img.naturalWidth){ img.addEventListener('load',function(){ knockout(img); },{once:true}); return; }
    KO[src]='busy';
    try{
      var w=img.naturalWidth, h=img.naturalHeight, c=document.createElement('canvas'); c.width=w; c.height=h;
      var x=c.getContext('2d'); x.drawImage(img,0,0);
      var d=x.getImageData(0,0,w,h), p=d.data, bg=new Uint8Array(w*h), st=[], i, k;
      var pale=function(k){ var j=k*4; return Math.min(p[j],p[j+1],p[j+2])>212; };
      for(i=0;i<w;i++){ st.push(i, (h-1)*w+i); } for(i=0;i<h;i++){ st.push(i*w, i*w+w-1); }
      while(st.length){ k=st.pop(); if(bg[k]||!pale(k)) continue; bg[k]=1;
        var cx=k%w; if(cx>0) st.push(k-1); if(cx<w-1) st.push(k+1); if(k>=w) st.push(k-w); if(k<w*(h-1)) st.push(k+w); }
      for(k=0;k<w*h;k++){ if(!bg[k]) continue; i=k*4;
        var a=255-(.3*p[i]+.59*p[i+1]+.11*p[i+2]); p[i]=p[i+1]=p[i+2]=0; p[i+3]=a<3?0:a; }
      x.putImageData(d,0,0);
      KO[src]={url:c.toDataURL('image/png'),from:''};
      KO[src].from=KO[src].url;
      img.dataset.koFrom=KO[src].url; img.src=KO[src].url;
    }catch(e){ delete KO[src]; img.dataset.koFrom=src; }
  }
  /* ── Option photos follow the chosen preset's fabric colour ──
     The photos are a navy suit; for another preset each one is re-dyed in the browser: the garment keeps
     the photo's own light and shade, only the colour changes (same idea as the main viewer). */
  var PRESET_HEX={sb_suit:'#212123',grey_sb_women:'#b2aeaa',beige_db_women:'#cda995',pink_db_women:'#f8bddb',
                  sb_vest_notch:'#69625c',db_vest_peak:'#8a8a8a'};   // db_suit is navy already: original photos
  var TINT={};
  function tintSrc(base,hex,cb,clear){
    var key=base+hex+(clear?'|clear':''); if(TINT[key]){ if(TINT[key]!=='busy') cb(TINT[key]); return; }
    TINT[key]='busy';
    var im=new Image(); im.onload=function(){
      try{
        var w=im.naturalWidth,h=im.naturalHeight,c=document.createElement('canvas'); c.width=w; c.height=h;
        var x=c.getContext('2d'); x.drawImage(im,0,0); var d=x.getImageData(0,0,w,h), p=d.data, bg=new Uint8Array(w*h), st=[], i, k;
        var pale=function(k){ var j=k*4; return Math.min(p[j],p[j+1],p[j+2])>212; };
        for(i=0;i<w;i++){ st.push(i,(h-1)*w+i); } for(i=0;i<h;i++){ st.push(i*w,i*w+w-1); }
        while(st.length){ k=st.pop(); if(bg[k]||!pale(k)) continue; bg[k]=1; var cx=k%w;
          if(cx>0) st.push(k-1); if(cx<w-1) st.push(k+1); if(k>=w) st.push(k-w); if(k<w*(h-1)) st.push(k+w); }
        var sum=0,n=0; for(k=0;k<w*h;k++){ if(bg[k]) continue; i=k*4; sum+=.3*p[i]+.59*p[i+1]+.11*p[i+2]; n++; }
        var ref=Math.max(1,sum/Math.max(1,n)), v=parseInt((hex||'#000000').slice(1),16), T=[v>>16,(v>>8)&255,v&255];
        for(k=0;k<w*h;k++){ i=k*4;
          if(bg[k]){   // backdrop: kept white, or for the big picture a see-through veil as dark as the photo's shade
            if(clear){ var a=255-(.3*p[i]+.59*p[i+1]+.11*p[i+2]); p[i]=p[i+1]=p[i+2]=0; p[i+3]=a<3?0:a; }
            continue; }
          if(!hex) continue;
          var f=Math.min(2.4,Math.pow(Math.max(1,.3*p[i]+.59*p[i+1]+.11*p[i+2])/ref,.8));
          p[i]=Math.min(255,T[0]*f); p[i+1]=Math.min(255,T[1]*f); p[i+2]=Math.min(255,T[2]*f); }
        x.putImageData(d,0,0); TINT[key]=clear?c.toDataURL('image/png'):c.toDataURL('image/jpeg',.88); cb(TINT[key]);
      }catch(e){ delete TINT[key]; }
    }; im.src=base;
  }
  /* With no preset picked, the big picture shows the viewer's default garment, so options take its colour */
  var DEFAULT_PRESET={suit:'db_suit',vest:'sb_vest_notch'};
  function garmentHex(type,det){ return PRESET_HEX[presetId(det)||DEFAULT_PRESET[type]]||''; }

  /* ── The big picture follows the option the person picks ──
     Once someone taps an option photo in a section (collar, buttons, vent…), the big picture shows that option,
     in the garment's colour, until they pick a preset again. Presets fill every section themselves,
     so options set by a preset do not replace the preset's real photo. */
  var picked={};   // type -> {panelId:true}
  document.addEventListener('click',function(e){
    var item=e.target.closest&&e.target.closest('[data-v]'); if(!item||!item.querySelector('img.sc-opt-photo')) return;
    var det=item.closest('[id^="det-"]'), panel=item.closest('.suit-panel'); if(!det||!panel) return;
    var t=det.id.slice(4); (picked[t]=picked[t]||{})[panel.id]=true; queue();
  },true);
  document.addEventListener('click',function(e){
    var card=e.target.closest&&e.target.closest('.preset-card'); if(!card) return;
    var det=card.closest('[id^="det-"]'); if(det){ picked[det.id.slice(4)]={}; queue(); }
  },true);
  function heroFollow(){
    DET.forEach(function(type){
      var det=$('#det-'+type); if(!det) return;
      var frame=$('.sc-hero-frame',det); if(!frame) return;
      var panel=$('.suit-panel.active',det);
      var sel=panel&&(picked[type]||{})[panel.id]&&$('.sel img.sc-opt-photo, img.sc-opt-photo.sel',panel);
      var ov=$('.sc-hero-opt',frame);
      if(!sel){ frame.classList.remove('sc-opt-on'); return; }
      if(!ov){ ov=el('img','sc-hero-opt'); ov.alt=''; frame.appendChild(ov); }
      var base=sel.dataset.scBase||sel.getAttribute('src'), hex=garmentHex(type,det), want=base+'|'+hex;
      frame.classList.add('sc-opt-on');
      if(ov.dataset.want===want) return; ov.dataset.want=want;
      tintSrc(base,hex,function(url){ if(ov.dataset.want===want) ov.src=url; },true);
    });
  }
  function tintOptions(){
    DET.forEach(function(type){
      var det=$('#det-'+type); if(!det) return;
      var hex=garmentHex(type,det);
      $$('img.sc-opt-photo',det).forEach(function(img){
        var base=img.dataset.scBase||img.getAttribute('src')||''; if(!/presets\/opt\//.test(base)) return;
        img.dataset.scBase=base;
        if(img.dataset.scHex===hex) return; img.dataset.scHex=hex;
        if(!hex){ img.src=base; return; }
        tintSrc(base,hex,function(url){ if(img.dataset.scHex===hex) img.src=url; });
      });
    });
  }
  function knockoutAll(){
    tintOptions(); heroFollow();
    $$('.preset-card img,.sc-rc-img:not(.is-diagram),.sc-hero-frame img[data-img]:not([src*="shirt"])').forEach(knockout);
  }
  var queued = false;
  function queue(){ if(queued) return; queued=true; requestAnimationFrame(function(){queued=false;sync();}); }

  /* ── Flow: page 2 is shown as two steps ────────────── */
  function wrapFlow(){
    var goNext0=window.goNext, goBack0=window.goBack, goTo0=window.goTo, build0=window.buildReceipt, selG0=window.selG;
    window.goNext = function(){
      if(S.page===2&&sub==='measure'){ sub='design'; window.scrollTo(0,0); sync(); return; }
      goNext0(); sync();
    };
    window.goBack = function(){
      if(S.page===2&&sub==='design'){ sub='measure'; window.scrollTo(0,0); sync(); return; }
      goBack0(); sync();
    };
    window.goTo = function(n){
      var from=S.page;
      goTo0(n);
      if(n===2) sub = from===3?'design':'measure';
      sync();
    };
    window.buildReceipt = function(){ build0(); decorateReceipt(); };
    /* A section counts as filled for any input type: the original check only saw
       pills and text boxes, so image options and shoulder slopes stayed "empty". */
    var filled0=window.isPanelFilled;
    window.isPanelFilled = function(panel){
      if(!panel) return false;
      if(panel.id==='sp-emb') return filled0(panel);
      if(filled0(panel)) return true;
      if($('.sel:not(.pill)',panel)) return true;
      if($$('input[type="hidden"]',panel).some(function(i){return (i.value||'').trim()!==''})) return true;
      return $$('.counter-val',panel).some(function(c){return parseFloat(c.textContent)>0});
    };
    window.selG = function(type,el){ selG0(type,el); queue(); };
    ['switchSuitPanel','switchTrPanel','switchVestPanel','switchShPanel','applySuitPreset','applyVestPreset'].forEach(function(name){
      var fn=window[name]; if(typeof fn!=='function') return;
      window[name]=function(){ var r=fn.apply(this,arguments); queue(); return r; };
    });
  }

  /* ── Keyboard & broken images ──────────────────────── */
  function a11y(){
    $$('.suit-nav-item,.gtype,.collar-pick,.vent-pick,.emb-pos-item,.bstyle,.body-pick,.preset-card,.emb-style-item').forEach(function(n){
      n.setAttribute('role','button'); n.setAttribute('tabindex','0');
    });
    $$('.preset-card img').forEach(function(i){ if(!i.alt){ var l=$('.preset-card-lbl',i.parentElement); i.alt=l?l.textContent.trim():''; } });
    $('#ftBtn')&&$('#ftBtn').setAttribute('aria-label','Fast Track');
    $$('.vbtn.icon-only').forEach(function(b){b.setAttribute('aria-label',b.title||'ล้างข้อมูล')});
    document.addEventListener('keydown',function(e){
      if((e.key==='Enter'||e.key===' ')&&e.target.getAttribute&&e.target.getAttribute('role')==='button'&&e.target.tagName!=='BUTTON'){
        e.preventDefault(); e.target.click();
      }
    });
  }
  function markBroken(img){
    img.classList.add('sc-broken');
    var host = img.closest('.collar-pick,.vent-pick,.emb-pos-item,.bstyle');
    if(host) host.classList.add('sc-noimg');
  }
  function watchImages(){
    document.addEventListener('error',function(e){
      if(e.target&&e.target.tagName==='IMG'&&!e.target.hasAttribute('data-img')) { markBroken(e.target); queue(); }
    },true);
    $$('img').forEach(function(i){ if(i.complete&&i.naturalWidth===0&&i.getAttribute('src')) markBroken(i); });
  }

  /* ── Init (runs after the page's own DOMContentLoaded handlers) ── */
  document.addEventListener('DOMContentLoaded',function(){
    $$('#pg2 > .card').forEach(function(c,i){ if(i===0) c.classList.add('sc-meas'); });
    buildTop(); buildBar(); buildCustomer(); buildDesign(); wrapFlow(); buildMeasure(); a11y(); watchImages();
    document.addEventListener('click',function(){ queue(); });
    document.addEventListener('input',function(e){ if(e.target&&(e.target.id==='f_name'||e.target.id==='f_nickname')) queue(); });
    window.addEventListener('resize',queue);
    if(document.fonts&&document.fonts.ready) document.fonts.ready.then(queue);
    sync();
  });
})();
/* Colour picker opens as a centred sheet over a dimmed page (never clipped by cards or the bottom bar).
   The sheet lives in a .cp-wrap host on <body> so the page's "click outside closes" rule still works. */
(function(){
  var t=window.cpToggle; if(typeof t!=='function') return;
  var host=null;
  window.cpToggle=function(wid){
    var dd=document.getElementById(wid+'_dd');
    if(dd&&!dd.dataset.scSheet){
      if(!host){ host=document.createElement('div'); host.className='cp-wrap sc-cp-host'; document.body.appendChild(host); }
      var lbl=document.getElementById(wid); lbl=lbl&&lbl.parentElement&&lbl.parentElement.querySelector('.flbl');
      var hd=document.createElement('div'); hd.className='sc-cp-hd';
      hd.innerHTML='<span></span><button type="button" aria-label="ปิด">✕</button>';
      hd.firstChild.textContent=lbl?lbl.textContent.trim():'เลือกสี';
      hd.lastChild.addEventListener('click',function(){ t(wid); });
      dd.insertBefore(hd,dd.firstChild); dd.dataset.scSheet='1'; host.appendChild(dd);
      /* Pantone-style chip: colour on top, thread number + name on a white band below */
      Array.prototype.forEach.call(dd.querySelectorAll('.cp-item'),function(it){
        var nm=it.querySelector('.cp-swatch-name'); if(!nm) return;
        var m=(it.getAttribute('onclick')||'').match(/\((\d+)\)/);
        var band=document.createElement('div'); band.className='sc-chip-lb';
        band.innerHTML='<span></span>'; band.firstChild.textContent=nm.textContent;
        nm.replaceWith(band);
        /* thread number sits inside the colour: dark on light colours, white on dark ones */
        var sw=it.querySelector('.cp-swatch'), hx=(sw&&sw.getAttribute('style')||'').match(/#([0-9a-f]{6})/i);
        if(sw&&m){ var no=document.createElement('b'); no.className='sc-chip-no'; no.textContent=m[1]; sw.appendChild(no);
          if(hx){ var v=parseInt(hx[1],16); it.classList.toggle('sc-light',.3*(v>>16)+.59*((v>>8)&255)+.11*(v&255)>150); } }
      });
    }
    t.apply(this,arguments);
  };
})();
/* Measurements: digits only (one decimal point allowed), at most 2 digits before the point, never negative */
(function(){
  function isMf(t){ return t&&t.classList&&t.classList.contains('mf-inp'); }
  document.addEventListener('keydown',function(e){
    if(isMf(e.target)&&['-','+','e','E',','].indexOf(e.key)>=0) e.preventDefault();
  },true);
  document.addEventListener('beforeinput',function(e){
    if(isMf(e.target)&&e.data&&/[^0-9.]/.test(e.data)) e.preventDefault();
  },true);
  document.addEventListener('input',function(e){
    var t=e.target; if(!isMf(t)||t.value==='') return;
    var v=String(t.value), parts=v.split('.');
    var n=parts[0].replace(/\D/g,'').slice(0,2), d=parts.length>1?'.'+parts.slice(1).join('').replace(/\D/g,'').slice(0,2):'';
    if(n+d!==v) t.value=n+d;
  },true);
})();
/* Jost: thin fashion-brand type for the thread colour chips */
(function(){ var l=document.createElement('link'); l.rel='stylesheet';
  l.href='https://fonts.googleapis.com/css2?family=Jost:wght@300;400;500&display=swap'; document.head.appendChild(l); })();
/* Option pictures: studio photos (AI-generated, navy suit on white) instead of the black-and-white line drawings */
(function(){
  var OPT={
    '#d_collar':{'ปกธรรมดา':'collar_notch','ปกแหลม':'collar_peak','ปกกล้วยหอม':'collar_shawl'},
    '#d_backVent':{'ผ่ากลาง':'vent_center','ผ่า2ข้าง':'vent_side','ไม่มีผ่า':'vent_none'},
    '#d_embPos':{'ปักสาบด้านใน':'emb_inside','ปักหลังคอสักหลาด':'emb_collar'},
    '#d_trBackPocket':{'ไม่มีกระเป๋า':'bp_none','1ใบ':'bp_one','2ใบติดกระดุม':'bp_two_btn','2ใบไม่ติดกระดุม':'bp_two'}
  };
  function apply(){
    Object.keys(OPT).forEach(function(sel){
      var box=document.querySelector(sel); if(!box) return;
      Array.prototype.forEach.call(box.querySelectorAll('[data-v]'),function(n){
        var f=OPT[sel][n.dataset.v], im=n.querySelector('img'); if(!f||!im) return;
        var src='presets/opt/'+f+'.jpg'; if(im.getAttribute('src')!==src){ im.src=src; im.classList.add('sc-opt-photo'); }
      });
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',apply); else apply();
})();
/* Options whose picture files never existed: studio photos (AI-generated), matched by the original file path */
(function(){
  var MAP={"images/กระดุม/กระดุม 2 เม็ด แนวนอน.png": "btn_2h", "images/กระดุม/กระดุม 3  เม็ด.png": "btn_3", "images/กระดุม/กระดุม 6 เม็ด แนวนอน.png": "btn_6db", "images/กระดุม/กระดุม4 เม็ด แนวนอน.png": "btn_4db", "images/กระดุม/กระดุม 1 เม็ด.png": "btn_1", "images/กระดุม/กระดุม 2 เม็ด.png": "btn_2", "images/pockets/suit_style_1.png": "pk_flap", "images/pockets/suit_style_2.png": "pk_slant", "images/pockets/suit_style_3.png": "pk_ticket", "images/pockets/suit_style_4.png": "pk_patch", "images/จีบกางเกง/ไม่มีจีบ.png": "pl_none", "images/จีบกางเกง/1 จีบ.png": "pl_1", "images/จีบกางเกง/2จีบ.png": "pl_2", "images/จีบกางเกง/บาร์แท็ก.png": "bt_yes", "images/จีบกางเกง/ไม่เอาบาร์แท็ก.png": "bt_no", "images/ใบสั่งตัดกางเกง/ขอบกางเกง/หูเข็มขัด_เอาหู.png": "bl_yes", "images/ใบสั่งตัดกางเกง/ขอบกางเกง/หูเข็มขัด_ไม่เอาหู.png": "bl_no", "images/จีบกางเกง/เอว_เอวธรรมดา.png": "ws_plain", "images/จีบกางเกง/เอว_เอวปรับได้ติดกระดุม.png": "ws_btn", "images/จีบกางเกง/เอว_เอวปรับได้ใส่ห่วงปรับ.png": "ws_buckle", "images/จีบกางเกง/เอว_เอวปรับได้ยางยืดโชว์.png": "ws_elastic", "images/จีบกางเกง/เอว_เอวปรับได้ยางยืดซ่อน.png": "ws_hidden", "images/ปกเสื้อกั๊ก/vest_collar_1.png": "vc_none", "images/ปกเสื้อกั๊ก/vest_collar_2.png": "vc_notch", "images/ปกเสื้อกั๊ก/vest_collar_3.png": "vc_peak"};
  function apply(){
    Array.prototype.forEach.call(document.querySelectorAll('img'),function(im){
      var o=im.dataset.scOrig||im.getAttribute('src')||'', f=MAP[o]||MAP[decodeURI(o)]; if(!f) return;
      im.dataset.scOrig=o; im.classList.remove('sc-broken'); im.classList.add('sc-opt-photo'); im.style.display='';
      var p=im.closest('.sc-broken,.sc-noimg'); if(p){ p.classList.remove('sc-broken'); p.classList.remove('sc-noimg'); }
      im.src='presets/opt/'+f+'.jpg';
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',apply); else apply();
})();
/* Phone field on iPad: iPadOS has no number-pad keyboard (type="tel" still opens the full keyboard),
   so tablets get the page's own numpad under the field. Phones keep their native numpad. */
(function(){
  var inp=document.getElementById('f_phone'); if(!inp) return;
  function isTablet(){ return matchMedia('(pointer:coarse)').matches && Math.min(screen.width,screen.height)>=600; }
  if(!isTablet()) return;
  inp.setAttribute('inputmode','none');            // keep the system keyboard closed
  var pad=document.createElement('div'); pad.className='sc-numpad'; pad.hidden=true; pad.setAttribute('role','group'); pad.setAttribute('aria-label','แป้นตัวเลข');
  pad.innerHTML=['1','2','3','4','5','6','7','8','9','del','0','ok'].map(function(k){
    var lbl=k==='del'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12z"/><path d="M17 9l-5 6M12 9l5 6"/></svg>':k==='ok'?'เสร็จ':k;
    return '<button type="button" data-k="'+k+'"'+(k==='del'?' aria-label="ลบ"':'')+(k==='ok'?' class="ok"':'')+'>'+lbl+'</button>';
  }).join('');
  document.body.appendChild(pad);
  function place(){ var r=inp.getBoundingClientRect(); pad.style.left=Math.max(8,Math.min(r.left,innerWidth-pad.offsetWidth-8))+'px'; pad.style.top=(r.bottom+8)+'px'; }
  function open(){ pad.hidden=false; place(); }
  function close(){ if(pad.hidden) return; pad.hidden=true; inp.blur(); inp.dispatchEvent(new Event('blur')); }
  function set(v){ inp.value=v; inp.dispatchEvent(new Event('input',{bubbles:true})); }
  inp.addEventListener('focus',open); inp.addEventListener('click',open);
  pad.addEventListener('pointerdown',function(e){ e.preventDefault(); });   // keep focus in the field
  pad.addEventListener('click',function(e){
    var b=e.target.closest('[data-k]'); if(!b) return; var k=b.dataset.k, d=inp.value.replace(/\D/g,'');
    if(k==='ok'){ close(); return; }
    if(k==='del'){ set(d.slice(0,-1)); return; }
    if(d.length<10){ set(d+k); if(d.length+1===10) setTimeout(close,250); }
  });
  document.addEventListener('pointerdown',function(e){ if(!pad.hidden&&e.target!==inp&&!pad.contains(e.target)) close(); });
  addEventListener('resize',function(){ if(!pad.hidden) place(); }); addEventListener('scroll',function(){ if(!pad.hidden) place(); },true);
})();
