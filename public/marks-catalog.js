/* MESHT / Countermarks I. Order is an immutable wire format: append a new edition, never re-index. */
(function(root,f){if(typeof module==='object'&&module.exports)module.exports=f();else root.MeshtMarkCatalog=f();})(globalThis,()=>{
'use strict';
const names={
 user:['Морской конёк','Стриж','Гинкго','Лунный заяц','Перо цапли','Наутилус','Чёрный кот','Кои','Богомол','Ирис'],
 group:['Арка','Мост','Очаг','Свод','Мельница','Ротонда','Ладья','Шатёр','Улей','Круглый стол'],
 channel:['Маяк','Камертон','Семафор','Спутник','Печатный стан','Горн','Телескоп','Вышка','Комета','Фонарь'],
 stock:['Охра','Киноварь','Индиго','Селадон','Графит','Ирис','Ультрамарин','Терракота','Шафран','Малахит'],
 edge:['Гурт','Пломба','Перфорация','Лунки','Радиус','Корешок','Лавр','Рельсы','Цепь','Роза ветров']};
const namesEn={
 user:['Seahorse','Swift','Ginkgo','Moon hare','Heron quill','Nautilus','Black cat','Koi','Mantis','Iris'],
 group:['Arch','Bridge','Hearth','Vault','Windmill','Rotunda','Galley','Marquee','Hive','Round table'],
 channel:['Beacon','Tuning fork','Semaphore','Orbiter','Letterpress','Horn','Telescope','Tower','Comet','Lantern'],
 stock:['Ochre','Vermilion','Indigo','Celadon','Graphite','Iris','Ultramarine','Terracotta','Saffron','Malachite'],
 edge:['Milled','Seal','Perforation','Dimples','Radial','Spine','Laurel','Rails','Chain','Compass rose']};
const validKind=k=>k==='user'||k==='group'||k==='channel';
function path(kind,k){if(!validKind(kind)||!Array.isArray(k)||k.length!==3||!Array.from(k).every(i=>Number.isInteger(i)&&i>=0&&i<10))throw new RangeError('unknown mark');return '/api/marks/v1/'+kind+'/'+k.join('-')+'.svg';}
function parse(s,k){if(typeof s!=='string'||s.length>40)return null;const m=/^\/api\/marks\/v1\/(user|group|channel)\/(\d)-(\d)-(\d)\.svg$/.exec(s);if(!m||m[0]!==s||k!=null&&m[1]!==k)return null;return {kind:m[1],key:m.slice(2).map(Number)};}
function defaultValue(k){return path(k,k==='channel'?[0,2,4]:k==='group'?[0,3,1]:[0,0,0]);}
function emoji(s){return typeof s==='string'&&s.length>0&&s.length<=32&&!/[\r\n]/.test(s)&&/^(?:(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\p{Emoji_Modifier}|\u200D[\p{Extended_Pictographic}\p{Emoji_Presentation}])*|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)$/u.test(s);}
// These are the only two raster filename schemes ever emitted by Mesht (legacy disk/GridFS).
// For displaying an existing selection only: never permit a new URL in a profile update.
function legacyUpload(s){if(typeof s!=='string'||s.length>95)return false;
 const m=/^\/uploads\/(?:[0-9]{10,16}_[a-z0-9]{1,6}|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(?:png|jpe?g|webp|gif)$/i.exec(s);
 return !!m&&m[0]===s;}
function photo(s){if(typeof s!=='string'||s.length<36||s.length>400000||/[\r\n]/.test(s))return false;
 const m=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(s);if(!m||m[2].length%4!==0)return false;const raw=atob(m[2].slice(0,32));if(m[1]==='png')return raw.startsWith('\x89PNG\r\n\x1a\n')&&raw.slice(12,16)==='IHDR';if(m[1]==='jpeg')return raw.startsWith('\xff\xd8\xff');return raw.startsWith('RIFF')&&raw.slice(8,12)==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(raw.slice(12,16));}
return Object.freeze({names,namesEn,path,parse,validKind,defaultValue,emoji,photo,legacyUpload});
});
