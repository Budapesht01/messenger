/* Mesht cabinet. Original miniature scenes in 4:1; no fonts, network,
   external imagery, per-frame animation, or GL context required. */
(() => {
  'use strict';
  const C = [
    ['Цепи',['Якорная бухта','Двойная петля','Кольчуга','Цепной мост','Золотой узел','Ритм натяжения','Морской трос','Разомкнутая цепь','Перекрёсток','Медальон']],
    ['Ванитас',['Лунный череп','Череп ворона','Бараньи рога','Маска кота','Тихий реликварий','Олень в сумерках','Венок памяти','Двойной портрет','Череп быка','Восковая печать']],
    ['Бестиарий',['Лис в зарослях','Горный медведь','Чёрный кот','Ворон на ветру','Серый волк','Рысь','Заяц на снегу','Кит у берега','Олень','Спящая пантера']],
    ['Энтомология',['Павлиноглазка','Стрекоза','Жук-олень','Богомол','Монарх','Скарабей','Цикада','Бражник','Златоглазка','Светлячок']],
    ['Обсерватория',['Сатурн','Затмение','Двойная звезда','Комета','Лунные фазы','Марсианский горизонт','Оррерий','Метеорный дождь','Радиопульсар','Солнечный ветер']],
    ['Минералы',['Аметист','Роза пустыни','Базальтовые столбы','Малахитовый срез','Обсидиан','Аквамарин','Пирит','Агат','Рубиновая друза','Соляные кубы']],
    ['Гербарий',['Ветвь оливы','Сосновая лапа','Гинкго','Мак','Папоротник','Магнолия','Кленовые вертолётики','Ирис','Шишка','Лотос']],
    ['Архитектура',['Аркада','Маяк','Ступенчатая башня','Купол','Красный мост','Амфитеатр','Готическое окно','Ступени','Обелиск','Павильон']],
    ['Приливы',['Наутилус','Волна','Медуза','Скат','Течение','Морской конёк','Морская звезда','Коралловый риф','Гребешок','Лагуна']],
    ['Механика',['Хронометр','Латунная диафрагма','Лебёдка','Кассетная дека','Гироскоп','Камертон','Ключ от архива','Цилиндр шкатулки','Часовой спуск','Компас']]
  ];
  const colorSets = [
    ['19222b','070d16','a7cadc','d8a367'],['3d262a','160f19','e5cbaa','b86f5b'],
    ['293e38','101d23','e3ad76','9dc8b7'],['263b42','0c1b2c','d8bb74','94cbc3'],
    ['202a51','080d23','f5b985','99c9e8'],['343245','141122','aebbe2','c88bb9'],
    ['374a39','101d1c','bdc98a','e9b38e'],['52483b','201f2a','ecc18c','a4c6c2'],
    ['174651','071c37','7bd3ca','f0be89'],['373830','131d23','e5b16b','a4c1bd']
  ];
  const TAU=Math.PI*2,M=Math, min=M.min,max=M.max;
  const tint=(a,b,t)=>{const u=a.replace('#',''),v=b.replace('#','');return '#'+[0,2,4].map(i=>Math.round(parseInt(u.slice(i,i+2),16)*(1-t)+parseInt(v.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')};
  function rand(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
  const pose=(g,x,y,s,r,fn)=>{g.save();g.translate(x,y);g.rotate(r);g.scale(s,s);fn();g.restore()};
  const grad=(g,x,y,x2,y2,st)=>{let a=g.createLinearGradient(x,y,x2,y2);st.forEach((v,i)=>a.addColorStop(i/(st.length-1),v));return a};
  const radial=(g,x,y,r,st)=>{let a=g.createRadialGradient(x,y,0,x,y,r);st.forEach((v,i)=>a.addColorStop(i/(st.length-1),v));return a};
  function path(g,d,fill,edge,w=.65){const p=new Path2D(d);if(fill){g.fillStyle=fill;g.fill(p)}if(edge){g.lineWidth=w;g.strokeStyle=edge;g.stroke(p)}}
  const ellipse=(g,x,y,rx,ry,fill,edge,w=1,r=0)=>{g.beginPath();g.ellipse(x,y,Math.abs(rx),Math.abs(ry),r,0,TAU);if(fill){g.fillStyle=fill;g.fill()}if(edge){g.strokeStyle=edge;g.lineWidth=w;g.stroke()}};
  const seg=(g,x,y,X,Y,col,w=1)=>{g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.strokeStyle=col;g.lineWidth=w;g.stroke()};
  const poly=(g,pts,fill,edge,w=.8)=>{g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();if(fill){g.fillStyle=fill;g.fill()}if(edge){g.strokeStyle=edge;g.lineWidth=w;g.stroke()}};
  const sphere=(g,x,y,r,c)=>{ellipse(g,x,y,r,r,radial(g,x-r*.35,y-r*.4,r*1.6,[tint(c,'fff7df',.86),c,tint(c,'121c2c',.67),'#10141c']));};
  function medal(g,x,y,r,c){const m=grad(g,x-r,y-r,x+r,y+r,[tint(c,'fff8dc',.9),c,tint(c,'131720',.86),c]);ellipse(g,x,y,r,r,null,m,2.1);ellipse(g,x,y,r-3,r-3,null,c,.65);for(let n=0;n<36;n++){const a=n*TAU/36;seg(g,x+(r-4)*M.cos(a),y+(r-4)*M.sin(a),x+(r-(n%3?5:7))*M.cos(a),y+(r-(n%3?5:7))*M.sin(a),c,.7);}}
  const PATHS=[
  // Engraved animal profiles: silhouette, cut lines, eye location and color class.
  ['M-65 -3 Q-55 -10 -40 -16 L-48 -48 -17 -31 5 -51 11 -24 Q24 -17 33 -5 L58 4 41 16 24 16 4 30 -9 48 -34 26 -56 32 -47 16Z','M-43 -38 -24 -22 -35 -26 M4 -39 -3 -20 9 -26 M-36 -9 -7 -3 -20 -10 M-18 17 10 5 41 10 22 17 -2 31 -11 41 M-43 13 -25 6 -33 25',[18,-4]],
  ['M-69 15 Q-58 -24 -32 -24 Q-34 -43 -21 -42 Q-10 -41 -8 -34 Q7 -44 20 -34 Q32 -47 40 -35 Q45 -29 36 -20 L44 -5 61 6 55 17 39 22 23 25 14 43 -28 42 -35 19Z','M-54 9 -32 -12 -16 -18 -27 -1 M-29 28 -12 7 -14 36 M18 -13 32 -7 45 4 33 8 M19 15 36 18 24 24',[28,-9]],
  ['M-56 34 Q-49 14 -33 3 L-33 -42 -10 -28 Q3 -32 14 -28 L34 -45 31 -15 Q50 -1 40 14 Q32 27 14 30 L7 45 -33 46Z','M-29 -31 -15 -20 -23 -8 M27 -31 23 -16 16 -18 M-25 -1 -7 1 -21 5 M-12 18 0 11 10 18 19 14 M17 -3 32 -8 25 1',[20,-4]],
  ['M-71 41 -52 17 Q-39 -2 -18 -13 Q-13 -37 11 -37 Q30 -37 37 -23 L65 -14 35 -9 Q30 1 11 5 Q6 27 -29 36 L-54 43 -44 31Z','M-50 29 -15 -5 3 -6 -21 17 -36 32 M-31 31 6 4 -9 19 M18 -24 34 -20 46 -16',[20,-23]],
  ['M-66 15 -52 -2 -66 1 -43 -26 -44 -46 -23 -32 -9 -48 2 -23 Q17 -20 29 -7 L59 5 51 15 24 16 4 28 -10 46 -35 29 -48 38 -44 17Z','M-54 13 -32 -9 -43 16 M-39 -36 -21 -25 -29 -17 M-12 -37 -5 -22 -12 -19 M-20 1 15 -3 1 9 -18 13 M-8 29 23 13 40 12 13 23',[19,-5]],
  ['M-59 8 -40 -13 -39 -41 -48 -51 -31 -45 -17 -31 Q0 -38 15 -27 L31 -47 41 -54 36 -39 31 -17 46 -1 36 1 45 10 27 10 18 25 1 34 -11 45 -34 34 -48 40 -42 26 -55 26Z','M-35 -35 -24 -22 -32 -19 M25 -27 33 -39 29 -14 M-35 11 -17 -1 -24 17 M-2 7 11 2 19 10 9 18',[12,-4]],
  ['M-49 34 Q-47 4 -24 -9 Q-47 -40 -33 -48 -24 -53 -10 -20 Q-14 -53 0 -54 9 -52 9 -22 Q32 -26 39 -5 L54 4 44 14 22 19 21 34 3 43 -10 39 -31 45Z','M-32 -41 -17 -15 -28 -28 M-1 -44 2 -23 2 -13 M-19 4 3 -6 -12 13 M17 18 29 13 23 22',[25,-6]],
  ['M-69 -20 Q-49 -10 -40 3 Q-45 -8 -39 -23 Q-21 -12 -24 4 Q10 -23 40 -12 Q64 -3 65 13 Q31 34 2 25 L-9 40 -19 40 -14 22 Q-44 17 -54 3Z','M-34 9 Q5 -8 40 -4 M3 21 Q28 26 55 11 M33 8 L58 8 M36 12 54 11 M31 16 46 15',[45,2]],
  ['M-49 37 -37 5 -27 -12 -45 -14 -52 -23 -37 -23 -23 -17 -23 -27 -37 -33 -45 -47 -39 -48 -32 -39 -31 -53 -26 -53 -25 -34 -13 -29 -12 -16 2 -17 7 -32 19 -39 21 -54 26 -53 25 -40 37 -49 40 -45 22 -32 13 -27 11 -13 28 -22 38 -20 31 -10 18 -5 28 8 22 18 5 22 -2 44 -26 46Z','M-30 17 -14 -5 -20 22 M-17 37 -5 14 9 8 M11 -8 18 2 23 10',[10,-4]],
  ['M-66 34 Q-64 -1 -34 -11 Q-19 -15 -7 -11 Q0 -36 11 -30 Q20 -28 23 -26 Q36 -39 41 -26 L37 -16 Q49 -9 51 -1 L62 6 54 14 34 13 20 21 5 33 -18 29 -32 40Z','M-53 22 Q-41 -1 -15 -2 M-31 30 -14 13 4 12 14 -2 M24 -12 37 -9 42 -3 M21 16 38 11 49 12',[37,-7]]
  ];
  function animal(g,j,p){const [bg,ink,c,a]=p;const [outline,planes,eye]=PATHS[j];path(g,outline,grad(g,-48,-42,33,40,[tint(c,'ffffff',.45),c,tint(c,bg,.55),tint(a,ink,.55)]),tint(a,'f9eed1',.58),.8);g.save();g.clip(new Path2D(outline));path(g,planes,tint(a,bg,.35),tint(c,'f8ebd1',.38),.6);for(let k=0;k<23;k++){const x=k*6-71;seg(g,x,32,x+11,25,tint(c,bg,.4),.6)}g.restore();ellipse(g,eye[0],eye[1],2.7,1.9,ink);ellipse(g,eye[0]-.6,eye[1]-.5,.8,.8,'#fff3c6');}
  // True toroidal tube: tessellated surfaces, light derived from 3-D normals.
  function chain(g,j,p){
    const [bg,ink,c,a]=p, rings=[],pairs=[]; const configs=[
      [[-255,-26,278,28,21,28]], [[-250,-26,254,14,21,36],[-80,46,266,-40,15,-26]],
      [[-260,-40,282,-42,23,9],[-247,-17,276,-19,23,9],[-261,6,275,5,23,9],[-241,29,281,28,23,9]],
      [[-254,-49,274,-42,21,79]], [[-245,24,275,-25,19,-37],[-20,65,283,-50,17,14]],
      [[-268,52,272,-50,15,0]], [[-265,0,282,-8,32,28],[-256,-9,277,-19,30,26]],
      [[-274,-42,28,5,15,37],[98,22,288,-23,10,26]],
      [[-250,-41,282,32,19,21],[-226,48,282,-47,19,-14]],
      [[-270,-45,72,17,15,24],[75,17,279,-43,10,24]]
    ];configs[j].forEach(([x,y,X,Y,count,sag],row)=>{for(let k=0;k<count;k++){const t=k/(count-1),cx=x+(X-x)*t,cy=y+(Y-y)*t+sag*M.sin(t*Math.PI),angle=M.atan2(Y-y+sag*Math.PI*M.cos(t*Math.PI),X-x),rx=Math.hypot(X-x,Y-y)/count*.73,ry=rx*.58;
      const tilt=(k%2?1.12:.17)+(row%2?.13:0),th=rx*.20, positions=[];
      for(let s=0;s<26;s++){const u=s*TAU/26,cu=M.cos(u),su=M.sin(u);positions[s]=[];for(let k=0;k<8;k++){const v=k*TAU/8,cv=M.cos(v),sv=M.sin(v),lx=rx*cu+th*cv*cu,ly=ry*su+th*cv*su,lz=th*sv,ey=ly*M.cos(tilt)-lz*M.sin(tilt),z=ly*M.sin(tilt)+lz*M.cos(tilt);positions[s][k]=[cx+lx*M.cos(angle)-ey*M.sin(angle),cy+lx*M.sin(angle)+ey*M.cos(angle),z,cu*cv,su*cv*M.cos(tilt)-sv*M.sin(tilt),su*cv*M.sin(tilt)+sv*M.cos(tilt)];}}
      for(let s=0;s<26;s++)for(let m=0;m<8;m++){const v=positions[s][m],n=positions[(s+1)%26],d=positions[s][(m+1)%8];if(v[5]<-.26)continue;const l=max(0,-v[3]*.28-v[4]*.66+v[5]*.59),shi=l**12;const col=tint(tint(ink,k%6===0&&j===4?a:c,.16+.78*l),'ffffff',min(.92,shi*.95));pairs.push({z:row*42+(v[2]+d[2])/2, pts:[v,n[m],n[(m+1)%8],d],col});}
    }});pairs.sort((x,y)=>x.z-y.z);for(const q of pairs)poly(g,q.pts,q.col,q.col,.42); if(j===9){medal(g,72,31,20,a);sphere(g,72,31,9,c);}
  }
  function skull(g,j,p){
    const [bg,ink,c,a]=p, bone=grad(g,-26,-33,22,39,[tint(c,'fff5d8',.8),c,tint(c,a,.52),tint(c,bg,.72)]);
    if(j===1){path(g,'M-41 -3 Q-38 -36 -5 -34 Q19 -33 29 -12 L61 -2 21 9 -23 23 -38 16Z',bone,a);ellipse(g,1,-9,13,11,ink,a,1);path(g,'M20 -8 58 -3 21 2Z',tint(a,ink,.45));return}
    const horn=(sign,type)=>{g.save();g.scale(sign,1);if(type===0){path(g,'M19 -20 Q41 -45 59 -25 Q76 -4 57 8 Q45 15 42 2 Q41 -6 50 -11 Q45 3 53 1 Q63 -3 58 -17 Q54 -28 40 -24 L29 -7Z',bone,a)}else if(type===1){path(g,'M18 -21 31 -30 39 -45 36 -61 41 -61 45 -47 54 -55 56 -52 44 -36 58 -38 59 -34 39 -26 29 -9Z',bone)}else{path(g,'M18 -18 Q41 -22 59 -47 Q58 -26 44 -11 L25 -3Z',bone,a)}g.restore()};
    if([2,5,8].includes(j)){horn(1,j===2?0:j===5?1:2);horn(-1,j===2?0:j===5?1:2);}
    if(j===0){ellipse(g,13,-21,32,32,null,a,1.9);ellipse(g,13,-21,35,35,null,tint(a,bg,.5),.75)}
    if(j===4){path(g,'M-45 38V-21 Q-37 -45 0 -52 Q37 -45 45 -21V38Z',tint(a,ink,.73),a,1.8);path(g,'M-38 34V-20 Q-26 -40 0 -45 Q26 -40 38 -20V34Z',ink,c,.8)}
    if(j===9){for(let z=0;z<20;z++){let u=z*TAU/20;ellipse(g,41*M.cos(u),40*M.sin(u)-2,7,9,tint('#924839',ink,.22),null,0,u)}ellipse(g,0,-2,42,41,'#8e4a42',a,1.1)}
    if(j===3){path(g,'M-32 -14 -37 -42 -13 -28 10 -28 34 -43 29 -12Z',bone,a)}
    path(g,'M-29 -3 Q-35 -39 0 -39 Q35 -39 30 -5 L26 4 31 11 27 20 17 21 14 34 Q0 41 -14 34 L-18 22 -28 19 -31 10 -24 4Z',bone,tint(c,'fff3d3',.6));
    for(const s of [-1,1]){g.save();g.scale(s,1);path(g,'M4 -7 Q14 -17 23 -12 Q28 -2 21 4 Q12 11 6 4Z',grad(g,0,-13,15,9,[tint(c,bg,.6),ink,ink]),tint(c,a,.4));seg(g,25,11,16,19,tint(c,bg,.7),2);g.restore()}
    path(g,'M0 4 5 15 2 17 0 15 -4 18 -5 14Z',ink);path(g,'M-13 25 Q0 29 14 25 L11 34 Q0 39 -11 33Z',tint(c,a,.3));for(let i=-9;i<=9;i+=4)seg(g,i,27,i,34,tint(a,ink,.62),.8);
    path(g,'M-2 -37 1 -26 -4 -21 1 -15',null,tint(c,bg,.5),.75);
    if(j===6||j===9){medal(g,0,-3,44,a);if(j===6)for(let k=0;k<14;k++){const b=k/13*Math.PI;ellipse(g,44*M.cos(b),38*M.sin(b),6,2.5,a,null,0,b)}}
  }
  function insect(g,j,p){
    const [bg,ink,c,a]=p;const wingPaths=[
      'M0 -12 Q-20 -20 -53 -34 Q-62 -14 -46 -3 Q-40 8 -23 8 Q-46 14 -33 29 Q-16 38 -2 9Z',
      'M-2 -12 Q-28 -29 -69 -20 Q-65 -9 -43 -8 L-3 -5 M-1 -5 Q-40 -9 -56 5 Q-47 15 -29 9Z',
      'M-2 -21 Q-24 -20 -24 -2 Q-25 23 -6 33 Q-3 32 -1 20Z',
      'M-1 -8 Q-11 -7 -20 11 L-22 35 -7 18Z',
      'M-1 -13 Q-33 -36 -55 -36 Q-54 -12 -36 -3 L-20 1 Q-38 12 -23 27 Q-13 34 -3 13Z',
      'M-2 -20 Q-25 -22 -28 0 Q-25 27 -3 31Z',
      'M-2 -13 Q-44 -9 -51 26 Q-37 34 -16 19 L-1 6Z',
      'M-1 -15 -63 -24 -49 -6 -24 7 -39 20 -13 26 -1 7Z',
      'M-1 -13 Q-44 -24 -55 -1 Q-39 6 -1 -4 M-1 -4 Q-34 2 -45 15 Q-27 21 -3 3Z',
      'M-1 -16 Q-15 -19 -19 -5 L-15 17 -8 24 -5 16Z'
    ]; for(const side of [-1,1]){g.save();g.scale(side,1);const gradient=grad(g,-54,-25,-4,19,[tint(c,'fff6d8',.5),c,tint(a,bg,.35),ink]);path(g,wingPaths[j],gradient,tint(a,'fce6c5',.45),1);
      const shape=new Path2D(wingPaths[j]);g.save();g.clip(shape);for(let n=0;n<10;n++){const q=(n-4.5)/4.5;path(g,'M-3 -5 Q-27 '+(q*9)+' -60 '+(q*43),null,tint(a,ink,.5),.7)}g.restore();
      if([0,4,7].includes(j)){ellipse(g,-32,-11,6,5,ink,c,1,-.5);ellipse(g,-32,-11,2.4,2,a)}
      if([2,3,5,9].includes(j)){for(let n=0;n<3;n++)path(g,'M-6 '+(n*8-9)+' L-'+(26+n*3)+' '+(n*17-27)+' l-8 '+(n*3-3),null,c,1.9)}
      path(g,'M-1 -18 Q-3 -29 -14 -32',null,c,1.4); if(j===2)path(g,'M-5 -19 -19 -34 -13 -47 -10 -32Z',c);
      g.restore();
    }const bodyLength=[24,39,23,32,28,24,29,25,30,24][j];ellipse(g,0,2,4.2,bodyLength,grad(g,-6,0,5,0,[ink,a,ink]),c,.65);sphere(g,0,-18,6,a);for(let y=-7;y<bodyLength-1;y+=5)seg(g,-3,y,3,y,tint(a,ink,.4),1);if(j===9){sphere(g,0,20,7,'#f1d368')}}
  function astro(g,j,p){
    const [bg,ink,c,a]=p;const rays=(x,y,n=26)=>{for(let i=0;i<n;i++){const angle=i/n*TAU;seg(g,x+21*M.cos(angle),y+21*M.sin(angle),x+(31+i%4*4)*M.cos(angle),y+(31+i%4*4)*M.sin(angle),a,i%4?.6:1.6)}};
    if(j===0){sphere(g,0,0,30,c);g.save();g.rotate(-.27);g.beginPath();g.ellipse(0,0,68,12,0,0,Math.PI);g.lineWidth=7;g.strokeStyle=grad(g,-64,0,64,5,[a,ink,'#ffe8be',c]);g.stroke();g.restore();return}
    if(j===3||j===7){const n=j===3?1:7;for(let i=0;i<n;i++){let x=i*21-44+((i%3)*16),y=(i%3)*23-19,sz=j===3?2.3:.55;pose(g,x,y,sz,-.32,()=>{path(g,'M-89 -2 Q-52 2 -5 -5 Q8 -7 10 -3 Q6 7 -4 5Z',grad(g,-84,0,10,0,[ink,tint(a,bg,.55),c]));sphere(g,6,0,4.5,a)})}return}
    if(j===4){for(let i=0;i<5;i++){let x=(i-2)*32; sphere(g,x,0,13,c);if(i!==2)ellipse(g,x+(i-2)*5,-.4,12,12,ink);ellipse(g,x,0,13,13,null,tint(a,bg,.4),.6)}return}
    if(j===6){[23,40,58].forEach((r,i)=>{ellipse(g,0,1,r,r*.49,null,tint(a,bg,.15),1,-.26);sphere(g,[18,-35,42][i],[-9,-1,10][i],4+i,tint(c,a,i/3))});sphere(g,0,0,11,c);return}
    if(j===5){sphere(g,0,70,94,c);ellipse(g,39,-24,8,8,a);path(g,'M-91 46 Q-40 6 -12 12 T70 39 L72 80H-91Z',tint(c,bg,.58));return}
    if(j===1){rays(0,0);sphere(g,0,0,27,'#f6c580');ellipse(g,3,-2,26,26,ink);return}
    if(j===2){ellipse(g,0,3,60,21,null,a,1,-.29);rays(-20,5,16);sphere(g,-20,5,16,c);sphere(g,25,-5,10,a);return}
    if(j===8){for(let n=0;n<5;n++)ellipse(g,0,0,20+n*8,6+n*4,null,a,.6,-.38);path(g,'M-55 -41 -4 -6 4 5 54 46 2 9 -5 -4Z',c);sphere(g,0,0,12,a);return}
    rays(-22,-1,36);sphere(g,-22,-1,23,c);for(let i=0;i<7;i++)path(g,'M-8 '+(-17+i*5)+' Q27 '+(-40+i*11)+' 69 '+(-23+i*8),null,tint(c,a,i/7),1);
  }
  function gem(g,j,p,seed){
    const [bg,ink,c,a]=p,r=rand(seed);
    if(j===3||j===7){const tones=j===3?['#0d382c','#468c67','#163f39','#80ba90','#23543b']:['#704858','#d6b7b4','#806676','#43374d','#cba786'];for(let k=0;k<16;k++){let pts=[];for(let i=0;i<78;i++){const u=i/78*TAU,rr=(1-k/18)*(1+.09*M.cos(3*u+.2*k)+.1*M.sin(5*u+.06*k));pts.push([M.cos(u)*65*rr,M.sin(u)*41*rr])}poly(g,pts,tones[k%5],tint(tones[k%5],c,.3),.8)}return}
    const cube=(x,y,s,col)=>{const a=s*.5;poly(g,[[x,y-s],[x+s,y-a],[x,y],[x-s,y-a]],tint(col,'fff4cc',.55),ink);poly(g,[[x-s,y-a],[x,y],[x,y+s],[x-s,y+a]],col,ink);poly(g,[[x,y],[x+s,y-a],[x+s,y+a],[x,y+s]],tint(col,ink,.52),ink)};
    if(j===6||j===9){for(let i=0;i<12;i++){const x=(i%4-1.6)*23+r()*8,y=(i/4|0)*12-22,s=11+r()*12;cube(x,y,s,j===6?'#be9850':tint(c,'faf3e6',.4))}return}
    let col=['#c9a2df','#dbb681','#829296','', '#596779','#7fcfd1','','','#ee8a85'][j]||c;
    for(let i=0;i<(j===1?20:12);i++){let x=i%6*19-48+r()*9,y=(i/6|0)*16+14+r()*7,h=21+r()*39,w=6+r()*7,turn=(i%6-2.5)*.11;if(j===1){x*=.55;turn=i/20*TAU;h*=.7}pose(g,x,y,1,turn,()=>{const coords=[[-w,0],[-w,-h*.73],[w*.3,-h],[w,-h*.72],[w,0],[0,6]];poly(g,coords,grad(g,-w,0,w,-h,[ink,col,tint(col,'fff3d4',.71)]),tint(col,ink,.5));poly(g,[[0,6],[1,-h*.73],[w*.3,-h],[w,-h*.72],[w,0]],tint(col,ink,.46));poly(g,[[-w,-h*.73],[w*.3,-h],[1,-h*.73]],tint(col,'fff5db',.68));seg(g,1,-h*.7,0,3,col,.8)})}
  }
  function leaf(g,x,y,angle,length,width,c,veins=true){
    pose(g,x,y,1,angle,()=>{const d='M0 0 Q'+length*.43+' '+(-width*1.35)+' '+length+' 0 Q'+length*.43+' '+width+' 0 0Z';path(g,d,grad(g,0,-width,length*.45,width,[tint(c,'fff5cd',.63),c,tint(c,'112225',.7)]),tint(c,'111b24',.25),.65);seg(g,1,0,length-3,0,tint(c,'fff5d5',.55),.65);if(veins)for(let k=1;k<5;k++){let f=k/6;seg(g,length*f,0,length*(f+.12),-width*M.sin(f*Math.PI)*.52,tint(c,'fff4cd',.44),.5)}})
  }
  function flora(g,j,p){
    const [bg,ink,c,a]=p;
    if([3,5,7,9].includes(j)){const cnt=j===3?6:j===5?9:j===7?5:13, outer=j===5?'#e7bdb7':j===7?'#aca0c6':j===3?'#d88172':'#dbab9e';path(g,'M-49 52 Q-28 37 -2 4',null,c,2.4);leaf(g,-31,36,-2.36,26,7,c);for(let round=0;round<2;round++)for(let i=0;i<cnt;i++){const angle=i/cnt*TAU+round*.45;leaf(g,4,-3,angle,round?24:40,j===9?10:17,tint(outer,a,round*.35))}sphere(g,4,-3,7,a);return}
    if(j===8){for(let row=0;row<8;row++){const cnt=2+Math.min(row,7-row);for(let k=0;k<cnt;k++){const x=(k-(cnt-1)/2)*10,y=row*8-27;path(g,'M'+(x-8)+' '+y+'q8 -11 16 0q-4 9 -8 12q-5 -4 -8 -12',grad(g,x-7,y-4,x+6,y+9,[a,tint(a,bg,.7)]),bg,.75)}}return}
    if(j===2){for(let n=0;n<3;n++){pose(g,n*18-19,20-n*7,.86-.09*n,n*.42-.65,()=>{path(g,'M0 15 Q-40 -1 -43 -30 Q-21 -48 -5 -36 L0 -27 4 -39 Q22 -48 42 -27 Q32 -4 0 15Z',grad(g,-35,-35,20,16,[tint(c,'fbdd7f',.75),c,bg]),c);for(let k=0;k<14;k++){const an=-2.7+k*.145;seg(g,0,14,39*M.cos(an),-15+24*M.sin(an),tint(c,bg,.38),.65)}seg(g,0,15,0,36,a,1.2)})}return}
    path(g,'M-64 39 Q-10 5 65 -34',null,a,2.4);
    for(let i=0;i<(j===1?29:12);i++){const f=i/(j===1?29:12),x=-56+115*f,y=35-64*f; for(const s of [-1,1]){let ang=s<0?-1.35:.25,len=(j===0?25:j===1?24:j===4?30:37)*(.4+.6*M.sin(f*Math.PI));if(j===4){for(let k=0;k<5;k++)leaf(g,x+M.cos(ang)*k*4,y+M.sin(ang)*k*4,ang+s*.35,(5-k)*2.5,2,tint(c,a,f*.28),false)}else leaf(g,x,y,ang+(j===6?s*.35:0),len,j===1?1.1:j===6?8:5,tint(c,a,f*.35),j!==1)}}
  }
  function arch(g,j,p){
    const [bg,ink,c,a]=p; const m=grad(g,-44,-41,39,37,[tint(c,'fff1c8',.68),c,tint(c,bg,.64),ink]),dark=tint(c,ink,.68);
    const block=(x,y,w,h,t=7)=>{g.fillStyle=m;g.fillRect(x,y,w,h);poly(g,[[x+w,y],[x+w+t,y-t],[x+w+t,y+h-t],[x+w,y+h]],dark);poly(g,[[x,y],[x+t,y-t],[x+w+t,y-t],[x+w,y]],tint(c,'fff5d8',.46));};
    const arcade=(x,y,w,h,n)=>{block(x,y,w,h);for(let k=0;k<n;k++){let X=x+3+k*w/n,Y=y+h,ww=w/n-6;path(g,'M'+X+' '+Y+' v-'+(h*.42)+' q0 -'+(h*.41)+' '+(ww/2)+' -'+(h*.41)+' t'+(ww/2)+' '+(h*.41)+'V'+Y+'Z',ink,c,.5)}};
    if(j===0){arcade(-66,-20,128,50,6);block(-72,31,139,5);block(-67,-25,132,5);return}
    if(j===1){poly(g,[[-17,34],[-9,-28],[9,-28],[20,34]],m);block(-14,-38,30,11,3);poly(g,[[-21,-39],[0,-51],[22,-39]],c);for(let k=0;k<3;k++)seg(g,-13+2*k,14-k*12,15-k*2,9-k*12,dark,5);return}
    if(j===2||j===7){for(let k=0;k<6;k++){let x=j===7?-63+k*14:-50+k*7,w=j===7?25:100-k*14;block(x,28-k*10,w,10,10)}return}
    if(j===3){arcade(-45,0,86,35,6);path(g,'M-45 0 Q-36 -36 -4 -39 Q29 -38 42 0Z',m,c);for(let i=-2;i<=2;i++)path(g,'M-4 -38 Q'+(i*15)+' -22 '+i*17+' 0',null,dark,1);seg(g,-4,-39,-4,-50,c,2);return}
    if(j===4){for(const x of [-36,37])block(x,-31,9,65,4);block(-79,15,156,4);path(g,'M-79 12 Q-54 2 -33 -30 Q2 21 41 -30 Q60 -4 80 10',null,c,2.2);for(let x=-28;x<40;x+=8){let y=1-30*((x-2)/39)**2;seg(g,x,y,x,15,a,1)}return}
    if(j===5){for(let k=4;k>=0;k--){pose(g,0,k*5-15,1-k*.035,0,()=>{ellipse(g,0,0,68,21,m,c);ellipse(g,0,-3,51,13,ink,c);for(let i=1;i<13;i++){let ang=i/13*Math.PI;seg(g,52*M.cos(ang),-3+13*M.sin(ang),67*M.cos(ang),20*M.sin(ang),dark,.8)}})}return}
    if(j===6){for(let k=0;k<3;k++){let x=(k-1)*32,y=k===1?-8:0;path(g,'M'+(x-17)+' 33 V'+(y-5)+' Q'+(x-17)+' '+(y-21)+' '+x+' '+(y-35)+' Q'+(x+17)+' '+(y-21)+' '+(x+17)+' '+(y-5)+' V33Z',m,c);ellipse(g,x,y-8,9,9,ink,a);seg(g,x,y+1,x,31,a,2.5)}return}
    if(j===8){poly(g,[[-17,28],[-9,-33],[0,-52],[10,-33],[18,28]],m,c);poly(g,[[0,-52],[10,-33],[18,28],[3,32]],dark);block(-24,30,46,8);return}
    for(const k of [-1,1])block(k*33-2,-14,5,47,3);poly(g,[[-58,-12],[-19,-26],[0,-42],[18,-25],[61,-12]],m,c);block(-48,31,96,5);block(-55,39,108,3)
  }
  function sea(g,j,p){
    const [bg,ink,c,a]=p,m=grad(g,-48,-38,44,32,[tint(c,'fff2cb',.72),c,tint(a,bg,.64),ink]);
    if(j===0||j===8){if(j===0){const points=[];for(let i=0;i<180;i++){let b=i/179*TAU*1.6,r=3.5*Math.exp(.26*b);points.push([r*Math.cos(b),r*Math.sin(b)])}poly(g,points,m,a);for(let n=23;n<178;n+=7){let b=n/179*TAU*1.6,r=3.5*Math.exp(.26*b);seg(g,r*Math.cos(b)*.44,r*Math.sin(b)*.44,r*Math.cos(b),r*Math.sin(b),tint(c,bg,.45),.8)}}else{path(g,'M0 32 Q-54 16 -45 -19 Q-36 -43 0 -41 Q38 -43 48 -18 Q53 5 0 32Z',m,a);for(let n=0;n<21;n++){let u=Math.PI+n/20*Math.PI;seg(g,0,31,45*Math.cos(u),-8+31*Math.sin(u),tint(c,bg,.5),1)}}return}
    if(j===1){for(let i=0;i<4;i++){pose(g,-19+i*11,5+i*6,1-i*.11,0,()=>{path(g,'M-79 29 Q-38 34 -24 7 Q-4 -46 41 -36 Q68 -31 62 -2 Q37 -31 23 -10 Q6 21 51 24 Q67 25 77 19 L83 38H-79Z',m,a,.7)})}return}
    if(j===2){for(let i=0;i<11;i++){let x=i*6-31;path(g,'M'+x+' 0 q-12 15 1 26 t-1 26',null,i%2?c:a,1.3)}path(g,'M-37 1 Q-38 -37 -1 -43 Q35 -41 39 1 Q25 -6 15 2 Q4 -8 -7 2 Q-19 -5 -37 1Z',m,a);for(let i=-1;i<=1;i++)path(g,'M0 -40 Q'+i*27+' -24 '+i*23+' 0',null,c,.7);return}
    if(j===3){path(g,'M-67 -28 Q-35 -19 -13 -14 Q-3 -28 6 -23 L16 -14 Q39 -14 70 -32 Q52 1 19 14 Q11 18 2 17 Q-13 22 -21 44 Q-25 52 -41 53 Q-26 44 -24 29 L-15 12 Q-48 8 -67 -28Z',m,a);path(g,'M-55 -22 -12 -3 -2 9 2 -12 8 8 51 -21',null,c,.9);return}
    if(j===5){path(g,'M-15 -28 L0 -41 4 -48 9 -40 18 -43 17 -35 24 -34 21 -27 40 -17 38 -10 17 -12 Q35 5 13 27 Q-13 50 -30 32 Q-44 13 -25 7 Q-15 3 -12 13 Q-22 8 -25 17 Q-27 31 -12 27 Q4 20 -4 5 Q-16 -10 -15 -28Z',m,a);sphere(g,13,-26,2,ink);for(let i=0;i<6;i++)seg(g,-9+i,-7+4*i,4+i,-2+4*i,a,.85);return}
    if(j===6){let pts=[];for(let i=0;i<10;i++){let u=-Math.PI*.51+i*Math.PI/5,r=i%2?16:51;pts.push([r*Math.cos(u),r*Math.sin(u)])}poly(g,pts,m,c);for(let i=0;i<10;i+=2){poly(g,[[0,0],pts[i],pts[(i+1)%10]],tint(c,bg,.38));for(let n=1;n<7;n++)ellipse(g,pts[i][0]*n/8,pts[i][1]*n/8,1,1,a)}return}
    if(j===7){const branch=(x,y,l,u,k)=>{let X=x+Math.cos(u)*l,Y=y+Math.sin(u)*l;seg(g,x,y,X,Y,tint(a,c,k/6),k*1.1);if(k>1){branch(X,Y,l*.71,u-.38,k-1);branch(X,Y,l*.75,u+.5,k-1)}};[-1,0,1].forEach((v)=>branch(v*20,42,26,-Math.PI/2+v*.45,5));return}
    for(let i=0;i<16;i++){const y=-33+i*4+(j===9?12:0);path(g,'M-100 '+y+' Q-55 '+(y+(j===9?-9:-32))+' -5 '+(y-3)+' T90 '+(y-3),null,tint(c,a,i/18),i%4===0?2:1)} if(j===9){sphere(g,1,-22,14,a);path(g,'M-90 4 -42 -9 -20 2 -6 -3 13 4 53 -12 90 2 V8H-90Z',ink)}
  }
  function mech(g,j,p){
    const [bg,ink,c,a]=p,m=grad(g,-42,-38,34,36,[tint(c,'fff4d6',.81),c,tint(c,ink,.68),tint(a,'f7e6cb',.6)]);
    const gear=(x,y,r,n,col)=>{const pts=[];for(let i=0;i<n*4;i++){const q=(i%4===1||i%4===2)?r:r*.85;pts.push([x+q*Math.cos(i/(n*4)*TAU),y+q*Math.sin(i/(n*4)*TAU)])}poly(g,pts,col,ink,.8);ellipse(g,x,y,r*.58,r*.58,ink,c);for(let i=0;i<5;i++){let u=i*TAU/5;seg(g,x,y,x+r*.57*Math.cos(u),y+r*.57*Math.sin(u),c,3)}sphere(g,x,y,r*.19,c)};
    if(j===0||j===9){medal(g,0,0,39,c);medal(g,0,0,33,a);if(j===0){for(let i=0;i<2;i++)gear((i?11:-12),12,8,12,m);seg(g,0,0,-13,-13,a,2);seg(g,0,0,21,-15,c,1.4);sphere(g,0,0,4,c);ellipse(g,0,-44,7,5,null,c,2)}else{for(let i=0;i<4;i++)pose(g,0,0,1,i*Math.PI/2+.24,()=>{poly(g,[[-3,0],[0,-29],[4,0]],m);poly(g,[[0,0],[0,-29],[4,0]],darken(a))});sphere(g,0,0,5,a)}return}
    if(j===1){medal(g,0,0,41,c);for(let i=0;i<9;i++)pose(g,0,0,1,i*TAU/9,()=>poly(g,[[4,-15],[29,-26],[35,-14],[17,7]],m,c,.7));return}
    if(j===2||j===8){gear(-25,8,28,j===2?14:18,m);gear(18,-12,20,12,m);gear(42,14,12,10,m);if(j===2){for(let i=-3;i<4;i++)seg(g,-60,-20+i*3,-23,-24+i*3,a,.8)}return}
    if(j===3){path(g,'M-55 -31 H55 Q59 -31 59 -25 V24 Q59 31 52 31 H-52 Q-59 31 -59 24 V-23 Q-59 -31 -55 -31Z',m,c);path(g,'M-48 -22H48V12H-48Z',ink,c);for(const x of [-27,27]){gear(x,-4,12,10,m)}path(g,'M-32 31 -23 17H23L32 31Z',ink,c);return}
    if(j===4){for(let i=0;i<3;i++){ellipse(g,0,0,45,17,null,m,3.8,(i-1)*.92)}sphere(g,0,0,11,a);return}
    if(j===5){path(g,'M-23 -40 V-8 Q-23 13 0 13 Q23 13 23 -8 V-40 M0 14V47',null,ink,9);path(g,'M-24 -41 V-9 Q-24 12 -1 12 Q22 12 22 -9 V-41 M-1 13V46',null,m,5);for(let i=0;i<3;i++)path(g,'M'+(30+i*7)+' -42 q6 14 0 28',null,a,.7);return}
    if(j===6){pose(g,0,0,1,-.28,()=>{ellipse(g,-32,0,18,15,null,m,6);ellipse(g,-32,0,7,6,null,a,2);seg(g,-16,0,50,0,m,7);for(let i=0;i<3;i++)seg(g,30+i*7,0,30+i*7,i%2?14:10,a,4)});return}
    pose(g,0,0,1,-.25,()=>{path(g,'M-41 -17 H38 Q50 0 38 17H-41Z',m,c);ellipse(g,-41,0,8,17,m,c);ellipse(g,38,0,8,17,null,c);for(let i=0;i<12;i++){let X=-35+i*6;seg(g,X,-17,X,17,tint(c,bg,.45),.6);for(let n=0;n<4;n++)if((i+n)%3)ellipse(g,X+1,-12+n*7,1.6,1.4,a)}})
  }
  function darken(c){return tint(c,'17202a',.6)}
  function backdrop(g,i,j,p){
    const [bg,ink,c,a]=p,r=rand((i+11)*107 + j*71),v=i*10+j;
    g.fillStyle=grad(g,-250,-84,210,111,[tint(bg,a,.11),bg,ink]);g.fillRect(-273,-69,546,138);
    const fx=40+r()*108,fy=-23+r()*33;g.fillStyle=radial(g,fx,fy,200,[tint(bg,c,.23),'transparent']);g.fillRect(-273,-69,546,138);
    g.save();g.globalAlpha=.20;g.strokeStyle=a;g.fillStyle=a;
    if(i===4){for(let k=0;k<110;k++){const x=r()*544-272,y=r()*136-68,S=k%9===0?1.8:1;g.fillRect(x,y,S,S)}}
    else if(i===2||i===6||i===8){for(let k=0;k<11;k++){const y=9+k*5,off=r()*28;path(g,'M-280 '+(y+19)+' Q-180 '+(y-50+off)+' -89 '+y+' T90 '+(y+5)+' T290 '+y,null,c,.6)}}
    else if(i===3||i===5||i===9){for(let k=0;k<14;k++){const x=-282+k*43+j*2;seg(g,x,-68,x+42,68,c,.46);seg(g,x-13,68,x+22,-68,c,.34)}for(let k=-1;k<7;k++)seg(g,-272,k*25-40,272,k*25-40,c,.43)}
    else {for(let k=0;k<10;k++){const x=r()*560-280,y=r()*140-70;ellipse(g,x,y,18+r()*49,20+r()*23,null,c,.55,-.39)}}
    g.restore();
    // Luminous edges on silhouettes stay readable over the architecture; no postprocessing.
    g.save();g.globalAlpha=.22;for(let k=0;k<80;k++){const x=r()*544-272,y=r()*136-68;seg(g,x,y,x+r()*4+.6,y-.5,c,.55)}g.restore();
  }
  function draw(canvas,id){
    const n=Number(id);if(!Number.isInteger(n)||n<1||n>100)return false;
    const i=Math.floor((n-1)/10),j=(n-1)%10,p=colorSets[i].map(s=>'#'+s),g=canvas.getContext('2d');g.save();
    try{
      g.setTransform(canvas.width/544,0,0,canvas.height/136,canvas.width/2,canvas.height/2);
      g.lineJoin='round';g.lineCap='round';g.globalAlpha=1;g.globalCompositeOperation='source-over';backdrop(g,i,j,p);
      if(i===0){chain(g,j,p)}else{
        const subject=(k,pp)=>{switch(i){case 1:skull(g,k,pp);break;case 2:animal(g,k,pp);break;case 3:insect(g,k,pp);break;case 4:astro(g,k,pp);break;case 5:gem(g,k,pp,n*77);break;case 6:flora(g,k,pp);break;case 7:arch(g,k,pp);break;case 8:sea(g,k,pp);break;case 9:mech(g,k,pp);break}};
        const x=[78,43,99,66,100,61,97,54,102,77][j], s=[1.17,1.22,1.04,1.15,1.26,1.08,1.18,.92,1.07,1.17][j];
        // Cropped blind emboss at left, a quiet field in the middle and a lit cabinet specimen at right.
        g.save();g.globalAlpha=.42;pose(g,-224,26+(j%3)*15,1.9+(j%4)*.26,((j%5)-2)*.1,()=>subject(j,[p[0],p[1],tint(p[0],p[2],.22),tint(p[0],p[3],.24)]));g.restore();
        g.save();g.globalAlpha=.4;ellipse(g,x+5,53,53,5,radial(g,x+3,52,55,[p[1],'transparent']));g.restore();
        if(i===1&&j===7){pose(g,x-36,4,s*.78,-.18,()=>skull(g,0,p));pose(g,x+29,-3,s*.95,.18,()=>skull(g,3,p))}
        else{pose(g,x,0,s,0,()=>subject(j,p))}
        g.save();g.globalAlpha=.5;const xx=226;for(let k=0;k<1+j%4;k++){seg(g,xx+4*k,-32,xx+4*k,-20,p[3],k%2?1:2)}seg(g,xx,-15,xx+18,-15,p[3],.55);g.restore();
      }
      g.strokeStyle=tint(p[0],p[2],.28);g.lineWidth=.6;g.strokeRect(-266,-62,532,124);seg(g,-266,61,-235,61,p[3],1);
    }finally{g.restore()}return true;
  }
  window.MeshtBannerAtelier = Object.freeze({collections:Object.freeze(C.map(([title,names],i)=>Object.freeze({title,items:Object.freeze(names.map((name,j)=>Object.freeze({name,id:String(i*10+j+1).padStart(3,'0')})))}))),draw});
})();
