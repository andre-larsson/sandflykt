#!/usr/bin/env python3
"""Fits the generated pictures to the game's pixels and palette and packs them.

  assets-src/raw/*.png  ->  src/art/atlas-1.png, src/art/atlas.json
                            assets-src/fitted/*.png (enlarged, to look at)

Run it from anywhere: python3 tools/build_art.py
The raw pictures are not in git. When one is missing nothing is written, so that
good art is not lost; with --boxes it gets a plain hatched box of the right size
instead, so the game still runs. Needs Pillow and numpy.
"""
import json
import struct
import sys
import zlib

import numpy as np
from PIL import Image

from pixels import PALETTE, ROOT, SRC, clean, islands, oklab, show, to_grid, to_palette, trim

RAW = SRC / 'raw'
FITTED = SRC / 'fitted'
OUT = ROOT / 'src' / 'art'
HEX = (SRC / 'palette.hex').read_text().split()


def ink(h):
    return HEX.index(h) + 1


def allow(*spans):
    """Palette rows by their first and last colour."""
    out = []
    for a, b in spans:
        out += range(HEX.index(a), HEX.index(b) + 1)
    return out


# Only these colours may be used, so that the magenta that shines through at an
# edge cannot turn into heather or a red jacket.
BARK = allow(('14110f', '5e342c'), ('423129', 'f4b066'))
PINE = allow(('14110f', '7b3b31'), ('423129', 'e58c40'), ('4b4227', '686334'), ('18231d', '737941'))
STRAW = allow(('2a2723', '2a2723'), ('423129', '7f5537'), ('977b5d', '977b5d'), ('b59874', 'f7e3b4'), ('4b4227', '979146'), ('24372b', '24372b'))
PLANTS = allow(('14110f', '7b3b31'), ('423129', 'd0793d'), ('4b4227', '856a3e'), ('18231d', 'eee7c6'), ('5c2036', 'e88a8c'))
WOODEN = allow(('14110f', '5e342c'), ('423129', 'f4b066'), ('977b5d', 'c9aa7e'), ('4b4227', 'b28845'), ('18231d', 'eee7c6'), ('f0c35d', 'f0c35d'))
STONE = allow(('14110f', '3a2620'), ('423129', '7f5537'), ('4b4227', '686334'), ('485949', '737941'), ('536b6b', 'eee7c6'))
IRON = allow(('14110f', '7b3b31'), ('423129', 'b66938'), ('536b6b', 'c2c1a8'))
SANDY = allow(('70605e', 'c3b4ae'), ('977b5d', 'ebcc91'))
SOIL = allow(('1b1817', '80706e'), ('423129', '7f5537'), ('977b5d', '977b5d'))
CLOUD = allow(('a99aa0', 'c3b4ae'), ('839990', '839990'), ('e6f4ee', 'e6f4ee'))
FAR = allow(('1b1817', '70605e'), ('423129', '7f5537'), ('18231d', '737941'), ('536b6b', '73837a'))

sprites = {}  # name -> palette numbers
sets = {}  # name -> list of sprite names
tiles = {}
missing = []


def grid(name, use, size, pitch=None):
    path = RAW / f'{name}.png'
    if not path.exists():
        missing.append(name)
        w, h = size
        y, x = np.mgrid[:h, :w]
        box = np.full((h, w), ink('70605e'), np.uint8)
        box[(x + y) % 8 < 2] = ink('928184')
        return box
    rgb, alpha, _ = to_grid(Image.open(path), pitch)
    return clean(to_palette(rgb, alpha, use))


def sprite(name, art, ax=None, sway=0):
    art = trim(art)
    sprites[name] = (art, art.shape[1] // 2 if ax is None else ax, sway)


def sheet(name, use, size, groups, sway=0, pitch=None, most=None):
    """Cuts a sheet into pieces. groups: set name for each piece in reading order."""
    art = grid(name, use, size, pitch)
    if name in missing:
        parts = [art[: size[1] // 3, : size[0] // 5]] * len(groups)
    else:
        parts = [trim(np.where(m, art, 0)) for m, *_ in islands(art > 0)]
    if len(parts) != len(groups):
        print(f'  {name}: expected {len(groups)} pieces, found {len(parts)}')
    for i, (part, group) in enumerate(zip(parts, groups)):
        if not group:
            continue
        key = f'{name}-{i + 1}'
        sprite(key, part, sway=sway)
        sets.setdefault(group, []).append(key)


def drop_rows(a, *spans):
    keep = np.ones(a.shape[0], bool)
    for y0, y1 in spans:
        keep[y0:y1] = False
    return a[keep]


def drop_cols(a, *spans):
    keep = np.ones(a.shape[1], bool)
    for x0, x1 in spans:
        keep[x0:x1] = False
    return a[:, keep]


def dots(rows, colours):
    return np.array([[0 if c == '.' else ink(colours[c]) for c in r] for r in rows], np.uint8)


def flat_base(a, need=0.3):
    """Cuts ragged rows off the foot, so that the thing stands level."""
    full = (a > 0).sum(1)
    y = a.shape[0]
    while y > 1 and full[y - 1] < need * full.max():
        y -= 1
    return a[:y]


def seamless(a, size, seed=1):
    """A tile that repeats: the edges are knitted together over a band, pixel by
    pixel and not by blending, along whichever side fits better."""
    w, h = size
    band = min(24, a.shape[1] - w, a.shape[0] - h)
    if band < 4:
        w, h = min(w, a.shape[1] - 14), min(h, a.shape[0] - 14)
        band = 14
    rgb = np.vstack([[[0, 0, 0]], PALETTE])

    def knit(m):
        # m: rows x (w + band). The band after w is laid over the start.
        n = m.shape[1] - band
        out = m[:, :n].copy()
        x = oklab(rgb[m[:, :band]].reshape(-1, 3)).reshape(m.shape[0], band, 3)
        y = oklab(rgb[m[:, n:]].reshape(-1, 3)).reshape(m.shape[0], band, 3)
        cost = ((x - y) ** 2).sum(2) + 1e-5
        total = cost.copy()
        for r in range(1, len(total)):
            p = np.pad(total[r - 1], 2, constant_values=1e9)
            total[r] += np.min([p[i:i + band] for i in range(5)], 0)
        c = int(total[-1].argmin())
        for r in range(len(total) - 1, -1, -1):
            out[r, :c] = m[r, n:n + c]
            if r:
                lo = max(0, c - 2)
                c = lo + int(total[r - 1][lo:c + 3].argmin())
        return out

    m = a[: h + band, : w + band]
    return knit(knit(m).T).T


# ---- trees ----

for n in 'abc':
    sprite(f'pine-{n}', grid(f'pine-{n}', PINE, (100, 190)))
    sets.setdefault('pine', []).append(f'pine-{n}')

big = grid('bigpine-b', PINE, (126, 190))
if 'bigpine-b' not in missing:
    # Longer at the top, with the same boughs turned over.
    big = trim(big)
    cut = 78
    up = big[:cut].copy()
    trunk = np.where((big[cut - 2] > 0))[0]
    mid = (trunk.min() + trunk.max()) / 2
    pad = int(round(2 * mid - (big.shape[1] - 1)))
    wide = np.pad(big, ((0, 0), (max(0, -pad), max(0, pad))))
    big = np.vstack([wide[:cut, ::-1], wide])
sprite('bigpine-b', big)
big = grid('bigpine-a', PINE, (126, 190))
if 'bigpine-a' not in missing:
    big = trim(big)
    big = np.vstack([big[78:152], big])
sprite('bigpine-a', big)
sets['bigpine'] = ['bigpine-b', 'bigpine-a']
for name in ['pine-a', 'pine-b', 'pine-c', 'bigpine-a', 'bigpine-b']:
    a, _, _ = sprites[name]
    foot = np.where((a[-12:] > 0).any(0))[0]
    sprites[name] = (a, int((foot.min() + foot.max()) // 2), 0)

trunk = trim(grid('closetrunk', BARK, (40, 190)))
sprite('closetrunk', trunk[:, (trunk > 0).mean(0) > 0.6])
sheet('midpines', FAR, (184, 115), ['midpine'] * 5)
row = trim(grid('farpines', FAR, (190, 46)))
sprite('farpines', row)

# ---- plants and loose things ----

sheet('marram', STRAW, (182, 70), ['tuft'] * 8, sway=1)
sheet('bigmarram', STRAW, (180, 110), ['bigmarram'] * 4, sway=2)
sheet('heath', PLANTS, (150, 90), ['heath'] * 9)
sheet('bits', PLANTS + allow(('d0793d', 'f4b066')), (183, 102), ['litter', 'litter', 'shrub', 'litter', 'roots', 'roots', 'litter', 'litter'])
sheet('beach', WOODEN, (180, 100), ['beach'] * 8, pitch=8)
sets['wrack'] = ['beach-2', 'beach-3', 'beach-6', 'beach-7', 'beach-8', 'beach-6']

# ---- buildings ----

hut = trim(grid('alabod-3', WOODEN, (219, 101)))
if 'alabod-3' not in missing:
    # The door was drawn 54 high and the hut 219 wide. Plank and thatch rows can
    # be taken out without a trace.
    hut = drop_rows(hut, (81, 85), (91, 95))
    hut = drop_cols(hut, (66, 72), (146, 159))
sprite('alabod', hut)
# The first drawings of these came out twice too big, so they were asked for
# again as small things on a shared sheet. The pitch is set by hand: it is what
# gives the size in the game, close to the blocks the picture is drawn in.


def pick(name, use, size, pitch, which):
    art = grid(name, use, size, pitch)
    if name in missing:
        return art
    return trim(np.where(islands(art > 0, 3)[which][0], art, 0))


sprite('rack', pick('rack-small', WOODEN, (123, 48), 8, 0))
sprite('boat', pick('boat-small', WOODEN, (92, 24), 8, 0))
sprite('stair', pick('stair-small', WOODEN, (58, 40), 8, 0))
# Only the posts are left of the fence: its wires are thinner than a pixel here.
posts = grid('stair-small', WOODEN, (100, 16), 8)
sprite('fence', posts if 'stair-small' in missing else posts[posts.shape[0] * 2 // 3:])
sprite('cottage', grid('cottage', IRON + allow(('9c413e', '9c413e'), ('c7d5ce', 'eee7c6')), (136, 92)))
gate = grid('gate-small', STONE, (82, 43), 9)
sprite('gate', gate if 'gate-small' in missing else trim(gate[: gate.shape[0] // 2]))
sheet('wall-small', STONE, (190, 78), ['wall'] * 3, pitch=8)
sheet('graves-small', STONE + allow(('5e342c', '7b3b31'), ('a05934', 'a05934')), (170, 110), ['grave'] * 15, pitch=8)
sprite('bunker', pick('bunker-small', IRON, (100, 62), 7, 1))
sheet('furniture', IRON, (180, 100), ['furniture'] * 6, pitch=8)
sheet('clouds', CLOUD, (180, 100), ['cloud'] * 4)

# ---- ground ----

tiles['sand'] = seamless(grid('sand', SANDY, (120, 120), 9.6), (96, 96))
tiles['floor'] = seamless(grid('floor', PLANTS + allow(('80706e', '928184')), (150, 150)), (128, 128))
tiles['earth'] = seamless(grid('earth', SOIL, (150, 150)), (128, 128))
tiles['concrete'] = seamless(grid('concrete', IRON, (150, 150)), (128, 96))

rng = np.random.default_rng(4)


def grass():
    """Kyrkogård grass: short blades over dark soil. Made here, not generated."""
    a = np.full((64, 96), ink('24372b'), np.uint8)
    tones = [ink(c) for c in ('36483f', '2f5236', '4b4227', '5e5128', '55733a', '686334')]
    for _ in range(1500):
        x, y = int(rng.integers(96)), int(rng.integers(64))
        c = tones[int(rng.integers(6))]
        for k in range(int(rng.integers(2, 5))):
            a[(y + k) % 64, (x + (k == 0)) % 96] = c
    return a


tiles['grass'] = grass()

# ---- small things set by hand ----

AMBER = {'a': '7f5537', 'b': 'b66938', 'c': 'e58c40', 'd': 'f8db8f', 'e': '5e342c'}
sprite('amber-1', dots(['..bc..', '.bcdcb', 'bcdccb', 'abccbe', '.eabe.'], AMBER))
sprite('amber-2', dots(['...bb.', '.bcdcb', 'bcccca', 'eabba.'], AMBER))
sprite('amber-3', dots(['.bcb.', 'bcdcb', 'acbae', '.ee..'], AMBER))
sets['amber'] = ['amber-1', 'amber-2', 'amber-3']
sprite('stone', dots(['..aabbbc', 'aabbccdd', '..eaabbc'], {'a': 'b59874', 'b': 'dfb97f', 'c': 'f8db8f', 'd': 'fff3d6', 'e': '977b5d'}))
sprite('radio', dots(
    ['......k..', '.....k...', '....k....', 'aaaaaaaaa', 'abcccbdda', 'abcccbbea', 'abcccbdda', 'aaaaaaaaa'],
    {'a': '5e342c', 'b': '7f5537', 'c': '977b5d', 'd': 'f0c35d', 'e': 'd99a74', 'k': '928184'}))


# ---- packing ----

def pack(items, width=512):
    order = sorted(items, key=lambda k: (-items[k].shape[0], k))
    sheets = []
    place = {}
    x = y = high = 0
    page = 0
    size = [0]
    for k in order:
        h, w = items[k].shape
        if x + w > width:
            x, y, high = 0, y + high + 1, 0
        place[k] = (page, x, y, w, h)
        high = max(high, h)
        x += w + 1
        size[page] = y + high
    for p, h in enumerate(size):
        img = np.zeros((h, width), np.uint8)
        for k, (q, px, py, w, hh) in place.items():
            if q == p:
                img[py:py + hh, px:px + w] = items[k]
        sheets.append(img)
    return sheets, place


def write_png(path, img):
    h, w = img.shape
    raw = b''.join(b'\0' + img[y].tobytes() for y in range(h))
    table = bytes([255, 0, 255]) + bytes(int(v) for c in PALETTE for v in c)

    def chunk(kind, body):
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body))

    path.write_bytes(
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 3, 0, 0, 0))
        + chunk(b'PLTE', table)
        + chunk(b'tRNS', b'\0')
        + chunk(b'IDAT', zlib.compress(raw, 9))
        + chunk(b'IEND', b''))


def main():
    if missing and '--boxes' not in sys.argv:
        print('missing in assets-src/raw:', ', '.join(dict.fromkeys(missing)))
        print('nothing written. Generate them, or use --boxes for plain boxes in their place.')
        return 1
    OUT.mkdir(parents=True, exist_ok=True)
    FITTED.mkdir(parents=True, exist_ok=True)
    items = {k: v[0] for k, v in sprites.items()}
    items.update({f'tile:{k}': v for k, v in tiles.items()})
    pages, place = pack(items)
    for i, page in enumerate(pages):
        write_png(OUT / f'atlas-{i + 1}.png', page)
    data = {
        'palette': HEX,
        'sprites': {k: [*place[k], sprites[k][1], sprites[k][2]] for k in sorted(sprites)},
        'tiles': {k: list(place[f'tile:{k}']) for k in sorted(tiles)},
        'sets': sets,
    }
    (OUT / 'atlas.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')
    for k, a in items.items():
        name = k.replace('tile:', 'tile-')
        if k.startswith('tile:'):
            a = np.tile(a, (3, 3))
        show(a, 4 if max(a.shape) < 200 else 3).save(FITTED / f'{name}.png')
    print(f'{len(sprites)} sprites and {len(tiles)} tiles on {len(pages)} page(s),',
          ', '.join(f'{p.shape[1]}x{p.shape[0]}' for p in pages))
    if missing:
        print('missing, a plain box is used:', ', '.join(dict.fromkeys(missing)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
