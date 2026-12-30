"""Contact sheet: python tools/sheet.py out.jpg a.png b.png ... [--cols=3] [--w=900]"""
import sys
from PIL import Image, ImageDraw
args = [a for a in sys.argv[1:] if not a.startswith('--')]; opt = dict(a[2:].split('=') for a in sys.argv[1:] if a.startswith('--'))
w, cols = int(opt.get('w', 900)), int(opt.get('cols', 3)); ims = []
for p in args[1:]:
    im = Image.open(p).convert('RGB'); im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS); ImageDraw.Draw(im).text((8, 8), p.replace('\\', '/').split('/')[-1], fill=(255, 255, 0)); ims.append(im)
cols = min(cols, len(ims)); rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]; hs = [max(i.height for i in r) for r in rows]
out = Image.new('RGB', (cols * w, sum(hs))); y = 0
for r, h in zip(rows, hs):
    for x, im in enumerate(r): out.paste(im, (x * w, y))
    y += h
out.save(args[0], quality=88)
