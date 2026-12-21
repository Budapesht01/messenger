"""Rebuild Mesht's deterministic original raster plates (dev only).
Requires Python, Playwright/Chromium, Pillow. No external files or network.
BROWSER_BIN=/path/to/chromium python tools/make-banner-plates.py
"""
from io import BytesIO
from pathlib import Path
import base64, hashlib, json, os, shutil
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw
root=Path(__file__).resolve().parents[1]
dist=root/'public/banner-plates';dist.mkdir(exist_ok=True)
with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']) as browser:
        page=browser.new_page(); page.set_content('<canvas id="art" width="680" height="170"></canvas>')
        page.add_script_tag(path=str(root/'tools/banner-atelier-art.js'))
        index=page.evaluate('MeshtBannerAtelier.collections')
        unique=set(); atlas=Image.new('RGB',(800,1000),'#181e25')
        for category,c in enumerate(index):
            sheet=Image.new('RGB',(680,1700))
            for idx,entry in enumerate(c['items']):
                data=page.evaluate("(id)=>{const a=document.querySelector('canvas');MeshtBannerAtelier.draw(a,id);return a.toDataURL('image/png').split(',')[1]}",entry['id'])
                img=Image.open(BytesIO(base64.b64decode(data))).convert('RGB')
                unique.add(hashlib.sha256(img.tobytes()).hexdigest());sheet.paste(img,(0,idx*170))
                # Contact sheet for human QA only (outside project).
                atlas.paste(img.resize((160,40),Image.Resampling.LANCZOS),((idx%5)*160,category*100+10+(idx//5)*42))
            sheet.save(dist/f'folio-{category+1:02d}.webp',quality=89,method=6)
        assert len(unique)==100
        out=os.getenv('MESHT_QA_CONTACT')
        if out:atlas.save(out)
        (root/'public/banner-plates-index.js').write_text('/* Generated from tools/banner-atelier-art.js; do not hand-edit. */\nwindow.MeshtBannerCatalog = Object.freeze('+json.dumps(index,ensure_ascii=False,separators=(',',':'))+');\n')
        print('100 distinct original plates, 10 local WebP folios;', sum(x.stat().st_size for x in dist.glob('*.webp')),'bytes')
