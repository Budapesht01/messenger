/* Mesht ROOM — orthographic paper theatre. Draw only when the view changes. */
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
    const c = canvas.getContext('2d');
    const photos = new Map();
    const tau = 2 * Math.PI;
    const elevation = .52, vertical = Math.sqrt(1 - elevation ** 2);
    let angle = Math.PI / 4, u, v, scale, ox, oy;
    let items = [], selectedId, meHere, peerHere, hits = [];
    let gesture, frame, closed = false;
    let paper, ink, accent, line, muted, wood, timber, shade, red, wheat, dark;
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
      paper = color('paper', '#fffaf0');
      ink = color('ink', '#33271c');
      accent = color('accent', '#8d2b35');
      muted = color('muted', '#6d5946');
      line = color('line', '#c8b699');
      dark = parseInt(paper.slice(1,3),16) < 120;
      wood = mix(paper, '#c1824c', dark ? .36 : .52);
      timber = mix(wood, black, dark ? .26 : .48);
      shade = mix(timber, black, .65);
      wheat = mix(white, '#df9744', .59);
      red = mix(accent, '#973239', dark ? .38 : .18);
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

    // Curved paper cutout and recessed sash on the left wall.
    function windowView() {
      function arch() {
        c.beginPath();
        c.arc(2.4,1.24,1.1,Math.PI,tau);
        c.lineTo(3.5,2);
        c.lineTo(1.3,2);
        c.closePath();
      }
      arch();
      finish(null,timber,.22);
      c.save();
      c.clip();
      const sky = c.createLinearGradient(0,.15,0,1.92);
      sky.addColorStop(0, dark ? '#1e2844' : '#81b5be');
      sky.addColorStop(1, dark ? '#c77a77' : '#ffe7b5');
      rect(1.3,.14,2.2,1.9,sky);
      light(2.84,.93,.6,'#ffe7a7b0');
      oval(2.84,.93,.22,.22,white);
      for (let i=0;i<13;i++) oval(1.45+i*.17,.42+(i*19%11)*.065,.017,.017,white);
      path([[1.25,1.45],[1.84,.93],[2.5,1.42],[3.25,1.15],[3.6,1.45],[3.6,2],[1.25,2]],dark?'#634e74':'#99b1a2');
      path([[1.25,1.52],[2,1.72],[2.35,1.45],[3.6,1.2],[3.6,2],[1.25,2]],dark?'#454065':'#729083');
      for (let i=0;i<13;i++) {
        const x=1.31+i*.18;
        path([[x-.21,2],[x,1.25+(i*17%7)*.09],[x+.21,2]],dark?'#2f3448':'#3e665c');
      }
      rect(2.365,.08,.07,2,timber);
      rect(1.3,1.17,2.2,.06,timber);
      c.restore();
      arch();
      finish(null,wood,.058);
      rect(1.08,1.98,2.64,.15,timber);
      rect(1.08,1.98,2.64,.05,wood);
      if (meHere) cat(1.98,'#352932',false);
      if (peerHere) cat(2.84,'#bd5e32',true);
    }

    function shelf() {
      // Gilt frame, print and pocket sun.
      rect(2.91,.37,1.48,1.79,timber);
      rect(2.97,.43,1.36,1.67,wheat);
      rect(3,.46,1.3,1.61,white);
      rect(3.12,.58,1.06,1.37,mix(wood,accent,.5));
      oval(3.66,1.04,.29,.29,'#ffde8a');
      path([[3.12,1.5],[3.45,1.25],[4.18,1.74],[4.18,1.95],[3.12,1.95]],red);
      path([[3.12,1.84],[4.18,1.27],[4.18,1.95],[3.12,1.95]],shade);
      rect(.41,1.68,2,.19,'#29182533');
      rect(.41,1.62,2,.13,timber);
      rect(.41,1.62,2,.048,wood);
      [red, '#517061', wood, muted, wheat, accent].forEach((fill,i) => {
        const h = .46 + .08 * (i*3%5), x = .56+i*.145;
        rect(x,1.62-h,.135,h,fill);
        rect(x,1.7-h,.135,.026,white);
        rect(x,1.53,.135,.026,white);
      });
      path([[1.7,1.23],[2.21,1.23],[2.14,1.62],[1.78,1.62]],'#bb6849');
      rect(1.66,1.2,.59,.09,'#f1bc8a');
      for (let i=0;i<13;i++) {
        const x = 1.94+Math.sin(i*7)*.37, y=1.09-Math.cos(i*7)*.22;
        oval(x,y,.135,.132,i%2 ? '#406355' : '#759464');
      }
      for (let i=0;i<8;i++) oval(2.29+.065*Math.sin(i*4),1.3+i*.094,.088,.09,i%2 ? '#557248' : '#86995c');
    }

    function wall(left) {
      c.save();
      const [x,y] = project(0,left?5:0,3);
      c.transform(left?v:u,(left?-u:v)*elevation,0,vertical,x,y);
      const face = mix(paper,wood,left ? .38 : .13);
      rect(0,0,5,3,face);
      for(let i=0;i<25;i++) rect(i*.2,0,.065,3,dark?'#fff3c906':'#764b2a09');
      rect(0,2.31,5,.65,mix(face,line,.41));
      for(let i=0;i<8;i++) rect(.3+i*.625,2.31,.04,.69,mix(face,timber,.32));
      rect(0,2.29,5,.078,wood);
      rect(0,2.88,5,.12,timber);
      rect(0,0,5,.076,timber);
      rect(left?0:4.89,0,.11,3,timber);
      if (left) windowView(); else shelf();
      c.restore();
    }

    function floor() {
      c.save();
      c.transform(u,v*elevation,-v,u*elevation,0,0);
      // Parquet and woven rug.
      for (let i=0;i<15;i++) {
        const y = i/3;
        rect(0,y,5,1/3,mix(wood,timber,.04*(i*7%5)));
        rect(0,y,5,.013,timber);
        for (let j=i%3*.72+.2;j<5;j+=2.16) rect(j,y,.015,1/3,timber);
        for (let j=0;j<7;j++) rect(j*.72,y+.065+(j*13+i*5)%9*.022,.43,.01,'#fce4b33b');
      }
      for (let i=0;i<32;i++) rect(.63+i*.117,.62,.045,3.8,wheat);
      const yarn = mix(timber,red,.8);
      rect(.55,.75,3.9,3.5,yarn);
      rect(.61,.81,3.78,3.38,wheat);
      rect(.65,.85,3.7,3.3,yarn);
      rect(.84,1.04,3.32,2.92,wood);
      rect(.87,1.07,3.26,2.86,mix(red,timber,.39));
      for (let i=0;i<20;i++) for (const y of [.94,4.06]) {
        const x = .79+i*.18;
        path([[x-.07,y],[x,y-.065],[x+.07,y],[x,y+.065]],wood);
      }
      c.translate(2.5,2.5);
      for (const r of [1.32,1.28,.97,.88,.29]) {
        path([[-r,0],[0,-r],[r,0],[0,r],[-r,0]],null,r===.97 ? wheat : wood,.033);
      }
      for (let i=0;i<8;i++) {
        path([[0,.32],[.125,.48],[0,.66],[-.125,.48]],wood);
        c.rotate(Math.PI/4);
      }
      c.restore();
      c.save();
      c.transform(u,v*elevation,-v,u*elevation,0,0);
      if (!dark) {
        for(const y of [1.54,2.47]) path([[0,y],[0,y+.87],[4.18,y-.4],[4.18,y-1.27]],'#ffefb532');
      }
      rect(0,0,.25,5,'#35242417');
      rect(0,0,5,.15,'#35242417');
      c.restore();
    }

    function interior() {
      oval(...project(2.5,2.5,-.51),3.22,1.56,'#2d151717');
      box(0,0,-.34,5,5,.16,timber);
      box(0,0,-.18,5,5,.18,wood);
      floor();
      wall(true);
      wall(false);
      box(-.12,-.12,0,.2,.2,3.08,timber);
      box(-.12,0,3,.2,5,.09,wood);
      box(0,-.12,3,5,.2,.09,wood);
      box(-.12,4.93,0,.2,.12,3,timber);
      box(4.93,-.12,0,.12,.2,3,timber);
      for(const left of [true,false]) {
        const lights = [];
        for(let i=0;i<=10;i++) {
          const t = i/2;
          const p = project(left ? .05 : t, left ? t : .05, 2.98-.3*Math.sin(t*Math.PI/5));
          lights.push(p);
        }
        path(lights,null,shade,.016);
        for(const [x,y] of lights.slice(1,-1)) {
          light(x,y+.05,.21,'#ffd56aac');
          oval(x,y+.05,.042,.055,'#fff6b8');
        }
      }
    }

    function chair(x,y) {
      for (const dx of [-.29,.29]) for(const dy of [-.29,.29]) box(x+dx,y+dy,0,.09,.09,.25,timber);
      box(x-.41,y-.34,.18,.82,.72,.24,red);
      box(x-.4,y-.38,.35,.8,.2,.64,mix(red,white,.17));
      box(x-.31,y-.17,.41,.62,.55,.13,mix(red,white,.28));
      for (const dx of [-.41,.25]) box(x+dx,y-.22,.35,.16,.63,.3,mix(red,white,.09));
      box(x-.22,y-.16,.52,.36,.15,.32,wheat);
    }

    function present(x,y) {
      box(x-.33,y-.33,0,.66,.66,.55,red);
      box(x-.37,y-.37,.51,.74,.74,.14,mix(red,white,.18));
      for (const front of [true,false]) {
        const ribbon = (s,z) => front ? project(x+s,y+.33,z) : project(x+.33,y+s,z);
        path([ribbon(-.062,0),ribbon(.062,0),ribbon(.062,.51),ribbon(-.062,.51)],
          front ? wheat : mix(wheat,timber,.32));
        const [w,d] = front ? [.124,.75] : [.75,.124];
        box(x-w/2,y-d/2,.51,w,d,.15,wheat);
      }
      const [a,b] = project(x,y,.66);
      for (const dx of [-.1,.1]) oval(a+dx,b-.05,.103,.08,null,wheat,.058);
      oval(a,b,.055,.05,white);
    }

    function card(item) {
      c.save();
      c.transform(1,-.09,.04,1,0,0);
      rect(-.32,-.8,.72,.77,timber);
      rect(-.37,-.83,.72,.77,white);
      const image = photos.get(item.id);
      if (item.kind==='photo') {
        rect(-.32,-.78,.62,.55,muted);
        if (image?.naturalWidth) {
          const size = Math.min(image.naturalWidth,image.naturalHeight);
          c.drawImage(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size,-.32,-.78,.62,.55);
        }
      } else if (item.kind==='moment') {
        rect(-.37,-.83,.72,.21,red);
        for(const x of [-.21,.19]) rect(x,-.89,.044,.16,timber);
        for(const x of [-.1,.08]) oval(x,-.42,.114,.11,'#b82f46');
        path([[-.21,-.39],[.19,-.39],[-.01,-.18]],'#b82f46');
      } else {
        for(let i=0;i<4;i++) rect(-.29,-.62+i*.096,i%2 ? .38 : .53,.036,timber);
        rect(-.16,-.905,.32,.16,'#dbad6bd4');
        oval(.17,-.22,.095,.095,'#b82f46');
      }
      c.restore();
    }

    function drawItem(item) {
      const x=item.x+.5, y=item.y+.5;
      const [a,b] = project(x,y);
      const tall = ['lamp','plant'].includes(item.kind);
      hits.push({id:item.id,x:a,y:b,h:tall?1.19:.84});
      oval(a,b,.49,.176,'#160d1744');
      oval(a,b,.36,.132,'#160d1740');
      if (item.kind==='gift') return present(x,y);
      if (item.kind==='chair') return chair(x,y);
      c.save();
      c.translate(a,b);
      if (item.kind==='plant') {
        for(let i=0;i<7;i++) {
          c.save();
          c.translate(0,-.36);
          c.rotate((i-3)*.33);
          rect(-.019,-.57,.038,.58,'#477053');
          oval(0,-.48-i%3*.09,.114,.252,i%2 ? '#38604e' : '#8daa58','#274939',.022);
          rect(-.012,-.65,.024,.22,'#adc874');
          c.restore();
        }
        path([[-.3,-.4],[.3,-.4],[.21,-.01],[-.21,-.01]],'#bd623e');
        oval(0,-.03,.22,.07,'#bd623e');
        path([[.13,-.39],[.25,-.39],[.18,-.034],[.093,-.034]],'#9b4936');
        rect(-.32,-.46,.64,.12,'#efaa78');
      } else if (item.kind==='lamp') {
        light(0,-.86,1.11,'#ffb63190');
        oval(0,-.065,.264,.098,timber);
        oval(0,-.1,.26,.09,wheat);
        rect(-.034,-1,.068,.92,timber);
        oval(0,-.82,.38,.1,'#fffec7');
        path([[-.38,-.82],[-.22,-1.27],[.22,-1.27],[.38,-.82]],'#ffda83',timber,.024);
        path([[.21,-1.26],[.36,-.84],[.16,-.84],[.1,-1.26]],'#f6ac54');
        oval(0,-1.27,.22,.052,wheat,timber);
        light(0,-.92,.51,'#fff8c59d');
      } else if (item.kind==='record') {
        rect(-.32,-.17,.64,.15,timber);
        oval(0,-.48,.415,.42,mix(black,ink,.055),wheat,.028);
        for (const r of [.36,.31,.26]) oval(0,-.48,r,r,null,'#65555a',.023);
        oval(0,-.48,.18,.18,red,wheat);
        oval(0,-.48,.044,.044,white);
      } else card(item);
      c.restore();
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
      c.lineJoin = c.lineCap = 'round';
      u=Math.cos(angle);
      v=Math.sin(angle);
      scale=Math.min(w/7.71,h/7.08);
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
