'use strict';
const c = require('../public/marks-catalog');
const p = require('../public/portrait-plates');
const valid = (value, kind) => c.validKind(kind) && Boolean(c.parse(value,kind) || c.emoji(value) || c.photo(value) || kind==='user'&&p.fromPath(value));
// Each die is hand drawn: silhouette + incised strokes, never user-supplied SVG primitives.
const dies={
user:[
['M56 19q17-7 23 9l8 5-2 6-14-2-4 6q14 15 0 29-8 9-21 7-10-2-9-11 0-7 8-7 6 0 6 6-3-3-6-1-3 5 5 5 12 0 10-11-2-8-12-11l4-8-8-4 6-5-5-4 7-2 1-7z','M60 26q6-3 11 1m-15 17 9 2m-11 3 10 2m-7 4 9 2m-6 4 7 2m6-32 2 0'],
['M18 45Q39 29 60 41L88 18Q82 39 69 49l16 5-17 1Q52 72 26 77l15-19-20 1 11-7z','M28 47q17-9 31-2M39 59l19-9m-17 13 17-11m7-7 11-13'],
['M48 76q4-14 3-20Q28 60 18 42l10-15 14-7 8 6 4 14 4-16 8-7 12 7 9 15Q78 57 56 56l-1 20z','M49 51 24 36m26 15L33 27m18 24-9-23m14 22 17-25m-16 25 23-17m-23 20 24-11'],
['M26 69q-8-11 4-15-2-18 17-20-4-16 1-24 8 7 11 22 3-16 12-19 0 13-7 23 13 3 13 12l8 4-9 4-9-3q-2 11-8 14l10 5-4 4H31l-6-3z','M48 46q-12-4-13 9m9 12q14-14 5-22m13-3 5 0M48 17l7 14'],
['M28 80q10-16 19-30Q39 30 82 15 84 41 65 54l-14 2 1 5-12 3-9 17z','M33 73q23-29 44-51M52 48l-4-8m8 3-3-9m8 3-1-7m0 11 12-4m-18 12 12-3'],
['M77 72q-10 10-28 6Q23 73 22 51q-1-24 21-33 20-8 34 8 16 19-4 34l9 4z','M69 62c-25 16-46-4-36-25 7-16 31-16 35 0 4 14-13 22-18 13-5-8 5-12 8-7M28 39l7 1m-9 10 7-2m-3 13 8-6m0 13 7-8m4 13 3-9m10 8-2-9m7-39-5 5m10 3-6 4'],
['M32 74q0-12 10-21l-4-13-1-19 15 11q9-4 17-1l11-12 1 22q0 12-12 17l-2 13q17 7 18-11 1-5 4-4 6 21-13 24l-43-1z','M44 41q5 3 9 1m10-1q4 1 8-3m-14 9 3 2 3-3m-11 11q4 3 10 1m-22 8 5 4'],
['M20 70q3-15 15-17-2-15 15-25 12-8 29-7l7 6q-8 23-29 30-10 3-17 1-3 13-14 17l2-9z','M41 51q7-16 27-23M59 29q3 10 12 12m-27 4 7 6m-2-12 8 8m-1-12 8 8M75 26h1'],
['M29 77l9-22 10-13-1-8-10-11 13 5 11-2 10-11-4 14 7 5-10 5-6 12 18-8 5-11 3 15-26 13-7 14-5 2 4-18-9 6-8 16z','M44 52l9-9m-13 15 12-12m7-15h4m-14 25 9-10m11-4 6-7'],
['M50 79l1-23Q31 54 21 38q18-3 29 10-12-16-9-30 13 4 16 19 5-15 17-18 0 15-14 27 14-10 24-6-5 13-25 16l-3 23z','M53 51 30 42m24 7-8-22m12 18 10-18m-9 24 17-7m-22 17 11-7']],
group:[
['M20 76V51q0-33 31-33t32 33v25H64V51q0-15-13-15T38 51v25z','M24 50h12m-10-12 13 6m-8-17 12 12m-1-17 6 14m6-16v14m14-11-7 13m17-4-12 10m16 2-14 6M24 67h12m30 0h14'],
['M16 57h70v9H16zM22 56V27h7v29zm51 0V27h7v29zM20 66h11v10H20zm50 0h12v10H70z','M25 29q25 40 52 0M34 41v15m8-9v9m9-7v7m9-8v8m9-14v14'],
['M23 70q-5-16 9-31-1 13 5 14-5-22 17-39-2 15 11 22 13 9 14 28-8 14-26 13z','M42 70q-9-10 3-24-1 11 7 12l3-14q15 16 5 26M25 80h56'],
['M17 72V39l34-23 35 23v33h-8V43L51 25 26 43v29zM30 73V46l21-15 22 15v27h-7V49l-15-9-15 10v23z','M42 72V52l10-6 10 7v19m-42 5h63'],
['M38 74l4-31 13-5 8 36zM48 43 23 31l4-11 23 17zM52 37l10-23 12 4-17 23zM56 42l26 11-4 11-24-17zM49 45 38 68l-10-4 15-23z','M42 71h18m-12-2v-7h6v7M28 26l15 9m20-15-6 13m6 13 12 7'],
['M17 40 51 20l34 20v5H17zM22 68h59v6H22zM18 76h67v5H18zM27 47h8v20h-8zm20 0h8v20h-8zm20 0h8v20h-8z','M26 36l25-11 25 11M30 50v13m20-13v13m20-13v13'],
['M17 60q32 7 69-5l-12 17q-18 6-42 1zM48 58V17h4v41zM45 21 24 53q12 4 21 2zM55 22l20 28-20 4z','M55 29l13 17m-26-12-10 16M28 65l9 4m9-3-6 10m18-12-6 10m18-13-6 10'],
['M17 54q19-7 34-28 16 19 34 28l-5 5-7-2v19H29V57l-7 2zM49 26V15l13 3-9 6z','M26 53q18-9 25-23-4 16-9 23m10-23 9 22m-27 7v11m13-15-6 17m9-17 6 18m10-17v13'],
['M26 67q-5-7 1-12-4-7 3-12-1-8 7-11 1-10 13-13 12 3 15 12 9 3 9 11 7 5 5 12 6 6 0 12l3 5-4 4H25l-4-4z','M38 32q13 5 26-1m-33 12q22 6 42-1m-45 13q24 5 48-1m-47 12 14 1m18-1h15m-30 5v-6a6 6 0 0112 0v6'],
['M19 48q0-17 32-19t33 18q0 13-28 16v9h12v6H38v-6h10v-9Q19 61 19 48z','M24 46q3-12 29-13 22 0 25 11M27 48q24 13 48 0m-37-23-3-5m14 3v-6m14 8 3-5']],
channel:[
['M25 73h52v5H25zM35 72l8-29h16l10 29zM39 40h24v4H39zM42 37V27h18v10zM37 25l14-10 14 10z','M43 69l17-10m-15-1 12-7m-9-15v-7m6 7v-7M18 27l16 3m-16 9 16-5m31-4 15-4m-15 8 16 5'],
['M30 21l8-2 6 27q2 9 9 8 8-1 6-10l-6-28 8-2 7 29q3 17-10 21l3 15-8 2-4-16q-10 0-14-17z','M23 23q-4 13 3 23m-9-24q-4 14 3 25m48-30q9 9 9 21m-4-26q10 10 11 23'],
['M47 24h7v52h-7zM20 69h61v7H20zM48 23l24-11 4 7-25 12zM51 40l23 13-4 8-23-16z','M56 21l4 7m9-14 4 7M56 43l-4 6m13-1-4 7M24 58l16-9m-15 3 12-7'],
['M36 40l17-13 15 20-17 13zM18 45l13-10 12 16-14 11zM61 27l13-11 13 16-14 12zM50 58l6-3 6 10-6 3z','M22 44l12 15m-9-18 12 15m30-30 11 13m-7-16 11 14m-44 4 9 11M36 68q11 6 19 2m-22 6q16 8 28 1'],
['M22 72h58v6H22zM30 69V31h9v31h34v7zM40 35v-8h32v8zM49 26v-8h10v8zM37 17h36v5H37zM49 36h10v10h12v7H42v-7h7z','M42 57h28m-31 2h30m-37-24h4m-4 8h4m-4 12h4'],
['M18 44l14-4q21-4 38-20l9 43q-22-9-43-6l-12 4zM35 59l7-1 7 15-8 2z','M27 45l3 10m6-12 4 10m24-22 5 22m-27-7 14-4m23-12 5-4m-4 13 7-1'],
['M21 43l49-23 8 16-51 23zM68 19l7-4 12 22-7 3zM43 55l8-5 5 7-4 3 12 18h-6L48 63l-9 15h-7z','M31 43l5 8m20-20 6 11M23 45l3-1m23 15h2'],
['M46 35h8l14 42h-8l-3-9H44l-3 9h-8zM45 34l5-12 6 12z','M47 58l9 8m-3-16-9 15m4-16 5 7M38 39q-9-9-2-20m-5 24q-13-13-3-29m36 24q8-11 0-19m6 23q13-15 0-29'],
['M18 68l30-31-5 14L67 21l-6 17 21-20-8 26q12 24-11 28-12 1-16-8l-24 13 11-12z','M51 55q0-13 13-13 11-1 12 10M32 65l17-11m-1-7 9-10m7 28 6-2'],
['M38 25q0-14 13-14t13 14h6v7H32v-7zM32 35h39l-5 29 6 7v5H30v-5l7-7z','M43 25q0-8 8-8t8 8M41 38l4 20m16-20-4 20m-7-20v9m-9 18h19m-13-7q-2-8 4-12 0 4 4 8l-2 5z']]
};
const papers=[['#ebd3a2','#85542f','#35281c'],['#dc805f','#993e35','#321f23'],['#89a5bb','#456683','#192d42'],['#a9b79c','#607369','#213932'],['#a1a1a0','#576068','#232a32'],['#c2afc6','#786481','#382d44'],['#98bfe2','#456cad','#233955'],['#d39b7e','#945543','#462e29'],['#e9c66c','#978139','#343a2f'],['#7fa69c','#426b65','#173732']];
const gold='#fff1ce';
const dot=(x,y,r,fill)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
const line=(d,ink,w=1)=>'<path d="'+d+'" stroke="'+ink+'" stroke-width="'+w+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
const fill=(d,ink)=>'<path d="'+d+'" fill="'+ink+'"/>';
const ring=(r,col,w=1,dash='')=>'<circle cx="50" cy="50" r="'+r+'" fill="none" stroke="'+col+'" stroke-width="'+w+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
const n=(count,fn)=>Array.from({length:count},(_,i)=>fn(i)).join('');
const rot=(ang,body)=>'<g transform="rotate('+ang+' 50 50)">'+body+'</g>';
const marks=[
 (a,b)=>ring(47,a,3)+ring(46,b,.9,'1.2 2.8'),
 (a,b)=>ring(45.5,a,4)+n(8,i=>rot(i*45,fill('M48 4l2-2 2 2-2 2z',b))),
 (a,b)=>ring(44.5,a,.9)+ring(47,a,2.4,'1.6 3'),
 (a,b)=>ring(46,a,3.8)+n(16,i=>rot(i*22.5,dot(50,4,1.3,b))),
 (a,b)=>n(40,i=>rot(i*9,line(i%5?'M50 3v3':'M50 3v6',a,i%5?1:2.4)))+ring(46,b,.5),
 (a,b)=>ring(46,a,2)+n(4,i=>rot(i*90,line('M42 5q8-2 16 0M44 7q6-2 12 0',b,1.2))),
 (a,b)=>n(32,i=>rot(i*11.25,fill('M48 4q6-1 5 3-4 0-5-3',i%2?a:b)))+ring(44,a,.7),
 (a,b)=>ring(47,a,2)+ring(43.7,a,1.3)+n(36,i=>rot(i*10,line('M50 3v3',b,1.1))),
 (a,b)=>n(24,i=>rot(i*15,'<ellipse cx="50" cy="5" rx="4.3" ry="1.7" fill="none" stroke="'+(i%2?a:b)+'" stroke-width="1.6"/>'))+ring(42.8,a,.7),
 (a,b)=>ring(46,a,1.2)+n(8,i=>rot(i*45,fill('M47 5l3-4 3 4-3 2z',i%2?a:b)))];
const fields=[
 i=>line('M0 '+(11*i)+'h100', 'currentColor',.55),
 i=>line('M-8 '+i*12+'q23-10 47 0t47 0 40 0','currentColor',1),
 i=>'<ellipse cx="80" cy="22" rx="'+(5+i*10)+'" ry="'+(4+i*7)+'" fill="none" stroke="currentColor"/>',
 i=>line('M'+(i*12)+' 0v100M0 '+i*12+'h100','currentColor',.65),
 i=>line('M-15 '+i*13+'l135-48','currentColor',1.2),
 i=>n(7,j=>dot(i*14+(j%2)*7,j*16,1.2,'currentColor')),
 i=>line('M0 '+i*12+'l50-18 50 18','currentColor',.9),
 i=>'<ellipse cx="2" cy="49" rx="'+(10+i*12)+'" ry="'+(8+i*12)+'" fill="none" stroke="currentColor" stroke-width=".8"/>',
 i=>rot(i*23,line('M50 0v100','currentColor',1.3)),
 i=>line('M-20 '+i*12+'q15 -12 30 0t30 0 30 0 30 0','currentColor',1.3)
];
function image(kind,key){
 c.path(kind,key);const [die,paper,frame]=key,[ground,mid,ink]=papers[paper],[shape,cut]=dies[kind][die];
 return '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 100 100"><defs><linearGradient id="p" x2=".82" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="'+gold+'"/><stop offset=".23" stop-color="'+ground+'"/><stop offset=".88" stop-color="'+ground+'"/><stop offset="1" stop-color="'+mid+'"/></linearGradient><clipPath id="disc"><circle cx="50" cy="50" r="44"/></clipPath></defs>'+dot(50,50,50,ink)+dot(50,49,48.5,'url(#p)')+'<g clip-path="url(#disc)" color="'+mid+'" opacity=".47">'+n(10,fields[paper])+'</g>'+marks[frame](ink,gold)+'<g transform="translate(5 8) scale(.9)"><g transform="translate(1 1.8)">'+fill(shape,gold)+'</g>'+fill(shape,ink)+line(cut,ground,1.55)+'</g>'+line('M38 86h6m12 0h6',mid,1)+n(3,i=>dot(47+i*3,86,.65,ink))+'</svg>';
}
module.exports=Object.freeze({...c,accept:valid,image});
