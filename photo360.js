/* SUITCUBE — preset photo viewer with per-element recolouring.
   Uses the real preset photos. Each photo has a label mask (presets/photo/*_mask.png):
   R = element (1 sleeve, 2 lining, 3 lapel, 4 pocket, 5 button, 6 body), G = garment alpha.
   Recolouring keeps the photo's own light and shadow. Front/back only where a back photo exists.
   Colours are a preview only and are not part of the order. Same API as the old 3D viewer. */
window.Sc360 = (function(){
  'use strict';
  var BASE = 'presets/photo/';
  var MANIFEST = {
    db_suit:{type:'suit',views:['front','back']}, sb_suit:{type:'suit',views:['front','back']},
    grey_sb_women:{type:'suit',views:['front']}, beige_db_women:{type:'suit',views:['front']},
    pink_db_women:{type:'suit',views:['front']},
    sb_vest_notch:{type:'vest',views:['front']}, db_vest_peak:{type:'vest',views:['front']}
  };
  var DEFAULT = {suit:'db_suit',vest:'sb_vest_notch'};
  var EL = [[6,'body','ตัวเสื้อ'],[1,'sleeve','แขนเสื้อ'],[3,'lapel','ปก'],[4,'pocket','กระเป๋า'],[5,'button','กระดุม'],[2,'lining','ซับใน']];
  var PALETTE = [
    ['กรมท่า','#1f2d4d'],['ดำ','#1b1b1f'],['เทาเข้ม','#4a4d52'],['เทา','#8d9097'],
    ['เบจ','#c9b79c'],['น้ำตาล','#6b4f3a'],['ครีม','#ece4d3'],['ชมพู','#d89aa6'],
    ['เขียว','#2f4a3c'],['เลือดหมู','#6d1f2b'],['น้ำเงิน','#27509b'],['ขาว','#f0f0ec']
  ];
  var reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  var cache = {};

  function loadImg(src){ return new Promise(function(ok,no){ var i=new Image(); i.onload=function(){ok(i)}; i.onerror=no; i.src=src; }); }
  function pixels(img){ var c=document.createElement('canvas'); c.width=img.naturalWidth; c.height=img.naturalHeight; var x=c.getContext('2d',{willReadFrequently:true}); x.drawImage(img,0,0); return x.getImageData(0,0,c.width,c.height); }
  function smooth(im){            // low-pass luminance so JPEG noise is not amplified when lightening dark cloth
    var w=im.width,h=im.height,d=im.data,a=new Float32Array(w*h),b=new Float32Array(w*h),R=2,x,y,q,t,n;
    for(var i=0;i<a.length;i++) a[i]=.3*d[i*4]+.59*d[i*4+1]+.11*d[i*4+2];
    for(y=0;y<h;y++)for(x=0;x<w;x++){t=0;n=0;for(q=-R;q<=R;q++){var X=x+q;if(X>=0&&X<w){t+=a[y*w+X];n++;}}b[y*w+x]=t/n;}
    for(y=0;y<h;y++)for(x=0;x<w;x++){t=0;n=0;for(q=-R;q<=R;q++){var Y=y+q;if(Y>=0&&Y<h){t+=b[Y*w+x];n++;}}a[y*w+x]=t/n;}
    return a;
  }
  function view(pid,v){
    var key=pid+'_'+v;
    if(!cache[key]) cache[key]=Promise.all([loadImg(BASE+key+'.jpg'),loadImg(BASE+key+'_mask.png')]).then(function(r){
      var photo=pixels(r[0]), mask=pixels(r[1]), sum={}, cnt={}, has={};
      for(var i=0;i<photo.data.length;i+=4){
        if(mask.data[i+1]<128) continue;
        var l=mask.data[i], d=photo.data;
        sum[l]=(sum[l]||0)+(.3*d[i]+.59*d[i+1]+.11*d[i+2]); cnt[l]=(cnt[l]||0)+1; has[l]=1;
      }
      var mean={}; for(var k in sum) mean[k]=sum[k]/cnt[k];
      return {photo:photo,mask:mask,mean:mean,soft:smooth(photo),labels:has};
    });
    return cache[key];
  }
  function hex(h){ return [1,3,5].map(function(i){return parseInt(h.substr(i,2),16)}); }

  function Viewer(host,type){
    var self=this;
    this.host=host; this.type=type; this.isPhoto=true;
    this.preset=null; this.pid=DEFAULT[type]; this.side='front'; this.colors={}; this.active=6;
    this.canvas=document.createElement('canvas');
    this.canvas.className='sc-3d-canvas sc-photo-canvas';
    this.canvas.setAttribute('tabindex','0'); this.canvas.setAttribute('role','img');
    host.appendChild(this.canvas);
    this.ctx=this.canvas.getContext('2d');
    var sx=null;
    this.canvas.addEventListener('pointerdown',function(e){ sx=e.clientX; });
    this.canvas.addEventListener('pointerup',function(e){
      if(sx===null) return; var dx=e.clientX-sx; sx=null;
      if(Math.abs(dx)>30) self.flip(); else self.pick(e);
    });
    this.canvas.addEventListener('keydown',function(e){ if(e.key==='ArrowLeft'||e.key==='ArrowRight'){ e.preventDefault(); self.flip(); } });
    this.draw();
  }
  Viewer.prototype.views=function(){ return MANIFEST[this.pid].views; };
  Viewer.prototype.flip=function(){ var v=this.views(); if(v.length<2) return; this.show(this.side==='front'?'back':'front'); };
  Viewer.prototype.show=function(side){
    if(side===this.side||this.views().indexOf(side)<0) return;
    var self=this, c=this.canvas;
    if(reduce){ this.side=side; this.draw(); return; }
    c.classList.add('turn');
    setTimeout(function(){ self.side=side; self.draw().then(function(){ c.classList.remove('turn'); }); },180);
  };
  Viewer.prototype.draw=function(){
    var self=this, pid=this.pid, side=this.side, token={};
    this._token=token;
    this.canvas.setAttribute('aria-label','รูปเสื้อจริง '+(side==='front'?'ด้านหน้า':'ด้านหลัง'));
    return view(pid,side).then(function(V){
      if(self._token!==token) return;
      self.current=V;
      var p=V.photo, m=V.mask.data, s=p.data, w=p.width, h=p.height;
      if(self.canvas.width!==w||self.canvas.height!==h){ self.canvas.width=w; self.canvas.height=h; }
      var out=self.ctx.createImageData(w,h), o=out.data, tg={};
      for(var k in self.colors) tg[k]=hex(self.colors[k]);
      if(tg[6]) [1,3,4].forEach(function(l){ if(!tg[l]) tg[l]=tg[6]; });   // sleeves, lapel and pockets follow the body unless set
      for(var i=0;i<s.length;i+=4){
        var r=s[i],g=s[i+1],b=s[i+2],T=tg[m[i]];
        /* Outside the garment the white studio backdrop becomes see-through: what is left is a black
           veil as dark as the photo's own shading (same look as multiply on any light background). */
        var ga=m[i+1]/255, A=ga+(1-ga)*(255-(.3*r+.59*g+.11*b))/255;
        if(T){
          var a=m[i+1]/255;
          if(a>0){
            var lum=.3*r+.59*g+.11*b, sf=Math.max(1,V.soft[i/4]), ref=V.mean[m[i]]||60;
            var kk=Math.pow(sf/ref,.72)*Math.pow(Math.max(.2,lum/sf),.3);
            r=r*(1-a)+Math.min(255,T[0]*kk)*a; g=g*(1-a)+Math.min(255,T[1]*kk)*a; b=b*(1-a)+Math.min(255,T[2]*kk)*a;
          }
        }
        var u=A>.004?ga/A:0;
        o[i]=r*u;o[i+1]=g*u;o[i+2]=b*u;o[i+3]=A*255;
      }
      self.ctx.putImageData(out,0,0);
      if(self.onDraw) self.onDraw();
    });
  };
  Viewer.prototype.pick=function(e){
    if(!this.current) return;
    var r=this.canvas.getBoundingClientRect(), cw=this.canvas.width, ch=this.canvas.height;
    var sc=Math.min(r.width/cw,r.height/ch), ox=(r.width-cw*sc)/2, oy=(r.height-ch*sc)/2;   // object-fit:contain
    var x=Math.floor((e.clientX-r.left-ox)/sc), y=Math.floor((e.clientY-r.top-oy)/sc);
    if(x<0||y<0||x>=cw||y>=ch) return;
    var i=(y*cw+x)*4, m=this.current.mask.data;
    if(m[i+1]<128) return;
    this.active=m[i]; if(this.onPick) this.onPick();
  };
  Viewer.prototype.setConfig=function(cfg,preset){
    var pid=preset&&MANIFEST[preset]?preset:DEFAULT[this.type];
    if(pid!==this.pid){ this.pid=pid; this.colors={}; this.side='front'; this.active=6; this.draw(); if(this.onPreset) this.onPreset(); }
  };
  Viewer.prototype.resize=function(){};

  function controls(v){
    var box=document.createElement('div'); box.className='sc-3d-panel';
    box.innerHTML=
      '<div class="sc-3d-views"><span class="sc-dots" role="tablist" aria-label="มุมมอง"><button type="button" data-side="front" aria-label="ด้านหน้า"></button><button type="button" data-side="back" aria-label="ด้านหลัง"></button></span>'+
      '<button type="button" class="sc-3d-reset">คืนสีเดิม</button></div>'+
      '<div class="sc-3d-els" role="group" aria-label="ชิ้นส่วน"></div>'+
      '<div class="sc-3d-swatches" role="group" aria-label="สี">'+PALETTE.map(function(p){
        return '<button type="button" data-c="'+p[1]+'" style="background:'+p[1]+'" title="'+p[0]+'" aria-label="'+p[0]+'"></button>';
      }).join('')+'<label class="sc-3d-custom" title="สีอื่น ๆ"><input type="color" aria-label="เลือกสีอื่น" value="#1f2d4d"></label></div>'+
      '<p class="sc-3d-note"></p>';
    function refresh(){
      var labels=(v.current&&v.current.labels)||{6:1};
      if(!labels[v.active]) v.active=6;
      box.querySelector('.sc-3d-els').innerHTML=EL.filter(function(e){return labels[e[0]]}).map(function(e){
        var on=e[0]===v.active, c=v.colors[e[0]]||([1,3,4].indexOf(e[0])>=0?v.colors[6]:null);
        return '<button type="button" data-l="'+e[0]+'" aria-pressed="'+on+'" class="'+(on?'on':'')+'"><i style="background:'+(c||'transparent')+';'+(c?'':'box-shadow:inset 0 0 0 1.5px currentColor')+'"></i>'+e[2]+'</button>';
      }).join('');
      var cur=(v.colors[v.active]||'').toLowerCase();
      box.querySelectorAll('[data-c]').forEach(function(b){ var on=b.dataset.c.toLowerCase()===cur; b.classList.toggle('on',on); b.setAttribute('aria-pressed',on); });
      var both=v.views().length>1;
      box.querySelectorAll('[data-side]').forEach(function(b){
        b.hidden=!both; b.classList.toggle('on',b.dataset.side===v.side); b.setAttribute('aria-pressed',b.dataset.side===v.side);
      });
      box.querySelector('.sc-3d-note').textContent=(both?'ลากซ้ายขวาบนรูปเพื่อพลิกหน้า–หลัง · ':'พรีเซตนี้มีรูปด้านหน้าอย่างเดียว · ')+'แตะชิ้นส่วนบนรูปเพื่อเลือก · สีเป็นภาพตัวอย่าง ยังไม่บันทึกลงออเดอร์';
    }
    box.addEventListener('click',function(e){
      var b=e.target.closest('button'); if(!b) return;
      if(b.dataset.side) v.show(b.dataset.side);
      if(b.dataset.l){ v.active=+b.dataset.l; }
      if(b.dataset.c){ v.colors[v.active]=b.dataset.c; v.draw(); }
      if(b.classList.contains('sc-3d-reset')){ v.colors={}; v.draw(); }
      refresh();
    });
    box.querySelector('input[type=color]').addEventListener('input',function(e){ v.colors[v.active]=e.target.value; v.draw(); refresh(); });
    v.onPick=refresh; v.onPreset=refresh; v.onDraw=refresh;
    refresh();
    return box;
  }

  return {
    supported:function(){ return !!window.CanvasRenderingContext2D; },
    mount:function(host,panelHost,type){
      var v=new Viewer(host,type);
      panelHost.appendChild(controls(v));
      /* turn arrows either side of the garment (ref: curved arrows around the product) */
      var frame=host.parentElement||host;
      [['l','หมุนไปอีกด้าน','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 13A8 8 0 1 0 7 6.3"/><path d="M7.5 2.5 7 6.8l4.2.6"/></svg>'],['r','หมุนไปอีกด้าน','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 13A8 8 0 1 1 17 6.3"/><path d="M16.5 2.5 17 6.8l-4.2.6"/></svg>']].forEach(function(a){
        var b=document.createElement('button'); b.type='button'; b.className='sc-turn sc-turn-'+a[0]; b.setAttribute('aria-label',a[1]); b.innerHTML=a[2];
        b.addEventListener('click',function(){ v.flip(); }); frame.appendChild(b);
      });
      var sync=function(){ var both=v.views().length>1; frame.querySelectorAll('.sc-turn').forEach(function(b){ b.hidden=!both; }); };
      var od=v.onDraw; v.onDraw=function(){ if(od) od(); sync(); }; sync();
      return Promise.resolve(v);
    }
  };
})();
