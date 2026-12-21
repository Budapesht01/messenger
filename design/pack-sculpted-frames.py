"""Pack the fixed Blender render set into repository-local immutable art.
Usage: python design/pack-sculpted-frames.py /tmp/mesht-frames
"""
from pathlib import Path
from PIL import Image
import base64,json,io,sys
source=Path(sys.argv[1])
target=Path(__file__).resolve().parents[1]/'lib'/'sculpted-frames-v2.json'
frames=[]
for i in range(8):
    im=Image.open(source/f'{i}.png').convert('RGBA')
    assert im.getpixel((im.width//2,im.height//2))[3]==0
    im=im.resize((216,216),Image.Resampling.LANCZOS)
    output=io.BytesIO()
    im.save(output,'WEBP',method=6,quality=84,alpha_quality=100)
    frames.append(base64.b64encode(output.getvalue()).decode('ascii'))
target.write_text('[\n  '+',\n  '.join(json.dumps(f) for f in frames)+'\n]\n')
print(f'{len(frames)} frames, {target.stat().st_size} bytes')
