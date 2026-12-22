/* node design/engravers/compose.cjs /path/to/20/transparent/renders
   The printing bed uses twice-size copperplate paths under each sculpture.
   All coordinates in design units of a 680 × 170 cover. */
const sharp = require('sharp');
const path = require('node:path');
const src = process.argv[2];
if (!src) throw new Error('Pass the directory of Cycles renders.');
const out = path.resolve(__dirname, '../../public/banner-plates');
const stock = [
  '142635 386180 a6e3ff ffd486', '522433 ac5059 ffbf95 ffd890', '142f2b 42846c 9be6c3 d8c698',
  '282347 645d9a e3cbff f8be90', '522912 a85936 ffdc9a f8cc84',
  '102c48 245b8f c4eaff ffd169', 'c99f67 f2e4c6 784428 ab3b23', '275347 528b7e d4f2dc ffd893',
  '42262d 92464d ffcfb0 ffdb83', '222431 505875 cdd7ff ffac83',
  '8f4922 d48e45 ffe2a4 572c17', '163c38 3c817b 9ed7c7 eecd82', '133c63 337fb8 b5ecfb ffc784',
  '5c2633 b96351 ffc88e ffb490', '27412d 627b4a efec9c f8b96d',
  '0c1c42 2b5098 a3dbff ffce7b', '422440 955275 f7bded ffcb8c', '2d3a3a 536c6a b7e2d9 ffe19d',
  '141520 414164 ccbfff fad393', '44251e 97402a ffc499 ffd780',
].map(s => s.split(' ').map(c => '#' + c));
const {sin,cos,PI} = Math;
const many = (n, fn) => Array.from({length:n}, (_,i) => fn(i)).join('');
function bed(i) {
  const [ink, paper, silk, gold] = stock[i];
  let seed = 1083 + i;
  const rand = () => (seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 4294967296;
  const curve = (fn,n=120) => '<path d="M' + Array.from({length:n+1},(_,j) =>
    fn(j/n).map(v => v.toFixed(2)).join(' ')).join('L') + '"/>';
  const axis = '<path stroke-dasharray="3 5" d="M0 85H680 M340 0V170"/>';
  const dial = (cx,cy,r,n) => '<g transform="translate('+cx+' '+cy+')"><circle r="'+r+'"/>' +
    many(n, k=>'<path transform="rotate('+k*360/n+')" d="M0 '+r+'v'+(k%6 ? -3:-10)+'"/>')+'</g>';
  let etch = '',leaf = '';
  if (i<5) {
    // Interleaved bands of machine-ruled silk.
    etch = many(47,k=>curve(t => [t*680,85 + (22+k*1.52)*sin((5.5+i*.46)*PI*t + k*.07+i)
        + 17*cos((12+i)*t-k*.056)]));
    leaf = many(3,k=>curve(t => [t*680,85+(33+18*k)*cos(16*t+i)+12*sin(30*t+i)]));
  } else if (i<10) {
    // Architectural projections of the same portal, mirrored in the margins.
    etch = axis + many(2,side=>'<g transform="translate('+(side*680)+' 0) scale('+(side?-1:1)+' 1)">'+
      many(26,k => {
        const w = 137-k*4.4, x = 119 + k*(i-7)*.81, y = 104-k*1.67;
        return '<path d="M'+(x-w)+' 180V'+y+'a'+w+' '+(w*.82)+' 0 0 1 '+(w*2)+' 0V180"/>';
      }) + '<path d="M0 16L320 85L0 154 M60 0V170 M230 0V170" stroke-dasharray="4 3"/></g>');
    leaf = dial(340,85,101,96)+'<path d="M15 139H665 M15 31H665"/>';
  } else if (i<15) {
    // Engraved botanical fans, with a different inclination for each specimen.
    etch = many(2,side=>'<g transform="translate('+(side*680)+' 0) scale('+(side?-1:1)+' 1)">'+
      many(3,k=>{
        const angle = -15 + k*38 + (i-12)*6;
        return '<g transform="translate(39 164) rotate('+angle+')"><path d="M0 0Q35 -79 133 -145"/>'+
          many(32,n=>{
            const t=n/33, x=70*t+63*t*t,y=-158*t+13*t*t,r=Math.pow(sin(PI*t),.75)*54;
            return many(2,s=>'<path d="M'+x+' '+y+'q'+(s?r*.9:-r*.6)+' '+(s?2:-r*.63)+' '+(s?r*1.22:-r*.36)+' '+(s?-r*.16:-r*1.13)+'"/>');
          })+'</g>';
      })+'</g>');
    leaf = many(9,k=>'<ellipse cx="340" cy="85" rx="'+(91+k*7)+'" ry="'+(75+k*10)+'" opacity=".5"/>');
  } else {
    etch = axis + many(15,k=>'<ellipse transform="rotate('+((i-17)*9+k*2-12)+' 340 85)" cx="340" cy="85" rx="'+(150+k*17)+'" ry="'+(16+k*7)+'"/>') +
      many(280,k=>'<circle cx="'+680*rand()+'" cy="'+170*rand()+'" r="'+(.22+rand()*.78)+'"/>');
    leaf = dial(340,85,100,96) + many(16,k=>'<path transform="translate('+680*rand()+' '+170*rand()+')" d="M-4 0H4M0 -4V4"/>');
  }
  return Buffer.from(`<svg width="1360" height="340" viewBox="0 0 680 170" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="stock" cx="47%" cy="20%" r="76%"><stop stop-color="${paper}"/><stop offset="1" stop-color="${ink}"/></radialGradient></defs>
    <rect width="680" height="170" fill="url(#stock)"/>
    <g fill="none" stroke="${silk}" stroke-width=".66" opacity=".54">${etch}</g>
    <g fill="none" stroke="${gold}" stroke-width=".87" opacity=".86">${leaf}
      <rect x="7" y="7" width="666" height="156"/>
      <path d="M0 13H29 M13 0V29 M651 13H680 M667 0V29 M0 157H29 M13 141V170 M651 157H680 M667 141V170"/>
    </g></svg>`);
}
async function plate(i) {
  const file = path.join(src,String(i+1).padStart(2,'0')+'.png');
  const {data:relief,info} = await sharp(file).trim({threshold:8}).resize(760,272,{fit:'inside'}).png().toBuffer({resolveWithObject:true});
  const left = Math.round((1360-info.width)/2), top = Math.round((332-info.height)/2);
  // Blur in a transparent margin so cast shadows do not clip at the object bounds.
  const overlays = [];
  for (const [radius,dx,dy,strength] of [[13,10,19,.55],[4,2,6,.45]]) {
    const input = await sharp(relief).extend({top:28,left:28,right:28,bottom:28,background:'#0000'})
      .linear([0,0,0,strength],[10,7,5,0]).blur(radius).png().toBuffer();
    overlays.push({input,top:top+dy-28,left:left+dx-28});
  }
  overlays.push({input:relief,top,left});
  const composite = await sharp(bed(i)).composite(overlays).png().toBuffer();
  return sharp(composite).resize(680,170).sharpen({sigma:.65}).png().toBuffer();
}
(async()=>{
  for (let sheet=0;sheet<4;sheet++) {
    const layers=[];
    for (let k=0;k<5;k++) layers.push({input:await plate(5*sheet+k),left:0,top:170*k});
    const result = await sharp({create:{width:680,height:850,channels:3,background:'#fff'}})
      .composite(layers).webp({quality:80,effort:6}).toFile(path.join(out,'bureau-0'+(sheet+1)+'.webp'));
    console.log(sheet+1,result.size);
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
