"""Pack the independently sculpted renders into object stills, wallpaper impressions and etched diagrams.
Run in the project root: python design/editions/pack.py /tmp/editions . --proof-dir /tmp/proof
Build dependencies (offline assets only): Pillow, numpy, contourpy.
"""
from pathlib import Path
import math,sys,hashlib,argparse
from PIL import Image,ImageFilter,ImageEnhance,ImageDraw,ImageFont
import numpy as np
from contourpy import contour_generator
p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('project',type=Path);p.add_argument('--proof-dir',type=Path);a=p.parse_args()
out=a.project/'public';(out/'editions').mkdir(exist_ok=True)
themes={
'paper':('751f34','c49665','f4ebd9','SEAL PRESS','Почтовая печать'),
'manuscript':('7e3b30','506e57','efeadb','FOLDED LANDSCAPE','Складная панорама'),
'archive':('b9bdbe','e3e1d8','101112','MAGNETIC TAPE','Магнитная лента'),
'cyanotype':('98c6dc','deeee8','102e53','CONTACT FRAME','Контактная рама'),
'binding':('c6be97','ddc493','30382f','BOOKBINDING PRESS','Книжный пресс'),
'dark':('b59880','ba704b','151516','TELEGRAPH KEY','Телеграфный ключ'),
'light':('58769f','a54d44','eef1f8','AIR POST','Аэрограмма'),
'aurora':('afb0da','80c4c4','121225','OPTICAL BENCH','Оптическая скамья'),
'ember':('daab7d','ea9771','1b100b','DESK BELL','Почтовый звонок'),
'forest':('a5bba0','abc28d','101c15','BOTANISTS JOURNAL','Полевой блокнот'),
'rose':('d7a3a8','d3b797','281b23','SILK FAN','Шёлковый веер')}
for name,(ink,accent,bg,stamp,ru) in themes.items():
    raw=a.source/(name+'.png')
    if not raw.is_file():continue
    im=Image.open(raw).convert('RGBA');mask=im.getchannel('A')
    box=mask.point(lambda q:255 if q>50 else 0).getbbox()
    if not box:raise ValueError(name)
    im=im.crop((max(0,box[0]-2),max(0,box[1]-2),min(im.width,box[2]+2),min(im.height,box[3]+2)))
    im.thumbnail((652,502),Image.Resampling.LANCZOS)
    card=Image.new('RGBA',(700,560));x=(700-im.width)//2;y=(560-im.height)//2-6
    # Subtle contact shadow, independent of the backdrop; no baked opaque floor.
    sm=Image.new('L',card.size);sh=im.getchannel('A').resize((int(im.width*.87),int(im.height*.14)),Image.Resampling.LANCZOS)
    sm.paste(sh,(x+int(im.width*.05),y+im.height-int(im.height*.12)-4))
    shadow=Image.new('RGBA',card.size,(31,20,19,0));shadow.putalpha(sm.filter(ImageFilter.GaussianBlur(12)).point(lambda n:int(n*.27)))
    card=Image.alpha_composite(card,shadow);card.alpha_composite(im,(x,y))
    card.save(out/'editions'/f'{name}.webp',method=6,quality=83)
    # Quieter companion for high-density message threads; preserve depth rather than flat recolouring.
    colour=ImageEnhance.Color(card.convert('RGB')).enhance(.58);colour=ImageEnhance.Contrast(colour).enhance(.92);colour.putalpha(card.getchannel('A').point(lambda n:int(n*(.47 if name in ['paper','light','manuscript'] else .36))))
    colour.thumbnail((570,456),Image.Resampling.LANCZOS)
    colour.save(out/'wallpapers'/f'{name}.webp',method=6,quality=71)
    # Etched diagrams are derived from luminance contours, not hand-waved generic decorations.
    ar=np.array(card.resize((218,174),Image.Resampling.LANCZOS));alpha=ar[:,:,3]/255
    rgb=ar[:,:,:3];light=(.2126*rgb[:,:,0]+.7152*rgb[:,:,1]+.0722*rgb[:,:,2])/255
    tone=(1-light)*alpha
    def paths(arr,levels):
        gp=contour_generator(z=arr);result=[]
        for level in levels:
            for poly in gp.lines(float(level)):
                if len(poly)<9:continue
                chord=np.diff(poly,axis=0);length=np.linalg.norm(chord,axis=1).sum()
                if length<17:continue
                # Polygon simplification for low bandwidth; closed rings keep their starting point.
                def simplify(v,eps=.90):
                    if len(v)<4:return [v[0],v[-1]]
                    h=v[-1]-v[0];den=h[0]*h[0]+h[1]*h[1]
                    if den:
                        tau=np.clip(((v[:,0]-v[0,0])*h[0]+(v[:,1]-v[0,1])*h[1])/den,0,1)
                        ds=np.linalg.norm(v-(v[0]+tau[:,None]*h),axis=1)
                    else:ds=np.linalg.norm(v-v[0],axis=1)
                    k=int(np.argmax(ds))
                    if ds[k]<=eps:return [v[0],v[-1]]
                    return simplify(v[:k+1],eps)[:-1]+simplify(v[k:],eps)
                pts=simplify(poly)
                if len(pts)<3:continue
                d='M'+' '.join(f'{int(round(xx))},{int(round(yy))}' for xx,yy in pts)
                if np.linalg.norm(poly[0]-poly[-1])<1.6:d+='Z'
                result.append(d)
        return ''.join(result)
    silhouette=paths(alpha,[.62]);tones=paths(tone,[.24,.49,.70])
    fig=list(themes).index(name)+1;sg=f'<g transform="translate(15 5)"><path d="{silhouette}" fill="none" stroke="#{ink}" stroke-width="1"/><path d="{tones}" fill="none" stroke="#{ink}" stroke-width=".58"/></g>'
    reg=(f'<g stroke="#{accent}" stroke-width=".7" fill="none"><path d="M8 15h12m-6-6v12M228 15h12m-6-6v12M8 179h12m-6-6v12M228 179h12m-6-6v12"/></g>'
         f'<path d="M30 179h38m4 0h8M165 179h54" stroke="#{ink}" fill="none" stroke-width=".65"/>')
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 192"><g opacity=".87">{reg}{sg}</g></svg>'
    # Full-colour theme sample; wallpapers use only a quieter keyline and calibration marks.
    (out/'editions'/f'{name}.svg').write_text(svg)
    cal=('<path d="M12 16h27m-13-6v12M191 16h26m-13-6v12M211 31v21m-5-7h10" stroke-width=".65" fill="none"/>'
         '<path d="M31 38h45m4 0h9M31 42h17" stroke-width=".85"/>')
    lead=f'<g stroke="#{ink}" opacity=".22">{cal}</g>'
    ww=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 230 130">{lead}<text x="32" y="58" fill="#{ink}" opacity=".42" font-family="monospace" font-size="7" letter-spacing=".8">M / {fig:02d}</text></svg>'
    (out/'wallpapers'/f'{name}.svg').write_text(ww)
    if name in list(themes)[:5]:(out/'plates'/f'{name}.svg').write_text(svg)
    if a.proof_dir:
        a.proof_dir.mkdir(exist_ok=True,parents=True)
        proof=Image.new('RGBA',card.size,'#'+bg);proof.alpha_composite(card);proof.convert('RGB').save(a.proof_dir/(name+'.jpg'),quality=85)
