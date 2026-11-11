/* SUITCUBE — 360° garment viewer (prototype).
   A procedural 3D jacket / vest: drag to rotate, recolour each element.
   The model follows the options already picked in the form (collar, buttons,
   pockets, vent). Colours are a preview only: they are not part of the order.
   To use a real scan later, replace buildGarment() with a GLTF loader and map
   mesh names onto the same element keys. */
window.Sc360 = (function(){
  'use strict';
  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
  var T = null, loading = null;

  var ELEMENTS = {
    suit:[['body','ตัวเสื้อ'],['sleeve','แขนเสื้อ'],['lapel','ปก'],['pocket','กระเป๋า'],['button','กระดุม'],['lining','ซับใน']],
    vest:[['body','ตัวเสื้อ'],['back','ผ้าชิ้นหลัง'],['lapel','ปก'],['pocket','กระเป๋า'],['button','กระดุม'],['lining','ซับใน']]
  };
  var PALETTE = [
    ['กรมท่า','#1c2a4a'],['ดำ','#17171b'],['เทาเข้ม','#4a4d52'],['เทา','#8d9097'],
    ['เบจ','#c9b79c'],['น้ำตาล','#6b4f3a'],['ครีม','#ece4d3'],['ชมพู','#d89aa6'],
    ['เขียว','#2f4a3c'],['เลือดหมู','#6d1f2b'],['น้ำเงิน','#27509b'],['ขาว','#f4f4f2']
  ];
  var PRESET_COLOR = {
    db_suit:'#1c2a4a',sb_suit:'#17171b',grey_sb_women:'#8a8d92',beige_db_women:'#cdbb9f',pink_db_women:'#dda7b1',
    sb_vest_notch:'#75695c',db_vest_peak:'#77797d'
  };
  var DEFAULT_BODY = {suit:'#1c2a4a',vest:'#75695c'};

  function darker(hex,k){
    var n=parseInt(hex.slice(1),16),f=function(s){return Math.round(((n>>s)&255)*k).toString(16).padStart(2,'0')};
    return '#'+f(16)+f(8)+f(0);
  }
  function defaultColors(type,preset){
    var b = PRESET_COLOR[preset]||DEFAULT_BODY[type];
    return {body:b,sleeve:b,back:type==='vest'?darker(b,.8):b,lapel:b,pocket:b,button:'#23201d',lining:darker(b,.62)};
  }

  /* ── Geometry helpers ───────────────────────────────── */
  var KEYS=[[0,.258,.15],[.18,.236,.138],[.32,.222,.13],[.58,.252,.15],[.8,.268,.142],[.885,.272,.132],[.93,.24,.112],[.97,.15,.094],[1,.086,.08]];
  var VEST_KEYS=[[0,.25,.16],[.3,.224,.142],[.62,.25,.168],[.84,.222,.14],[.92,.188,.116],[.975,.12,.096],[1,.086,.082]];
  var H=.96;
  function smooth(a,b,x){var t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
  function profile(keys,t){
    for(var i=1;i<keys.length;i++){ if(t<=keys[i][0]){
      var A=keys[i-1],B=keys[i],s=smooth(A[0],B[0],t);
      return [A[1]+(B[1]-A[1])*s,A[2]+(B[2]-A[2])*s];
    } }
    var L=keys[keys.length-1]; return [L[1],L[2]];
  }
  var SE=2.7;                                   // >2 = flatter front/back, squarer sides, like a tailored jacket
  function sp(v){return (v<0?-1:1)*Math.pow(Math.abs(v),2/SE);}
  function surf(keys,t,phi,off){
    var r=profile(keys,t),k=1+(off||0),sn=Math.sin(phi),cs=Math.cos(phi);
    var chest=1+(cs>0?.07:-.03)*Math.sin(Math.PI*Math.min(1,Math.max(0,(t-.4)/.5)));   // chest projects, back stays flat
    var slope=.035*sn*sn*smooth(.84,1,t);                                                  // shoulders fall away from the neck
    return [r[0]*k*sp(sn),H*t-slope,r[1]*k*chest*sp(cs)];
  }
  /* Regular grid → BufferGeometry, wound so normals face away from ref(). */
  function grid(nu,nv,fn,ref,uvScale){
    var pos=[],uv=[],idx=[],u,v,p;
    for(v=0;v<=nv;v++) for(u=0;u<=nu;u++){
      p=fn(u/nu,v/nv); pos.push(p[0],p[1],p[2]);
      uv.push((p[3]!=null?p[3]:u/nu)*(uvScale||6),(p[4]!=null?p[4]:v/nv)*(uvScale||6));
    }
    for(v=0;v<nv;v++) for(u=0;u<nu;u++){
      var a=v*(nu+1)+u,b=a+1,c=a+nu+1,d=c+1;
      idx.push(a,b,d,a,d,c);
    }
    var g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(idx); g.computeVertexNormals();
    var n=g.attributes.normal,sum=0;
    for(var i=0;i<n.count;i+=7){
      var R=ref?ref(pos[i*3],pos[i*3+1],pos[i*3+2]):[0,pos[i*3+1],0];
      sum+=n.getX(i)*(pos[i*3]-R[0])+n.getY(i)*(pos[i*3+1]-R[1])+n.getZ(i)*(pos[i*3+2]-R[2]);
    }
    if(sum<0){ for(var j=0;j<idx.length;j+=3){var x=idx[j+1];idx[j+1]=idx[j+2];idx[j+2]=x;} g.setIndex(idx); g.computeVertexNormals(); }
    return g;
  }
  function fabricTexture(){
    var c=document.createElement('canvas');c.width=c.height=128;
    var x=c.getContext('2d'),d=x.createImageData(128,128);
    for(var i=0;i<128;i++)for(var j=0;j<128;j++){
      var v=128+(((i+j)%4<2)?26:-26)+(Math.random()-.5)*44,o=(i*128+j)*4;
      d.data[o]=d.data[o+1]=d.data[o+2]=v;d.data[o+3]=255;
    }
    x.putImageData(d,0,0);
    var t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(5,5);
    return t;
  }

  /* ── Garment ────────────────────────────────────────── */
  function buildGarment(type,cfg,mats){
    var g=new T.Group(),keys=type==='vest'?VEST_KEYS:KEYS,vest=type==='vest';
    var dbl=/ดับเบิ้ล/.test(cfg.button||'');
    var layout=buttonLayout(vest,cfg.button);
    var tb=layout.top+.012;                     // top of the V sits above the top button
    var G0=vest?.082:.076;
    var gap=function(t){
      if(t<=tb) return 0;
      var w=G0*Math.pow((t-tb)/(1-tb),1.05),rx=profile(keys,t)[0];
      return Math.asin(Math.min(.97,w/rx));
    };
    var fold=function(phi){return Math.min(phi,2*Math.PI-phi)};
    var hem=function(phi){
      var f=fold(phi);
      if(vest) return f<.34?.075*(f/.34)*1:(f<1.2?.075*(1-(f-.34)/.86)+.0:0);
      if(dbl) return 0;
      return f<.55?.095*Math.pow(1-f/.55,2):0;
    };
    var armTop=function(phi){              // vest armhole
      if(!vest) return 1;
      var f=Math.abs(fold(phi)-Math.PI/2);
      return f<.5?.66+.27*Math.pow(f/.5,2):1;
    };
    var sheet=function(a,b,mat,nu,key){
      var geo=grid(nu,120,function(u,v){
        var t0=v,ga=gap(t0);
        var from=a===null?ga:a, to=b===null?2*Math.PI-ga:b;
        var phi=from+(to-from)*u, lo=hem(phi), hi=armTop(phi);
        var t=Math.min(hi,lo+(1-lo)*t0);
        var p=surf(keys,t,phi);
        p[3]=phi*.9;p[4]=t*1.4;return p;
      });
      var m=new T.Mesh(geo,mat);m.userData.el=key;g.add(m);
      var inner=new T.Mesh(geo,mats.liningInner);inner.userData.el='lining';g.add(inner);
    };
    if(vest){
      sheet(null,Math.PI/2,mats.body,24,'body');
      sheet(Math.PI/2,3*Math.PI/2,mats.back,36,'back');
      sheet(3*Math.PI/2,null,mats.body,24,'body');
    } else {
      sheet(null,null,mats.body,160,'body');
    }

    /* surface patch helper */
    function patch(t0,t1,p0,p1,off,mat,key,tilt,round){
      var geo=grid(10,8,function(u,v){
        var phi=p0+(p1-p0)*u, t=t0+(t1-t0)*v+(tilt||0)*(u-.5);
        if(round&&v<.2){var k=(.2-v)/.2,e=Math.abs(u-.5)*2;t+=(t1-t0)*.2*k*Math.pow(e,6);}
        var p=surf(keys,t,phi,off);p[3]=phi*.9;p[4]=t*1.4;return p;
      });
      var m=new T.Mesh(geo,mat);if(key)m.userData.el=key;g.add(m);return m;
    }
    function lined(t0,t1,p0,p1,mat,key,tilt,round){
      patch(t0-.004,t1+.002,p0-.008,p1+.008,.010,mats.shadow,null,tilt,round);
      patch(t0,t1,p0,p1,.016,mat,key,tilt,round);
    }

    /* Lapels */
    var collar=cfg.collar||'ปกธรรมดา',tTop=vest?.965:.975,span=tTop-tb;
    function lapelW(u){
      var scale=dbl?1.08:1;
      if(/กล้วย/.test(collar)) return (.024+.066*Math.pow(Math.sin(Math.PI*Math.min(1,u*.98+.02)),.7))*(u<.04?u/.04:1)*scale;
      if(/แหลม/.test(collar)){
        if(u<.74) return .112*smooth(0,.74,u)*scale+.004;
        if(u<.79) return (.116-(.066)*((u-.74)/.05))*scale;
        return .05-.008*(u-.79)/.21;
      }
      if(u<.72) return .09*smooth(0,.72,u)*scale+.004;
      if(u<.76) return (.094-.044*((u-.72)/.04))*scale;
      return .05-.008*(u-.76)/.24;
    }
    if(!/ไม่มี/.test(collar)) [1,-1].forEach(function(side){
      [[.008,mats.shadow,.007,null],[.018,mats.lapel,0,'lapel']].forEach(function(L){
        var geo=grid(8,56,function(c,s){
          var u=s,t=tb+span*u,r=profile(keys,t),w=(lapelW(u)+L[2])/r[0];
          var inner=gap(t),phi=(inner+w*c)*side,off=L[0]+(L[1]===mats.lapel?.012*Math.sin(Math.PI*c):0);
          var p=surf(keys,t,phi,off);p[3]=phi*.9;p[4]=t*1.4;return p;
        });
        var m=new T.Mesh(geo,L[1]);if(L[3])m.userData.el=L[3];g.add(m);
      });
    });
    /* Collar band round the neck */
    (function(){
      var geo=grid(40,4,function(u,v){
        var phi=1.0+(2*Math.PI-2)*u,r=.088+.008*v,y=H*.975+.02*v*smooth(0,.14,Math.min(u,1-u));
        return [r*Math.sin(phi),y,r*.96*Math.cos(phi),phi,y*2];
      });
      var m=new T.Mesh(geo,mats.lapelBoth);m.userData.el='lapel';g.add(m);
    })();

    /* Front edge and seams */
    var E=.0035;
    if(dbl) patch(hem(.2),tb,.2-E,.2+E,.006,mats.shadow);
    else patch(.012,tb,-E,E,.006,mats.shadow);
    patch(.0,.985,Math.PI-E,Math.PI+E,.003,mats.seam);
    function seam(t0,t1,phiAt){                       // thin curved seam that follows the body
      var geo=grid(1,30,function(u,v){var t=t0+(t1-t0)*v,phi=phiAt(t)+(u-.5)*.007;var p=surf(keys,t,phi,.006);p[3]=u;p[4]=v;return p;});
      g.add(new T.Mesh(geo,mats.seam));
    }
    if(!vest){
      [1,-1].forEach(function(sd){
        seam(.24,.62,function(t){return sd*(.66-.06*Math.sin(Math.PI*(t-.24)/.38));});       // front dart
        seam(.02,.86,function(t){return sd*(1.42+.05*Math.sin(Math.PI*t));});                 // side panel
        seam(.02,.86,function(t){return sd*(Math.PI-.55+.08*Math.sin(Math.PI*t/.9));});       // back princess line
      });
    }
    var ventT=vest?0:.27;
    if(!vest&&/ผ่ากลาง/.test(cfg.vent||'ผ่ากลาง')) patch(0,ventT,Math.PI-.012,Math.PI+.006,.006,mats.shadow);
    if(!vest&&/ผ่า2/.test(cfg.vent||'')){ [Math.PI-.55,Math.PI+.55].forEach(function(p){patch(0,ventT,p-.009,p+.009,.006,mats.shadow);}); }
    if(vest){ patch(.18,.62,.5,.52,.004,mats.seam); patch(.18,.62,2*Math.PI-.52,2*Math.PI-.5,.004,mats.seam); }

    /* Pockets */
    var sp=cfg.sidePocket||'ปก';
    [1,-1].forEach(function(side){
      var c=side*(vest?.72:.86),w=vest?.2:.27;
      var p0=c-w,p1=c+w,tilt=(/เฉียง/.test(sp)?.028:0)*side;
      if(vest){ lined(.2,.222,p0,p1,mats.pocket,'pocket',.012*side); return; }
      if(/แปะ/.test(sp)) lined(.1,.235,p0,p1,mats.pocket,'pocket',0,true);
      else lined(.178,.242,p0,p1,mats.pocket,'pocket',tilt,true);
      if(/3/.test(sp)&&side===1) lined(.268,.308,p0+.05,p1-.05,mats.pocket,'pocket',0,true);
    });
    var chest=cfg.chest||'ตรง';
    if(!vest&&!/ไม่มี/.test(chest)){
      var cTilt=/เฉียง|โค้ง/.test(chest)?.018:0;
      if(/แปะ/.test(chest)) lined(.60,.70,.56,.86,mats.pocket,'pocket',0,true);
      else lined(.665,.69,.56,.86,mats.pocket,'pocket',cTilt);
    }

    /* Buttons */
    var bGeo=new T.CylinderGeometry(.0125,.0125,.0045,20);
    function addButton(p,dir,scale){
      var m=new T.Mesh(bGeo,mats.button);m.userData.el='button';
      m.position.set(p[0],p[1],p[2]);
      m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir);
      if(scale)m.scale.setScalar(scale);
      g.add(m);
    }
    layout.pts.forEach(function(b){
      var phi=b[0],p=surf(keys,b[1],phi,.03);
      var r=profile(keys,b[1]);
      addButton(p,new T.Vector3(Math.sin(phi)/r[0],0,Math.cos(phi)/r[1]).normalize());
    });

    /* Sleeves */
    if(!vest){
      [1,-1].forEach(function(side){
        var curve=new T.CatmullRomCurve3([
          new T.Vector3(side*.208,.80,-.006),new T.Vector3(side*.262,.70,-.012),
          new T.Vector3(side*.29,.47,.0),new T.Vector3(side*.302,.27,.03),new T.Vector3(side*.31,.1,.06)
        ]);
        var radius=function(s){return .07-.021*Math.pow(s,.9)+.004*Math.sin(Math.PI*s);};
        var frames=curve.computeFrenetFrames(40,false);
        var sample=function(u,v){
          var i=Math.min(40,Math.round(v*40)),c=curve.getPointAt(i/40),r=radius(i/40),a=u*2*Math.PI;
          var N=frames.normals[i],B=frames.binormals[i];
          return [c.x+r*(Math.cos(a)*N.x+Math.sin(a)*B.x),c.y+r*(Math.cos(a)*N.y+Math.sin(a)*B.y),c.z+r*(Math.cos(a)*N.z+Math.sin(a)*B.z),a*.5,v*2];
        };
        var geo=grid(28,40,sample,function(x,y,z){
          var best=curve.getPointAt(.5),bd=1e9;
          for(var q=0;q<=20;q++){var k=curve.getPointAt(q/20),d=k.distanceToSquared(new T.Vector3(x,y,z));if(d<bd){bd=d;best=k;}}
          return [best.x,best.y,best.z];
        });
        var m=new T.Mesh(geo,mats.sleeve);m.userData.el='sleeve';g.add(m);
        /* cuff disc */
        var end=curve.getPointAt(1),disc=new T.Mesh(new T.CircleGeometry(.05,24),mats.liningBoth);
        disc.position.copy(end);disc.lookAt(end.clone().add(curve.getTangentAt(1)));disc.userData.el='lining';g.add(disc);
        /* cuff buttons */
        [.965,.93,.895].forEach(function(s){
          var c=curve.getPointAt(s),r=radius(s),d=new T.Vector3(side*.55,0,-.84).normalize();
          addButton([c.x+d.x*r,c.y+d.y*r,c.z+d.z*r],d,.62);
        });
      });
    }
    return g;
  }
  function buttonLayout(vest,kind){
    if(vest) return {top:.46,pts:[.46,.36,.26,.16,.075].map(function(t){return [0.012,t]})};
    var C=.012,W=.2;
    switch(kind){
      case '1เม็ด': return {top:.36,pts:[[C,.36]]};
      case '3เม็ด': return {top:.47,pts:[[C,.47],[C,.37],[C,.27]]};
      case '2แนวนอน': return {top:.36,pts:[[-.075,.36],[.1,.36]]};
      case '4ดับเบิ้ล': return {top:.37,pts:[[W,.37],[-W,.37],[W,.26],[-W,.26]]};
      case '6ดับเบิ้ล': return {top:.45,pts:[[W,.45],[-W,.45],[W,.35],[-W,.35],[W,.25],[-W,.25]]};
      default: return {top:.38,pts:[[C,.38],[C,.27]]};
    }
  }

  /* ── Viewer instance ────────────────────────────────── */
  function Viewer(host,type){
    this.host=host;this.type=type;
    this.yaw=0;this.pitch=.03;this.vel=0;this.target=null;this.auto=!matchMedia('(prefers-reduced-motion:reduce)').matches;
    this.colors=defaultColors(type);this.preset=null;this.cfgKey='';this.active='body';
    this.scene=new T.Scene();
    this.camera=new T.PerspectiveCamera(26,1,.1,10);
    this.camera.position.set(0,.47,2.5);this.camera.lookAt(0,.47,0);
    var r=this.renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:false});
    r.setPixelRatio(Math.min(devicePixelRatio||1,2));r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=.92;
    host.appendChild(r.domElement);
    r.domElement.className='sc-3d-canvas';
    r.domElement.setAttribute('tabindex','0');
    r.domElement.setAttribute('role','img');
    r.domElement.setAttribute('aria-label','โมเดล 3 มิติ ลากหรือกดลูกศรซ้ายขวาเพื่อหมุน');

    this.scene.add(new T.HemisphereLight(0xffffff,0x8a8a8a,2.1));
    var key=new T.DirectionalLight(0xffffff,1.7);key.position.set(1.2,1.6,2.2);this.scene.add(key);
    var back=new T.DirectionalLight(0xffffff,1.0);back.position.set(-1.4,1,-2.2);this.scene.add(back);
    var fill=new T.DirectionalLight(0xfff4e6,.8);fill.position.set(-1.8,.4,1.4);this.scene.add(fill);
    var rim=new T.DirectionalLight(0xffffff,.9);rim.position.set(1.6,1.2,-1.6);this.scene.add(rim);

    var tex=fabricTexture(),self=this;
    var fab=function(side,color){return new T.MeshPhysicalMaterial({color:color,roughness:.82,metalness:0,sheen:.7,sheenRoughness:.65,sheenColor:new T.Color(.55,.55,.6),bumpMap:tex,bumpScale:.35,side:side});};
    this.mats={
      body:fab(T.FrontSide),back:fab(T.FrontSide),sleeve:fab(T.FrontSide),lapel:fab(T.DoubleSide),lapelBoth:fab(T.DoubleSide),
      pocket:fab(T.DoubleSide),
      liningInner:new T.MeshStandardMaterial({roughness:.82,side:T.BackSide}),
      liningBoth:new T.MeshStandardMaterial({roughness:.5,side:T.DoubleSide}),
      button:new T.MeshStandardMaterial({roughness:.28,metalness:.2}),
      shadow:new T.MeshBasicMaterial({color:0,transparent:true,opacity:.24,side:T.DoubleSide,depthWrite:false}),
      seam:new T.MeshBasicMaterial({color:0,transparent:true,opacity:.2,side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
    };
    this.rig=new T.Group();this.scene.add(this.rig);

    /* contact shadow */
    var sc=document.createElement('canvas');sc.width=sc.height=128;var cx=sc.getContext('2d');
    var gr=cx.createRadialGradient(64,64,6,64,64,62);gr.addColorStop(0,'rgba(0,0,0,.26)');gr.addColorStop(1,'rgba(0,0,0,0)');
    cx.fillStyle=gr;cx.fillRect(0,0,128,128);
    var blob=new T.Mesh(new T.PlaneGeometry(.95,.42),new T.MeshBasicMaterial({map:new T.CanvasTexture(sc),transparent:true,depthWrite:false}));
    blob.rotation.x=-Math.PI/2;blob.position.y=-.035;this.scene.add(blob);

    this.applyColors();
    this.bind();
    if(window.ResizeObserver){ this.ro=new ResizeObserver(function(){self.resize();});this.ro.observe(host); }
    this.resize();
    this.dirty=true;
    var loop=function(){self.raf=requestAnimationFrame(loop);self.frame();};loop();
  }
  Viewer.prototype.resize=function(){
    var w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;
    this.renderer.setSize(w,h,false);
    this.camera.aspect=w/h;
    this.camera.position.z=w/h<.8?2.5*(.8/(w/h)):2.5;   // keep sleeves in frame on narrow screens
    this.camera.updateProjectionMatrix();this.dirty=true;
  };
  Viewer.prototype.applyColors=function(){
    var c=this.colors,m=this.mats,self=this;
    var keys=['body','back','sleeve','lapel','lapelBoth','pocket','liningInner','liningBoth','button'];
    var from={};keys.forEach(function(k){from[k]=m[k].color.clone();});
    var first=!this.colorsReady;this.colorsReady=true;
    m.body.color.set(c.body);m.back.color.set(c.back);m.sleeve.color.set(c.sleeve);
    m.lapel.color.set(c.lapel);m.lapelBoth.color.set(c.lapel);m.pocket.color.set(c.pocket);
    m.liningInner.color.set(c.lining);m.liningBoth.color.set(c.lining);m.button.color.set(c.button);
    this.dirty=true;
    if(first||matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    var to={};keys.forEach(function(k){to[k]=m[k].color.clone();m[k].color.copy(from[k]);});
    this.fade={from:from,to:to,keys:keys,start:performance.now()};
  };
  Viewer.prototype.setConfig=function(cfg,preset){
    var key=JSON.stringify(cfg);
    if(key!==this.cfgKey){
      this.cfgKey=key;
      if(this.garment){this.rig.remove(this.garment);this.garment.traverse(function(o){if(o.geometry)o.geometry.dispose();});}
      this.garment=buildGarment(this.type,cfg,this.mats);this.rig.add(this.garment);this.dirty=true;
    }
    if(preset!==this.preset){
      this.preset=preset;
      if(preset){ this.colors=defaultColors(this.type,preset);this.applyColors();if(this.onColors)this.onColors(); }
    }
  };
  Viewer.prototype.spinTo=function(deg){
    var cur=this.yaw,t=deg*Math.PI/180,two=Math.PI*2,d=((t-cur)%two+two)%two;if(d>Math.PI)d-=two;
    this.target=cur+d;this.auto=false;this.vel=0;
  };
  Viewer.prototype.angle=function(){var d=(this.yaw*180/Math.PI)%360;return Math.round(d<0?d+360:d)%360;};
  Viewer.prototype.frame=function(){
    if(!this.host.offsetParent) return;           // hidden step: no GPU work
    if(this.target!=null){
      var d=this.target-this.yaw;
      if(Math.abs(d)<.002){this.yaw=this.target;this.target=null;}else this.yaw+=d*.14;
      this.dirty=true;
    } else if(!this.dragging){
      if(Math.abs(this.vel)>.0004){this.yaw+=this.vel;this.vel*=.93;this.dirty=true;}
      else if(this.auto){this.yaw+=.0045;this.dirty=true;}
    }
    if(this.fade){
      var ft=Math.min(1,(performance.now()-this.fade.start)/260),fe=1-Math.pow(1-ft,3),F=this.fade,M=this.mats;
      F.keys.forEach(function(k){M[k].color.copy(F.from[k]).lerp(F.to[k],fe);});
      if(ft>=1)this.fade=null;
      this.dirty=true;
    }
    if(!this.dirty) return;
    this.dirty=false;
    this.rig.rotation.y=this.yaw;this.rig.rotation.x=this.pitch;
    this.renderer.render(this.scene,this.camera);
    if(this.onAngle)this.onAngle(this.angle());
  };
  Viewer.prototype.bind=function(){
    var self=this,c=this.renderer.domElement,sx=0,sy=0,lx=0,ly=0,moved=0;
    c.addEventListener('pointerdown',function(e){
      self.dragging=true;self.auto=false;self.target=null;self.vel=0;
      sx=lx=e.clientX;sy=ly=e.clientY;moved=0;c.setPointerCapture(e.pointerId);c.classList.add('grabbing');
    });
    c.addEventListener('pointermove',function(e){
      if(!self.dragging) return;
      var dx=e.clientX-lx,dy=e.clientY-ly;lx=e.clientX;ly=e.clientY;moved+=Math.abs(dx)+Math.abs(dy);
      self.yaw+=dx*.011;self.vel=dx*.011;
      self.pitch=Math.max(-.35,Math.min(.35,self.pitch+dy*.004));
      self.dirty=true;
    });
    var up=function(e){
      if(!self.dragging) return;
      self.dragging=false;c.classList.remove('grabbing');
      if(moved<6) self.pick(e);
    };
    c.addEventListener('pointerup',up);c.addEventListener('pointercancel',function(){self.dragging=false;c.classList.remove('grabbing');});
    c.addEventListener('keydown',function(e){
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();self.auto=false;self.target=(self.target!=null?self.target:self.yaw)+(e.key==='ArrowRight'?1:-1)*Math.PI/12;
      }
    });
  };
  Viewer.prototype.pick=function(e){
    if(!this.garment) return;
    var r=this.renderer.domElement.getBoundingClientRect();
    var ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1),this.camera);
    var hits=ray.intersectObjects(this.garment.children,false);
    for(var i=0;i<hits.length;i++){ var el=hits[i].object.userData.el; if(el){ if(this.onPick)this.onPick(el); return; } }
  };

  /* ── Control panel UI ───────────────────────────────── */
  function buildControls(v,type){
    var els=ELEMENTS[type],box=document.createElement('div');box.className='sc-3d-panel';
    box.innerHTML=
      '<div class="sc-3d-views"><button type="button" data-a="0">ด้านหน้า</button><button type="button" data-a="270">ด้านข้าง</button><button type="button" data-a="180">ด้านหลัง</button>'+
      '<span class="sc-3d-angle" aria-hidden="true">0°</span><button type="button" class="sc-3d-reset">คืนค่าสี</button></div>'+
      '<div class="sc-3d-els" role="group" aria-label="ชิ้นส่วน">'+els.map(function(e){
        return '<button type="button" data-el="'+e[0]+'"><i></i>'+e[1]+'</button>';
      }).join('')+'</div>'+
      '<div class="sc-3d-swatches" role="group" aria-label="สี">'+PALETTE.map(function(p){
        return '<button type="button" data-c="'+p[1]+'" style="background:'+p[1]+'" title="'+p[0]+'" aria-label="'+p[0]+'"></button>';
      }).join('')+
      '<label class="sc-3d-custom" title="สีอื่น ๆ"><input type="color" aria-label="เลือกสีอื่น" value="#1c2a4a"></label></div>'+
      '<p class="sc-3d-note">ลากเพื่อหมุน 360° แตะชิ้นส่วนเพื่อเลือกสี · สีเป็นภาพตัวอย่าง ยังไม่บันทึกลงออเดอร์</p>';
    var refresh=function(){
      box.querySelectorAll('[data-el]').forEach(function(b){
        var on=b.dataset.el===v.active;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
        b.querySelector('i').style.background=v.colors[b.dataset.el];
      });
      var cur=(v.colors[v.active]||'').toLowerCase();
      box.querySelectorAll('[data-c]').forEach(function(b){
        var on=b.dataset.c.toLowerCase()===cur;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
      });
      var inp=box.querySelector('input[type=color]');if(cur)inp.value=cur;
    };
    box.addEventListener('click',function(e){
      var b=e.target.closest('button');if(!b)return;
      if(b.dataset.a!=null) v.spinTo(+b.dataset.a);
      if(b.dataset.el){ v.active=b.dataset.el; refresh(); }
      if(b.dataset.c){ v.colors[v.active]=b.dataset.c; v.applyColors(); refresh(); }
      if(b.classList.contains('sc-3d-reset')){ v.colors=defaultColors(type,v.preset); v.applyColors(); refresh(); }
    });
    box.querySelector('input[type=color]').addEventListener('input',function(e){ v.colors[v.active]=e.target.value; v.applyColors(); refresh(); });
    var angle=box.querySelector('.sc-3d-angle');
    v.onAngle=function(a){angle.textContent=a+'°';};
    v.onPick=function(el){v.active=el;refresh();};
    v.onColors=refresh;
    refresh();
    return box;
  }

  function load(){
    if(!loading) loading=import(THREE_URL).then(function(m){T=m;return m;});
    return loading;
  }
  function webgl(){ try{var c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'));}catch(e){return false;} }

  return {
    supported:webgl,
    /* Mounts into `host` and appends controls to `panelHost`. Resolves to the viewer. */
    mount:function(host,panelHost,type){
      return load().then(function(){
        var v=new Viewer(host,type);
        panelHost.appendChild(buildControls(v,type));
        return v;
      });
    }
  };
})();
