"""Adds a faint ground shadow and writes bounded-size, transparent WebP."""
from pathlib import Path
from PIL import Image,ImageEnhance,ImageFilter
import sys
src,dst=map(Path,sys.argv[1:]);dst.mkdir(exist_ok=True,parents=True)
for path in sorted(src.glob('*.png')):
    im=Image.open(path).convert('RGBA')
    mask=im.getchannel('A')
    # Preserve the sculpt and all polished edges. Ambient grounding is pre-baked in the image.
    bbox=mask.point(lambda q:q if q>=6 else 0).getbbox()
    if not bbox:raise ValueError(path)
    crop=im.crop(bbox);w,h=crop.size
    im=Image.new('RGBA',(w+60,h+56));im.paste(crop,(30,19))
    blur=Image.new('L',im.size)
    squish=crop.getchannel('A').resize((w,round(h*.34)),Image.Resampling.LANCZOS)
    blur.paste(squish,(30,round(h*.67)+24))
    blur=ImageEnhance.Brightness(blur.filter(ImageFilter.GaussianBlur(12))).enhance(.25)
    shadow=Image.new('RGBA',im.size,(26,18,18,0));shadow.putalpha(blur)
    Image.alpha_composite(shadow,im).save(dst/(path.stem+'.webp'),format='WEBP',method=6,quality=78)
