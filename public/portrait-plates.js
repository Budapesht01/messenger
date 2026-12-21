/* Mesht ex libris, first edition. Artwork is fixed, versioned and same-origin; no
 * SVG, colours, URLs, CSS or free-form strings enter the renderer from a profile. */
(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports=factory();
    else root.MeshtPortraits=factory();
})(typeof globalThis==='undefined'?this:globalThis,function(){
'use strict';
const names=[
 ['Лиса','Сова','Ворон','Заяц','Медведь','Мотылёк','Рысь','Тюлень','Олень','Кошка'],
 ['Верже','Прилив','Топография','Синий атлас','Полудиск','Ночной сад','Дюны','Нотный стан','Полярная ночь','Манускрипт'],
 ['Кант','Цепь','Перфорация','Лавр','Компас','Переплёт','Пломба','Зубцы','Орбиты','Риски']
];
const namesEn=[
 ['Fox','Owl','Raven','Hare','Bear','Moth','Lynx','Seal','Deer','Cat'],
 ['Laid paper','Tide','Contour','Blue atlas','Half sun','Night garden','Dunes','Stave','Polar night','Manuscript'],
 ['Keyline','Chain','Perforation','Laurel','Compass','Binding','Seal','Gear','Orbits','Ticks']
];
// A second catalogue uses immutable renders of originally modelled Blender geometry.
// Keep the original frame numbers and generated SVG bytes exactly as released.
const sculptedNames=['Серебро','Медь','Бронза','Орех','Известняк','Сланец','Латунь','Стекло'];
const sculptedNamesEn=['Silver chain','Copper chain','Cast bronze','Walnut','Limestone','Slate','Brass gear','Cut glass'];
const sculptedCount=sculptedNames.length;
// ground, field ink, enamel highlight. Animal ink/ivory are deliberately stable across editions.
const palette=[
 ['#e1c8a4','#887560','#cb4f36'],['#7fa6a1','#426969','#fdc378'],['#a2a380','#535e49','#f8ca7b'],
 ['#6c8fab','#375574','#e5b469'],['#d98d71','#935843','#ffdaa0'],['#8e9b86','#4b6755','#e7ba77'],
 ['#d3aa76','#9b6b46','#ffe1a0'],['#b69caa','#745e71','#f8d59c'],['#718199','#414f6a','#ebbe88'],
 ['#dbbfa6','#956b5f','#c95442']
];
const ink='#212c2a', paper='#f8e9c9';
const p=(d,fill=ink,extra='')=>'<path d="'+d+'" fill="'+fill+'" '+extra+'/>';
const line=(d,col=paper,w=1.5)=>'<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
const dot=(x,y,r,c=ink)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
const ring=(r,c,w,dash='')=>'<circle cx="60" cy="60" r="'+r+'" fill="none" stroke="'+c+'" stroke-width="'+w+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const spin=(deg,s)=>'<g transform="rotate('+deg+' 60 60)">'+s+'</g>';
const motifs=[
 c=>repeat(17,i=>line('M0 '+i*8+'h120',c,.65))+repeat(5,i=>line('M'+(7+i*27)+' 0v120',c,1)),
 c=>repeat(12,i=>line('M-16 '+(7+i*11)+'q18 -13 40 0t40 0 42 0 40 0',c,1.3)),
 c=>repeat(12,i=>'<ellipse cx="22" cy="5" rx="'+(8+i*12)+'" ry="'+(12+i*9)+'" transform="rotate(-18 22 5)" stroke="'+c+'" stroke-width="1.25" fill="none"/>'),
 c=>repeat(17,i=>line('M0 '+i*8+'h120M'+i*8+' 0v120',c,.65))+repeat(4,i=>repeat(4,j=>line('M'+(8+32*i)+' '+(9+32*j)+'h6m-3 -3v6',paper,1))),
 c=>dot(77,32,28,'#ffd7a0')+repeat(9,i=>line('M0 '+(72+i*6)+'h120',c,1.95)),
 c=>repeat(6,i=>repeat(6,j=>'<g transform="translate('+(i*26+(j%2)*10-7)+' '+(j*25)+')">'+p('M0 10Q-8 2 -7 -2Q1 -1 0 10M1 7Q5 -3 10 -3Q9 5 1 7',c)+'</g>')),
 c=>repeat(11,i=>line('M-8 '+(i*10-6)+'C18 '+(i*10+7)+' 41 '+(i*10+8)+' 69 '+(i*10-1)+'S111 '+(i*10-12)+' 132 '+(i*10+1),c,1.8)),
 c=>repeat(3,j=>repeat(5,i=>line('M0 '+(14+j*37+i*3.6)+'h120',c,.85)))+repeat(9,i=>dot((31*i+9)%113,(57*i+8)%117,1.7,c)),
 c=>repeat(43,i=>dot((37*i+9)%117,(53*i+7)%113,i%5===0?1.7:.8,paper))+line('M8 87L32 62 59 74 87 28 110 43',c,1.2),
 c=>repeat(19,i=>repeat(5,j=>line('M'+(5+j*25+(i%3)*1.5)+' '+(5+i*6.4)+'q3 -2 6 0t7 -1',c,.9)))+line('M14 0v120M17 0v120','#ab5648',1.25)
];
// Engraved animal portraits. The repeated inks unify the set; eyes, silhouettes,
// necklines, negative space and contours are drawn separately for each plate.
const heads=[
 a=>p('M24 96Q28 85 43 79L42 73 25 52 30 55 27 25 51 41Q61 37 69 40L91 24 88 51 96 50 84 68 70 78Q86 82 96 98Q64 109 24 96Z')+p('M33 35L46 44 36 52Z M85 34L75 43 84 49Z',a)+p('M33 56Q44 57 53 64L61 70 72 62 86 55 77 69 61 80 46 69Z',paper)+p('M55 68L67 67 61 74Z')+line('M39 54l10 3m22 0 9-5',paper,2.4)+line('M42 84l12 9 10-10 6 9 8-8',a,1.8),
 a=>p('M28 95Q30 79 38 68Q30 54 34 39L31 28 48 36Q59 32 72 36L88 27 85 42Q90 57 80 71Q88 83 92 96Q63 107 28 95Z')+p('M35 44Q47 37 59 51Q72 37 84 43Q82 59 61 69Q43 65 35 44Z',paper)+dot(49,51,6.7)+dot(72,51,6.7)+dot(50,50,2,a)+dot(71,50,2,a)+p('M55 58L66 58 60 68Z',a)+repeat(4,i=>line('M'+(39+i*8)+' '+(77+i%2*4)+'l5 4 5-5',paper,1.5))+line('M35 91q23 10 51 0',a),
 a=>p('M22 98Q31 75 40 63Q35 40 54 34Q70 26 81 42L99 51 97 55 76 54Q73 67 63 72L84 91 91 97Q61 107 22 98Z')+p('M74 43L97 52 75 51Z',a)+p('M37 73Q62 67 65 59Q60 76 38 85Z','#495754')+line('M35 91q12 -10 19-21m-10 24q9-9 13-16m13-35 5 1',paper,1.6)+dot(68,44,2.6,paper)+dot(69,44,1)+line('M47 36q11-6 22 0',a,1.8),
 a=>p('M27 97Q29 80 48 72Q38 62 46 48Q26 26 32 16Q38 11 53 43L60 42Q57 14 66 13Q75 16 70 46Q83 52 82 62L91 68 83 75 70 75Q87 83 91 98Q62 108 27 97Z')+line('M36 21q7 8 13 22m16-24 0 22',a,3.8)+p('M68 64Q74 66 84 67L80 73 69 72 61 68Z',paper)+dot(70,57,2.6,paper)+dot(71,57,1.1)+p('M82 66L89 68 84 70Z',a)+line('M42 83l10 9 8-7 6 6 7-5',paper),
 a=>p('M22 98Q25 84 39 77Q32 69 33 55Q22 52 25 40Q29 31 41 36Q58 27 73 36Q87 29 92 40Q96 51 86 56Q87 70 80 77Q93 86 97 98Q62 109 22 98Z')+dot(34,45,5,'#56605b')+dot(84,45,5,'#56605b')+p('M45 65Q49 54 59 56Q73 54 78 66Q79 80 60 83Q41 81 45 65Z',paper)+p('M52 62Q60 59 68 62L63 68 58 68Z')+line('M60 68v4m-7 2q4 2 7-2 4 3 8 0',ink,1.5)+line('M40 54l8-2m24 0 8 2',paper,2)+line('M37 86q21 13 46 0',a,2.3),
 a=>p('M58 54Q46 35 23 32Q18 48 28 65L40 72Q27 72 32 85Q38 97 53 86L59 73Q62 89 71 91Q88 95 92 79Q91 72 83 69Q97 55 97 30Q77 32 63 52Q64 39 59 40Q55 40 58 54Z')+p('M26 38Q39 40 53 56L31 48Z M92 37Q76 40 67 55L88 47Z',a)+line('M27 53q14 6 24 11m20-1 19-13m-51 26 12-5m20-1 12 7',paper,2.1)+dot(40,56,3,paper)+dot(81,55,3,paper)+line('M58 44q-3-12-10-14m15 15q3-12 11-16',ink,1.8)+line('M60 56v17',a,2.5),
 a=>p('M21 98Q28 83 44 78L32 73 37 69 24 59 32 58 30 29 26 19 43 31 51 40Q61 35 70 40L83 31 93 17 89 32 89 56 96 55 87 68 89 74 76 78Q91 85 98 99Q62 109 21 98Z')+p('M34 34L46 43 37 49Z M85 34L75 43 84 49Z',a)+p('M42 62L53 64 60 61 69 65 80 59 74 71 60 76 48 70Z',paper)+p('M55 62L65 62 60 67Z')+line('M39 54l10 1m22 1 10-5m-23-8 1 6',paper,1.8)+repeat(4,i=>dot(42+(i%2)*4,80+i*3,1.5,a)),
 a=>p('M20 97Q23 88 34 81Q45 73 44 59Q43 45 52 38Q65 26 78 34Q89 40 89 51L96 59Q101 69 88 72L71 73Q70 79 83 87L96 96Q72 108 20 97Z')+p('M68 56Q78 52 90 55L96 61Q97 69 85 70Q74 72 66 66Z',paper)+p('M86 56L94 57 93 61 87 62Z')+dot(73,48,3.1,paper)+dot(74,48,1.5)+line('M87 64l12 3m-14-1 12 6m-24 7q-8 9-21 11',paper,1.4)+line('M34 87q9-4 14-9',a,3),
 a=>line('M47 45Q33 34 29 18m10 17-11-2m6-7 4-9m32 27q15-9 21-27m-13 18 12-3m-7-6-4-9',ink,4)+p('M26 96Q33 84 48 79L51 70 43 54Q34 53 27 40Q39 39 48 45Q61 37 72 44Q82 38 93 40Q87 52 77 54L71 69 70 78Q84 82 94 98Q62 109 26 96Z')+p('M51 58L60 63 69 57 65 70 61 76 56 70Z',paper)+p('M55 68L65 68 61 74Z')+line('M45 54l6 1m18 0 6-2m-30 30 12 10 7-9',a,2.1),
 a=>p('M22 98Q30 82 43 78Q33 71 33 55L31 29 50 40Q59 36 70 40L87 29 88 52Q91 68 78 78Q89 83 98 99Q61 109 22 98Z')+p('M36 36L46 44 38 48Z M82 36L75 43 82 46Z',a)+p('M49 66Q53 58 60 62Q70 58 73 66Q70 74 61 76Q50 73 49 66Z',paper)+p('M56 62L64 62 60 67Z')+line('M40 56q5-4 11-2m19 0q6-3 10 0m-21-9 1 5',paper,1.7)+line('M50 66l-17-1m16 4-17 4m40-6 17-4m-17 7 15 3',ink,1.25)+line('M42 84q17 12 35 0',a,2)
];
const frames=[
 a=>ring(54.5,ink,1.7)+ring(52.4,paper,.85),
 a=>ring(55,ink,1)+repeat(24,i=>spin(i*15,'<ellipse cx="60" cy="6.8" rx="4.3" ry="2.4" fill="none" stroke="'+ink+'" stroke-width="1.6"/>'+line('M64 7l4 .7',paper,1.3))),
 a=>ring(54,ink,5.8)+repeat(36,i=>spin(i*10,dot(60,6,1.28,paper))),
 a=>ring(54,ink,.9)+repeat(18,i=>spin(i*20,p('M60 5q-5 0-7 6 6-1 7-6m1 0q5 0 6-3-5-1-6 3',ink))),
 a=>ring(53.8,ink,1.3)+repeat(4,i=>spin(i*90,p('M60 3l4 7-4-1-4 1Z',ink)+dot(60,7,1,a)))+ring(51.5,paper,1,'1 8'),
 a=>ring(54,ink,4.2)+repeat(32,i=>spin(i*11.25,line('M57 5l4 3',paper,1.3))),
 a=>ring(55,ink,1)+ring(52.5,ink,.7)+spin(-37,p('M56 2l3 -1 3 1 3 1 1 3-1 4-4 2-4-1-2-3Z',a)+line('M58 6l1 2 4-3',ink,.85)),
 a=>ring(52.8,ink,2.2)+repeat(28,i=>spin(i*360/28,p('M57.6 7.5l.8-3.1h3.2l.8 3.1Z',ink))),
 a=>ring(55,ink,.95)+ring(52,ink,.95)+spin(50,dot(60,6.3,2.65,a))+spin(219,dot(60,8,2,ink)),
 a=>ring(54,ink,.8)+repeat(48,i=>spin(i*7.5,line('M60 4v'+(i%4?2.8:5.7),ink,i%4?.75:1.55)))
];
function valid(k){return Array.isArray(k)&&k.length===3&&
 Number.isInteger(k[0])&&k[0]>=0&&k[0]<10&&Number.isInteger(k[1])&&k[1]>=0&&k[1]<10&&
 Number.isInteger(k[2])&&k[2]>=0&&k[2]<10+sculptedCount;}
function fromPath(v){
 const m=typeof v==='string' && /^\/portraits\/v([12])\/([0-9])-([0-9])-([0-9])\.svg$/.exec(v);
 if(!m)return null;
 const n=Number(m[4]),k=[Number(m[2]),Number(m[3]),n+(m[1]==='2'?10:0)];
 return valid(k)&&path(k)===v?k:null;
}
function path(k){
 if(!valid(k))throw new RangeError('Invalid portrait');
 return k[2]<10?'/portraits/v1/'+k.join('-')+'.svg':'/portraits/v2/'+[k[0],k[1],k[2]-10].join('-')+'.svg';
}
function image(k,sculptedArt){
 if(!valid(k))throw new RangeError('Invalid portrait');
 const [animal,bg,frame]=k,[ground,field,accent]=palette[bg];
 const layer=frame<10?frames[frame](accent):sculptedLayer(sculptedArt);
 return '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><defs><clipPath id="disc"><circle cx="60" cy="60" r="60"/></clipPath></defs><g clip-path="url(#disc)"><rect width="120" height="120" fill="'+ground+'"/><g opacity=".7">'+motifs[bg](field)+'</g>'+heads[animal](accent)+layer+'</g></svg>';
}
function sculptedLayer(art){
 if(typeof art!=='string'||art.length>60000||!/^UklGR[A-Za-z0-9+/]+={0,2}$/.test(art))throw new RangeError('Invalid sculpted frame art');
 // A narrow inner cast shadow grounds the rendered object on the flat artwork.
 return ring(49.8,'#1b140c',2.2).replace('/>',' opacity=".23"/>')+
   '<image width="120" height="120" href="data:image/webp;base64,'+art+'"/>';
}
return Object.freeze({names,namesEn,sculptedNames,sculptedNamesEn,sculptedCount,image,path,fromPath,valid});
});
