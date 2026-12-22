/* Mesht ROOM — orthographic architectural maquette. Draw only when the view changes. */
(() => {
  'use strict';
  function mount(el, {select, move}) {
    const canvas = document.createElement('canvas');
    canvas.className = 'mesht-room-scene';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', document.documentElement.lang === 'en'
      ? 'Room. Tap or drag an object. Swipe the background to rotate the room.'
      : 'Комната. Коснитесь предмета или перетащите его. Проведите по фону, чтобы повернуть комнату.');
    el.replaceChildren(canvas);
    const main = canvas.getContext('2d');
    let c = main;
    const tokens = new Map(); let tokenSpace = '', pixels = 1;
    const photos = new Map();
    const tau = 2 * Math.PI;
    const elevation = .52, vertical = Math.sqrt(1 - elevation ** 2);
    let angle = Math.PI / 4, u, v, scale, ox, oy;
    let items = [], selectedId, meHere, peerHere, hits = [];
    let gesture, frame, closed = false;
    let accent, shade;
    const white = '#fff8db', black = '#22161c';

    function mix(a, b, t) {
      const n = parseInt(a.slice(1), 16), m = parseInt(b.slice(1), 16);
      return '#' + [16,8,0].map(shift => Math.round(((n >> shift) & 255) * (1-t) +
        ((m >> shift) & 255) * t).toString(16).padStart(2, '0')).join('');
    }

    function palette() {
      const css = getComputedStyle(el);
      function color(name, fallback) {
        c.fillStyle = fallback;
        c.fillStyle = css.getPropertyValue('--room-' + name).trim();
        return /^#[a-f0-9]{6}$/i.test(c.fillStyle) ? c.fillStyle : fallback;
      }
      accent = color('accent', '#8d2b35');
      shade = color('ink', '#33271c');
    }

    // Local units are floor cells. Positive Z points up, X and Y approach the camera.
    function project(x, y, z = 0) {
      return [u*x - v*y, (v*x + u*y)*elevation - z*vertical];
    }
    function cell(x, y) {
      const a = (x - ox)/scale, b = (y - oy)/scale/elevation;
      return [Math.floor(a*u + b*v), Math.floor(-a*v + b*u)];
    }
    function finish(fill, stroke, weight = .018) {
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = weight; c.stroke(); }
    }
    function path(points, fill, stroke, weight) {
      c.beginPath();
      for (const p of points) c.lineTo(...p);
      if (fill) c.closePath();
      finish(fill, stroke, weight);
    }
    function rect(x,y,w,h,fill) {
      c.fillStyle = fill;
      c.fillRect(x,y,w,h);
    }
    function oval(x,y,w,h,fill,stroke,weight) {
      c.beginPath();
      c.ellipse(x,y,w,h,0,0,tau);
      finish(fill,stroke,weight);
    }
    function light(x,y,r,color) {
      const glow = c.createRadialGradient(x,y,0,x,y,r);
      glow.addColorStop(0, color);
      glow.addColorStop(1, color.slice(0,7) + '00');
      oval(x,y,r,r,glow);
    }
    function box(x,y,z,w,d,h,fill) {
      const a = project(x,y,z+h), b = project(x+w,y,z+h);
      const f = project(x+w,y+d,z+h), g = project(x,y+d,z+h);
      const down = ([x,y]) => [x,y+h*vertical];
      path([g,f,down(f),down(g)], mix(fill,black,.19));
      path([f,b,down(b),down(f)], mix(fill,black,.38));
      path([a,b,f,g],fill);
    }

    function cat(x,coat,mirror) {
      c.save();
      c.translate(x,1.98);
      c.scale(mirror ? -1 : 1,1);
      path([[-.09,-.09],[-.22,-.05],[-.32,-.05],[-.35,-.12]],null,coat,.065);
      oval(0,-.14,.155,.16,coat);
      path([[-.13,-.34],[-.125,-.54],[-.02,-.44],[.09,-.44],[.2,-.54],[.19,-.33]],coat);
      oval(.03,-.34,.162,.13,coat);
      for (const dx of [-.04,.1]) oval(dx,-.34,.024,.027,white);
      oval(.03,-.295,.025,.016,'#eca06a');
      c.restore();
    }

    // ROOM is a physical scale model: a raked cylinder forms the cast brass
    // window reveal, a relief print sits on the second wall, and the plinth
    // is made of stacked mount board. None of the art requires a network fetch.
    let stock, plaster, oak, iron, brass, glaze, moss, ground, sky, horizon, themeId;
    function materials() {
      themeId = document.documentElement.dataset.theme || 'paper';
      // independent pigments for the physical model (not the surrounding UI)
      const palettes = pigments;
      [stock,plaster,oak,iron,brass,glaze,moss,ground,sky,horizon] = palettes[themeId] || palettes.paper;
    }
    const pigments = {
        paper:      ['#f3e8ce','#d7bea0','#b88e66','#413b35','#b48b55','#8e4045','#65785c','#e7d8ba','#bfd2cb','#bba073'],
        manuscript: ['#ebe7ce','#d2d3b5','#a99d76','#2d3831','#b49463','#a44631','#69816d','#dfdbc1','#d0dbd1','#698b87'],
        archive:    ['#aaa9a1','#797b77','#6b6d6a','#252728','#a9aaa4','#434846','#707973','#9c9b95','#a3acaa','#646d6d'],
        cyanotype:  ['#a7c3ca','#6a92a4','#547382','#19384b','#cca96f','#446884','#759c9f','#8ba9ae','#9cced9','#47758e'],
        binding:    ['#c5c6a9','#939b82','#877a55','#383f36','#bca371','#725246','#70816b','#b0af92','#a9baaf','#758776'],
        dark:       ['#b2a7a5','#86787c','#817073','#3a323d','#c1aa84','#694b65','#718579','#a69b96','#b5b1c6','#746677'],
        light:      ['#e8e4d8','#c2c3b9','#a39b85','#3c4248','#af9975','#596e80','#728e83','#dedcd0','#bdd3db','#839999'],
        aurora:     ['#b3c2c5','#829a9f','#6c8081','#29394a','#bcb58a','#655f87','#658a7f','#a5b9b8','#b2c7d7','#6d8398'],
        ember:      ['#e8cbb7','#c49d86','#a87e66','#4b3935','#c2976a','#a75035','#7b8a69','#d2b69c','#e7b5a0','#b17868'],
        forest:     ['#c8d3ae','#9baa8f','#858b6b','#34473c','#baac75','#70805d','#678471','#b3c29d','#b7d4be','#789886'],
        rose:       ['#e4cad0','#c8a9b5','#a6848b','#4a3947','#b99782','#974c64','#899387','#d6bcc0','#dec2cb','#ae8695']
    };
    function grad(x0,y0,x1,y1,stops) {
      const g = c.createLinearGradient(x0,y0,x1,y1);
      for (const [t,color] of stops) g.addColorStop(t,color);
      return g;
    }
    function stroke(points,color,w=.014) { path(points,null,color,w); }
    function poly(points,fill) { path(points,fill); }
    function gridLine(a,b,color,w=.015) { stroke([project(...a),project(...b)],color,w); }
    function hand(x) { return (Math.sin(x*651.132+4.543)*347.893)%1; }

    // Crescent bevels and a deep sash, drawn in wall-local coordinates.
    function windowView() {
      const cx=2.48, cy=1.38, r=1.06;
      const patina=mix(brass,iron,.42);
      oval(cx+.035,cy+.075,r+.15,r+.15,'#201e2733');
      oval(cx,cy,r+.12,r+.12,grad(1.3,0,3.8,2.5,[[0,stock],[.28,brass],[.52,patina],[.8,brass],[1,iron]]));
      oval(cx,cy,r+.07,r+.07,grad(1,0,3,2,[[0,iron],[.48,patina],[1,stock]]));
      c.save(); c.beginPath(); c.arc(cx,cy,r,0,tau); c.clip();
      const left=cx-r,top=cy-r;
      rect(left,top,2*r,2*r,grad(0,top,0,cy+r,[[0,mix(sky,iron,.22)],[.7,sky],[1,stock]]));
      oval(cx+.48,cy-.29,.245,.245,mix(stock,'#fff5d9',.7));
      const mountain = themeId==='manuscript'||themeId==='binding'||themeId==='forest';
      if (mountain) {
        for(let band=0;band<3;band++) {
          const points=[[left-.1,2.7]];
          for(let i=0;i<=30;i++) {
            const x=left-.1+i*.083;
            const y=cy+.12+band*.22+.28*Math.sin(i*.22+band*2.7)+.09*Math.sin(i*.68+band*3)+.04*hand(i);
            points.push([x,y]);
          }
          points.push([cx+r+.2,2.7]); poly(points,mix(horizon,stock,.54-.22*band));
        }
      } else {
        // Etched harbor with three distinct planes; Archive is its silver-gelatin edition.
        rect(left,cy+.30,2*r,.93,mix(sky,stock,.36));
        for (let i=0;i<18;i++) {
          const x=left-.05+i*.13, h=.1+Math.abs(hand(i))*.19;
          rect(x,cy+.31-h,.127,h,mix(horizon,stock,.27));
          poly([[x-.012,cy+.31-h],[x+.07,cy+.26-h],[x+.14,cy+.31-h]],mix(horizon,stock,.18));
        }
        // Lithographed arch bridge, six cut-out spans.
        rect(left,cy+.47,2*r,.09,mix(horizon,iron,.2));
        for(let i=0;i<8;i++) {
          const x=left+i*.33;
          rect(x,cy+.51,.047,.18,horizon);
          c.beginPath(); c.arc(x+.18,cy+.67,.145,Math.PI,tau); finish(null,horizon,.035);
        }
        for(let j=0;j<20;j++) {
          const x=left+Math.abs(hand(j+13))*2, y=cy+.7+j%6*.05;
          rect(x,y,.11+Math.abs(hand(j+5))*.16,.012,mix(sky,'#ffffe8',.52));
        }
      }
      // Barrel shadow falls into rather than on top of the circular aperture.
      const recess=c.createRadialGradient(cx+.03,cy+.07,.75,cx,cy,1.08);
      recess.addColorStop(0,'#1e2c3100'); recess.addColorStop(.79,'#1e2c3100'); recess.addColorStop(1,'#1e262b66');
      oval(cx,cy,r,r,recess);
      c.restore();
      for(let j=0;j<8;j++) {
        const a=tau*(j+.5)/8, x=cx+Math.cos(a)*(r+.095), y=cy+Math.sin(a)*(r+.095);
        oval(x,y,.018,.018,patina); stroke([[x-.011,y-.007],[x+.011,y+.007]],stock,.008);
      }
      // Cast sill supports the presence cats without pretending an empty room is occupied.
      rect(1.18,2.57,2.64,.073,iron); rect(1.15,2.52,2.70,.06,brass);
      if (meHere || peerHere) {
        c.save(); c.translate(0,.54);
        if(meHere) cat(1.98,mix(iron,'#130e11',.4),false);
        if(peerHere) cat(2.84,themeId==='archive'?'#787971':'#b96c45',true);
        c.restore();
      }
    }
    function printSpecimen() {
      // Raised paper on a rag mount; a carved relief print uses a different
      // composition for each of the core editions instead of a recolor.
      c.save(); c.translate(.68,.27);
      rect(.07,.08,2,1.93,'#30262b33');
      rect(0,0,2,1.93,grad(0,0,2,1.93,[[0,stock],[.78,mix(stock,plaster,.42)],[1,plaster]]));
      c.save(); c.beginPath(); c.rect(.16,.15,1.68,1.40); c.clip();
      rect(.16,.15,1.68,1.4,mix(stock,plaster,.23));
      if(themeId==='archive'||themeId==='cyanotype') {
        const col=themeId==='archive'?iron:glaze;
        rect(.16,.15,1.68,1.4,col);
        for(let i=0;i<11;i++) stroke([[.19+i*.17,.15],[.19+i*.17,1.55]],mix(col,stock,.22),.008);
        for(let i=0;i<8;i++) stroke([[.16,.19+i*.18],[1.84,.19+i*.18]],mix(col,stock,.22),.008);
        c.save(); c.translate(1,.84); c.rotate(-.43);
        for(let i=0;i<7;i++) oval(-.26+i*.085,0,.39,.61,null,mix(stock,brass,i*.06),.018);
        stroke([[-.87,0],[.87,0]],stock,.022); c.restore();
      } else if (themeId==='manuscript'||themeId==='forest'||themeId==='binding') {
        stroke([[.29,1.61],[.64,1.07],[1.12,.60],[1.74,.22]],iron,.035);
        for(let i=0;i<10;i++) {
          const x=.38+i*.12,y=1.46-i*.13;
          c.save(); c.translate(x,y); c.rotate(i%2?-.7:.72);
          c.beginPath(); c.moveTo(0,0); c.quadraticCurveTo(-.12,-.16,0,-.38);
          c.quadraticCurveTo(.12,-.13,0,0); finish(mix(moss,iron,i%3*.15)); c.restore();
        }
        rect(1.47,1.23,.20,.21,glaze); stroke([[1.50,1.39],[1.59,1.27],[1.61,1.39]],stock,.019);
      } else {
        for(let i=0;i<8;i++) {
          const x=.64+i*.09, y=.57+i*.065;
          c.beginPath(); c.arc(x,y,.36,Math.PI,0); c.lineTo(x+.36,1.8);
          c.lineTo(x-.36,1.8); c.closePath(); finish(i%2?mix(glaze,stock,.30):glaze);
        }
        oval(1.54,.39,.19,.19,brass);
      }
      c.restore();
      rect(.16,1.68,.64,.035,iron); rect(.16,1.75,.42,.015,iron);
      for(let i=0;i<5;i++) rect(1.54+i*.045,1.68,.018,.08,iron);
      c.restore();
      // Real drawers, with slivers of daylight and brass thumb pulls.
      for(let j=0;j<3;j++) {
        const x=3+j*.43;
        rect(x+.04,.33,.32,1.89,'#29282c29');
        rect(x,.30,.32,1.88,grad(x,.30,x+.32,.30,[[0,stock],[.12,brass],[.26,oak],[1,mix(oak,iron,.22)]]));
        for(let k=0;k<6;k++) {
          const y=.38+k*.29;
          rect(x+.05,y,.22,.20,mix(oak,plaster,k%3*.14));
          rect(x+.09,y+.072,.13,.025,brass);
        }
      }
    }
    function wall(left) {
      c.save();
      const [x,y]=project(0,left?5:0,3);
      c.transform(left?v:u,(left?-u:v)*elevation,0,vertical,x,y);
      const face=left ? mix(plaster,oak,.26) : stock;
      rect(0,0,5,3,grad(0,3,4,0,[[0,mix(face,iron,.17)],[.58,face],[1,mix(face,stock,.65)]]));
      // Blind channels in a poured plaster shell; understated, directional grain.
      for(let i=0;i<56;i++) {
        const px=Math.abs(hand(i+154))*5, py=Math.abs(hand(i+61))*3;
        rect(px,py,.012+Math.abs(hand(i+58))*.24,.009,'#fff9e516');
      }
      for(let i=1;i<6;i++) {
        const xx=i*.84;
        rect(xx,0,.012,3,'#2d282b17'); rect(xx+.014,0,.013,3,'#fffae827');
      }
      rect(0,2.87,5,.13,mix(oak,iron,.32));
      rect(0,2.85,5,.025,mix(oak,stock,.3));
      rect(0,0,5,.042,mix(face,stock,.8));
      if(left) windowView(); else printSpecimen();
      c.restore();
    }
    function floor() {
      c.save(); c.transform(u,v*elevation,-v,u*elevation,0,0);
      // A set of wide terrazzo slabs. Deterministic chips avoid shimmer on drag.
      rect(0,0,5,5,ground);
      for(let i=0;i<5;i++)for(let j=0;j<5;j++) {
        rect(i+.008,j+.008,.984,.984,mix(ground,plaster,.05*((i*2+j*3)%4)));
        rect(i,j,.013,1,mix(ground,iron,.19));
        rect(i,j,1,.013,mix(ground,iron,.21));
      }
      for(let i=0;i<155;i++) {
        const x=.035+Math.abs(hand(i+14))*4.93,y=.035+Math.abs(hand(i+411))*4.93,s=.01+.012*(i%3);
        poly([[x-s,y],[x,y-s*.45],[x+s*.69,y+s*.5]],i%2?'#ffffff30':'#4c44341a');
      }
      // Floor inlay is bespoke for an edition, never an occupied cell.
      for(const inset of [.21,.27]) {
        const ink=inset===.21?mix(ground,brass,.72):mix(ground,brass,.42);
        stroke([[inset,inset],[5-inset,inset],[5-inset,5-inset],[inset,5-inset],[inset,inset]],ink,.017);
      }
      const insetShadow=grad(0,0,0,.73,[[0,'#25272c42'],[.30,'#25272c19'],[1,'#25272c00']]);
      rect(0,0,5,.73,insetShadow);
      rect(0,0,.73,5,grad(0,0,.73,0,[[0,'#29262c45'],[1,'#29262c00']]));
      c.beginPath(); c.rect(0,0,5,5); c.clip();
      c.save(); c.translate(1.45,2.49); c.transform(1.11,-.22,.25,.69,0,0);
      c.scale(1.27,1.36);
      const sun=themeId==='archive'?'#fbf8dc':'#fff0bf', projectedSun=c.createRadialGradient(-.04,-.05,.1,0,0,1.12);
      projectedSun.addColorStop(0,sun+'7d'); projectedSun.addColorStop(.75,sun+'66');
      projectedSun.addColorStop(.87,sun+'42'); projectedSun.addColorStop(1,sun+'00');
      oval(0,0,1.12,1.12,projectedSun);
      c.restore(); c.restore();
    }
    function interior() {
      const [a,b]=project(2.5,2.5,-.4);
      // Contact and penumbra; avoid large shadowBlur per pointer movement.
      c.save(); c.translate(a+.07,b+.04); c.scale(1,.46);
      const sh=c.createRadialGradient(0,0,1.22,0,0,3.52);
      sh.addColorStop(0,'#1b20275e'); sh.addColorStop(.62,'#1b20272f'); sh.addColorStop(1,'#1b202700');
      oval(0,0,3.52,3.52,sh); c.restore();
      box(0,0,-.36,5,5,.11,iron);
      box(0,0,-.25,5,5,.034,brass);
      box(0,0,-.216,5,5,.215,mix(stock,oak,.54));
      // Machined laminate front edge, with registration grooves.
      for(let i=0;i<6;i++) {
        const z=-.04-i*.029;
        gridLine([0,5,z],[5,5,z],mix(oak,iron,.24),.009);
        gridLine([5,0,z],[5,5,z],mix(oak,stock,.14),.008);
      }
      floor(); wall(true); wall(false);
      box(-.09,-.09,0,.095,.095,3.05,mix(oak,stock,.38));
      box(-.105,-.105,2.99,.115,5.1,.07,stock);
      box(-.105,-.105,2.99,5.1,.115,.07,stock);
      // Exposed honeycomb/wood cross sections at the open edges.
      box(-.105,4.96,0,.132,.052,3.04,plaster);
      box(4.96,-.105,0,.052,.132,3.04,plaster);
      for(let i=0;i<15;i++) {
        gridLine([-.082,5.015,i*.208],[.022,5.015,i*.208],oak,.012);
        gridLine([5.015,-.09,i*.208],[5.015,.022,i*.208],oak,.013);
      }
    }
    // Stack turned profiles around a shared Z axis. Only the near (visible)
    // hemisphere is filled, lit from the left with a restrained metal highlight.
    function turned(x,y,profile,col,metal=false) {
      const n=18, start=Math.atan2(u,v)-Math.PI/2;
      for(let j=1;j<profile.length;j++) {
        const [z0,r0]=profile[j-1],[z1,r1]=profile[j];
        for(let i=0;i<n;i++) {
          const a=start+Math.PI*i/n, b=start+Math.PI*(i+1)/n;
          const p=(ang,z,r)=>project(x+r*Math.cos(ang),y+r*Math.sin(ang),z);
          const f=i/n, shadow=.10+.31*f;
          let shade=mix(col,iron,shadow);
          if(metal) shade=mix(shade,stock,.56*Math.exp(-((f-.25)**2)/.012));
          else shade=mix(shade,stock,.16*(1-f));
          poly([p(a,z0,r0),p(b,z0,r0),p(b,z1,r1),p(a,z1,r1)],shade);
        }
      }
      const [z,r]=profile[profile.length-1], [sx,sy]=project(x,y,z);
      oval(sx,sy,r,r*elevation,mix(col,stock,.28));
    }
    function chair(x,y) {
      const cloth = themeId==='archive'?mix(iron,stock,.35):glaze;
      for(const dx of [-.31,.27])for(const dy of [-.27,.28])
        turned(x+dx,y+dy,[[0,.037],[.29,.047]],oak);
      box(x-.37,y-.31,.21,.76,.62,.06,mix(brass,iron,.28));
      box(x-.37,y-.31,.27,.76,.62,.17,cloth);
      box(x-.34,y-.28,.43,.70,.58,.057,mix(cloth,stock,.17));
      // A sloping bent-plywood and linen back, separately drawn near/far lips.
      for(const dx of [-.27,.27]) gridLine([x+dx,y-.19,.28],[x+dx,y-.39,.87],oak,.051);
      const points=[[x-.37,y-.27,.48],[x+.37,y-.27,.48],[x+.37,y-.42,.92],[x-.37,y-.42,.92]];
      poly(points.map(p=>project(...p)),mix(cloth,stock,.29));
      gridLine([x-.36,y-.42,.92],[x+.36,y-.42,.92],mix(oak,stock,.3),.038);
      for(let i=0;i<8;i++) {
        const h=i*.046;
        gridLine([x-.335,y-.282-h*.35,.51+h],[x+.33,y-.282-h*.35,.51+h],mix(cloth,stock,.22),.013);
      }
      for(const dx of [-.385,.37]) {
        turned(x+dx,y+.20,[[.28,.022],[.58,.024]],brass,true);
        box(x+dx-.029,y-.26,.57,.065,.54,.04,oak);
      }
    }
    function present(x,y) {
      box(x-.37,y-.29,.01,.74,.58,.45,plaster);
      box(x-.395,y-.305,.44,.79,.61,.09,mix(stock,brass,.3));
      const ribbon=mix(glaze,stock,.09);
      box(x-.059,y-.311,.528,.118,.63,.009,ribbon);
      box(x-.397,y-.044,.529,.797,.088,.009,ribbon);
      poly([[x-.059,y+.293,.44],[x+.059,y+.293,.44],[x+.059,y+.293,0],[x-.059,y+.293,0]].map(p=>project(...p)),ribbon);
      poly([[x+.372,y-.044,.44],[x+.372,y+.044,.44],[x+.372,y+.044,0],[x+.372,y-.044,0]].map(p=>project(...p)),mix(ribbon,iron,.28));
      const [a,b]=project(x,y,.565);
      oval(a,b+.015,.101,.060,mix(glaze,iron,.22)); oval(a,b,.088,.054,glaze);
      stroke([[a-.037,b],[a,b-.027],[a+.036,b]],brass,.012);
    }
    function pressCard(item,x,y) {
      // Printed slip leans on a small brass gallery holder. Use wall-aligned
      // projection so changing azimuth also changes the photograph's perspective.
      const sheet=themeId==='archive'?'#d5d4cb':'#f3edda';
      box(x-.38,y-.11,.015,.76,.21,.096,mix(oak,brass,.35));
      gridLine([x-.24,y-.04,.08],[x-.24,y-.13,.56],brass,.045);
      c.save();
      const p=project(x-.38,y-.18,.89);
      c.transform(u,v*elevation,-v*.14,vertical+u*elevation*.14,p[0],p[1]);
      rect(.025,.025,.78,.82,iron); rect(0,0,.78,.82,sheet);
      const nick=mix(glaze,iron,.18);
      if(item.kind==='photo') {
        rect(.055,.058,.67,.57,mix(sky,iron,.3));
        const image=photos.get(item.id);
        if(image?.naturalWidth) {
          const size=Math.min(image.naturalWidth,image.naturalHeight);
          c.drawImage(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size,.055,.058,.67,.57);
        }
        rect(.059,.71,.29,.020,oak);
      } else if(item.kind==='moment') {
        rect(0,0,.78,.20,nick);
        for(const z of [.16,.59]) { rect(z,-.04,.04,.14,iron); oval(z+.018,.095,.032,.030,brass); }
        for(let i=0;i<4;i++)for(let j=0;j<3;j++)
          rect(.103+i*.16,.295+j*.152,.08,.037,i===2&&j===1?glaze:oak);
        oval(.459,.46,.085,.067,null,nick,.022);
      } else {
        rect(.06,.080,.15,.035,nick); rect(.06,.145,.54,.024,oak);
        for(let i=0;i<4;i++) rect(.075,.29+i*.069,i===2?.37:.56,.015,i===0?iron:oak);
        oval(.59,.65,.092,.093,nick); oval(.59,.65,.055,.055,null,brass,.014);
        poly([[.66,0],[.78,0],[.78,.11]],mix(sheet,oak,.37));
      }
      c.restore();
    }
    function paintItem(item) {
      const x=item.x+.5,y=item.y+.5,[a,b]=project(x,y);
      const tall=['lamp','plant'].includes(item.kind);
      c.save();
      const long = tall ? .77 : item.kind==='chair' ? .61 : .39;
      const [endX,endY]=project(x+long,y+.21);
      const ax=endX-a, ay=endY-b;
      c.translate(a+ax*.52,b+ay*.52);
      c.rotate(Math.atan2(ay,ax)); c.scale(.34+Math.hypot(ax,ay)*.66,.15);
      const penumbra=c.createRadialGradient(-.3,0,.03,0,0,1);
      penumbra.addColorStop(0,'#332e384b'); penumbra.addColorStop(.63,'#332e382c'); penumbra.addColorStop(1,'#332e3800');
      oval(0,0,1,1,penumbra); c.restore();
      c.save(); c.translate(a+.04,b+.016); c.scale(1,.35);
      const shade=c.createRadialGradient(0,0,.08,0,0,.60); shade.addColorStop(0,'#2c252c66'); shade.addColorStop(.60,'#2c252c32'); shade.addColorStop(1,'#2c252c00');
      oval(0,0,.60,.60,shade); c.restore();
      if(item.kind==='gift') return present(x,y);
      if(item.kind==='chair') return chair(x,y);
      if(item.kind==='lamp') {
        turned(x,y,[[0,.22],[.055,.25],[.10,.18],[.115,.12]],iron,true);
        turned(x,y,[[.105,.036],[.87,.026]],brass,true);
        const [ax,ay]=project(x,y,.91); light(ax,ay,.68,'#ffe6a43d');
        turned(x,y,[[.77,.38],[.81,.38],[1.24,.19],[1.255,.16]],stock);
        // Pleated linen silhouette with a rolled metal finial.
        for(let i=1;i<13;i++) {
          const theta=Math.atan2(u,v)-Math.PI/2+i*Math.PI/14,cx=Math.cos(theta),sy=Math.sin(theta);
          stroke([project(x+.37*cx,y+.37*sy,.81),project(x+.185*cx,y+.185*sy,1.24)],mix(plaster,oak,.30),.013);
        }
        turned(x,y,[[1.25,.073],[1.30,.045]],brass,true);
      } else if(item.kind==='plant') {
        turned(x,y,[[.015,.145],[.063,.21],[.32,.28],[.48,.21],[.51,.19]],glaze);
        const [px,py]=project(x,y,.509); oval(px,py,.152,.070,iron);
        for(let i=0;i<9;i++) {
          const theta=i*2.39, r=.2+(i%3)*.06, z=.89+(i%4)*.105;
          const bx=x+Math.cos(theta)*r,by=y+Math.sin(theta)*r;
          const root=project(x,y,.48),point=project(bx,by,z),mid=project((bx+x)/2,(by+y)/2,(z+.44)/2);
          stroke([root,mid,point],mix(moss,iron,.35),.017);
          const [sx,sy]=point, side=Math.cos(theta-angle)>=0?1:-1;
          c.beginPath(); c.moveTo(sx,sy+.14); c.quadraticCurveTo(sx+side*.22,sy+.09,sx+side*.245,sy-.12);
          c.quadraticCurveTo(sx+.05*side,sy-.107,sx,sy+.14); finish(mix(moss,i%2?stock:iron,.19));
          stroke([[sx,sy+.12],[sx+side*.19,sy-.07]],mix(moss,stock,.4),.012);
        }
      } else if(item.kind==='record') {
        // Working miniature turntable, not a floating icon.
        box(x-.42,y-.32,.01,.84,.64,.20,oak);
        box(x-.395,y-.30,.20,.79,.60,.055,iron);
        turned(x-.075,y-.012,[[.255,.25],[.287,.27],[.30,.26]],iron);
        const [vx,vy]=project(x-.075,y-.012,.305);
        for(let i=0;i<4;i++) oval(vx,vy,.11+i*.034,(.11+i*.034)*elevation,null,mix(iron,stock,.24),.009);
        oval(vx,vy,.09,.09*elevation,glaze); oval(vx,vy,.018,.014,brass);
        const points=[[x+.30,y-.19,.32],[x+.32,y+.014,.32],[x+.17,y+.12,.32]];
        stroke(points.map(q=>project(...q)),brass,.035);
        turned(x+.30,y-.19,[[.25,.045],[.33,.038]],brass,true);
        // An open sleeve sits behind the platter, preserving the tall touch silhouette.
        const ps=[[x-.37,y-.290,.24],[x+.32,y-.290,.24],[x+.32,y-.40,.82],[x-.37,y-.40,.82]].map(q=>project(...q));
        poly(ps,mix(glaze,stock,.33)); stroke([ps[3],ps[2]],brass,.025);
        const [sx,sy]=project(x-.018,y-.349,.54);
        oval(sx,sy,.14*Math.max(.47,u),.15,mix(glaze,iron,.14)); oval(sx,sy,.045,.045,brass);
      } else pressCard(item,x,y);
    }

    // Orthographic instances share identical lighting and azimuth at every
    // floor cell. Rasterise each object once per camera change: a crowded
    // cabinet can contain 25 lamps without drawing thousands of faces per drag.
    // User photos remain live and are never copied into this per-view art cache.
    function drawItem(item) {
      const [x,y]=project(item.x+.5,item.y+.5);
      hits.push({id:item.id,x,y,h:['lamp','plant'].includes(item.kind)?1.19:.84});
      if (item.kind==='photo') return paintItem(item);
      let token=tokens.get(item.kind);
      const left=1.12, top=1.61;
      if (!token) {
        token=document.createElement('canvas');
        token.width=Math.ceil(2.42*pixels); token.height=Math.ceil(2.24*pixels);
        c=token.getContext('2d');
        try {
          c.setTransform(pixels,0,0,pixels,left*pixels,top*pixels);
          c.lineJoin=c.lineCap='round';
          paintItem({...item,x:-.5,y:-.5});
        } finally { c=main; }
        tokens.set(item.kind,token);
      }
      c.drawImage(token,x-left,y-top,token.width/pixels,token.height/pixels);
    }

    function free([x,y]) {
      return x>=0 && y>=0 && x<5 && y<5 && !items.some(i=>i.x===x && i.y===y);
    }

    function draw() {
      frame = null;
      const w=canvas.clientWidth, h=canvas.clientHeight;
      if (!w || !h) return;
      const ratio=Math.min(window.devicePixelRatio || 1, 2.5, 1440/Math.max(w,h));
      const width=Math.round(w*ratio), height=Math.round(h*ratio);
      if (canvas.width!==width || canvas.height!==height) {
        canvas.width=width;
        canvas.height=height;
      }
      c.resetTransform();
      c.clearRect(0,0,width,height);
      palette();
      materials();
      c.lineJoin = c.lineCap = 'round';
      u=Math.cos(angle);
      v=Math.sin(angle);
      scale=Math.min(w/7.71,h/7.08);
      pixels=scale*ratio;
      const space=[themeId,angle,pixels].join('/');
      if (tokenSpace!==space) { tokens.clear(); tokenSpace=space; }
      ox=w/2-(u-v)*2.5*scale;
      oy=h/2-(2.5*(u+v)*elevation-1.32*vertical)*scale;
      c.setTransform(scale*ratio,0,0,scale*ratio,ox*ratio,oy*ratio);
      interior();
      const active=gesture?.id ?? selectedId;
      if (active) {
        for(let x=0;x<5;x++) for(let y=0;y<5;y++) {
          const i=items.find(it=>it.x===x && it.y===y);
          if(i && i.id!==active) continue;
          const target=gesture?.target;
          const highlight=(i && !gesture?.drag) || (x===target?.[0] && y===target[1]);
          const p=[[0,0],[1,0],[1,1],[0,1]].map(([dx,dy])=>project(x+dx,y+dy));
          if (highlight) {
            path(p,accent+'99',shade,.12);
            path([...p,p[0]],null,white,.07);
          } else {
            path(p,white+'0e',white+'4d',.02);
            oval(...project(x+.5,y+.5),.084,.055,white,shade,.018);
          }
        }
      }
      hits=[];
      const sorted = items.slice().sort((a,b)=>(a.x-b.x)*v+(a.y-b.y)*u);
      const moving=gesture?.drag && gesture.id;
      for(const item of sorted) if (item.id!==moving) drawItem(item);
      if (moving) {
        const item=items.find(i=>i.id===moving);
        if (!item) return;
        c.save();
        c.translate((gesture.baseX-ox)/scale,(gesture.baseY-oy)/scale);
        drawItem({...item,x:-.5,y:-.5});
        c.restore();
      }
    }

    function requestDraw() {
      if (!closed && frame == null) frame=requestAnimationFrame(draw);
    }
    function position(event) {
      const r=canvas.getBoundingClientRect();
      return [(event.clientX-r.left)*canvas.clientWidth/r.width,
        (event.clientY-r.top)*canvas.clientHeight/r.height];
    }

    function down(event) {
      if (gesture || !scale || event.button!==0 || !event.isPrimary) return;
      const [x,y]=position(event);
      const hit=hits.slice().reverse().find(p=>Math.abs(p.x-(x-ox)/scale)<.48 &&
        p.y-(y-oy)/scale< p.h && p.y-(y-oy)/scale>-.13);
      gesture={pointer:event.pointerId,id:hit?.id,startX:x,startY:y,angle};
      // Retain the exact grip relative to the projected foot, even near the top of a tall item.
      if (hit) {
        gesture.gripX=x-(ox+hit.x*scale);
        gesture.gripY=y-(oy+hit.y*scale);
      }
      canvas.setPointerCapture(event.pointerId);
    }
    function drag(event) {
      if (event.pointerId!==gesture?.pointer) return;
      const [x,y]=position(event);
      const dx=x-gesture.startX, dy=y-gesture.startY;
      // A fingertip rarely lifts at exactly the contact point. Allow a small
      // movement in CSS pixels before treating a tap as a drag.
      const slop = event.pointerType === 'touch' ? 8 : event.pointerType === 'pen' ? 4 : 3;
      if (!gesture.drag && Math.hypot(dx,dy)<(gesture.id ? slop : Math.max(6, slop))) return;
      gesture.drag=true;
      if (!gesture.id) {
        angle=Math.max(.43,Math.min(1.14,gesture.angle+dx/scale*.23));
      } else {
        gesture.baseX=x-gesture.gripX;
        gesture.baseY=y-gesture.gripY;
        const target=cell(gesture.baseX,gesture.baseY);
        gesture.target=free(target) ? target : null;
      }
      requestDraw();
    }
    function up(event) {
      if (event.pointerId!==gesture?.pointer) return;
      drag(event);
      const old=gesture;
      gesture=null;
      requestDraw();
      if (old.drag) {
        if (old.target) move(old.id,...old.target);
      } else if (old.id) select(old.id);
      else if (selectedId) {
        const target=cell(old.startX,old.startY);
        if (free(target)) move(selectedId,...target);
      }
    }
    function cancel(event) {
      if (gesture?.pointer!==event.pointerId) return;
      gesture=null;
      requestDraw();
    }

    const resize=new ResizeObserver(requestDraw);
    resize.observe(canvas);
    const theme=new MutationObserver(requestDraw);
    theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    canvas.addEventListener('pointerdown',down);
    canvas.addEventListener('pointermove',drag);
    canvas.addEventListener('pointerup',up);
    canvas.addEventListener('pointercancel',cancel);
    canvas.addEventListener('lostpointercapture',cancel);

    function update(state) {
      if (closed) return;
      ({items,selectedId,meHere,peerHere}=state);
      for(const [id,img] of photos) {
        if (!items.some(i=>i.id===id && i.photo===img.src)) {
          img.onload=null;
          photos.delete(id);
        }
      }
      for(const item of items) {
        if (item.kind!=='photo' || photos.has(item.id) ||
            !item.photo?.startsWith('data:image/jpeg;base64,')) continue;
        const img=new Image();
        photos.set(item.id,img);
        img.onload=requestDraw;
        img.src=item.photo;
      }
      requestDraw();
    }

    function destroy() {
      closed=true;
      resize.disconnect();
      theme.disconnect();
      if (frame!=null) cancelAnimationFrame(frame);
      for (const img of photos.values()) img.onload=null;
      photos.clear();
      tokens.clear();
      items=[];
      hits=[];
      gesture=null;
      canvas.width=0;
      canvas.remove();
    }
    return {update,destroy};
  }
  window.MeshtRoomScene = Object.freeze({mount});
})();
