#!/usr/bin/env python3
"""Makes the game's pixel letters into a small font: src/art/letters.woff

The letters are drawn below, one character per pixel. Capitals are 7 high, small
letters 5. The font size that gives one letter pixel per N CSS pixels is 12 x N.
Needs fontTools.
"""
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

OUT = Path(__file__).resolve().parent.parent / 'src' / 'art' / 'letters.woff'
PX = 100
EM = 12

# Rows from the top of a capital down. Rows 8 and 9 hang under the line.
G = {
    'A': '.###. #...# #...# ##### #...# #...# #...#',
    'B': '####. #...# #...# ####. #...# #...# ####.',
    'C': '.###. #...# #.... #.... #.... #...# .###.',
    'D': '####. #...# #...# #...# #...# #...# ####.',
    'E': '##### #.... #.... ####. #.... #.... #####',
    'F': '##### #.... #.... ####. #.... #.... #....',
    'G': '.###. #...# #.... #.### #...# #...# .###.',
    'H': '#...# #...# #...# ##### #...# #...# #...#',
    'I': '### .#. .#. .#. .#. .#. ###',
    'J': '..### ...#. ...#. ...#. ...#. #..#. .##..',
    'K': '#...# #..#. #.#.. ##... #.#.. #..#. #...#',
    'L': '#.... #.... #.... #.... #.... #.... #####',
    'M': '#...# ##.## #.#.# #.#.# #...# #...# #...#',
    'N': '#...# ##..# #.#.# #..## #...# #...# #...#',
    'O': '.###. #...# #...# #...# #...# #...# .###.',
    'P': '####. #...# #...# ####. #.... #.... #....',
    'Q': '.###. #...# #...# #...# #.#.# #..#. .##.#',
    'R': '####. #...# #...# ####. #.#.. #..#. #...#',
    'S': '.#### #.... #.... .###. ....# ....# ####.',
    'T': '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
    'U': '#...# #...# #...# #...# #...# #...# .###.',
    'V': '#...# #...# #...# #...# #...# .#.#. ..#..',
    'W': '#...# #...# #...# #.#.# #.#.# #.#.# .#.#.',
    'X': '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
    'Y': '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..',
    'Z': '##### ....# ...#. ..#.. .#... #.... #####',
    'a': '..... ..... .###. ....# .#### #...# .####',
    'b': '#.... #.... ####. #...# #...# #...# ####.',
    'c': '.... .... .### #... #... #... .###',
    'd': '....# ....# .#### #...# #...# #...# .####',
    'e': '..... ..... .###. #...# ##### #.... .###.',
    'f': '..## .#.. #### .#.. .#.. .#.. .#..',
    'g': '..... ..... .#### #...# #...# #...# .#### ....# .###.',
    'h': '#.... #.... ####. #...# #...# #...# #...#',
    'i': '# . # # # # #',
    'j': '..# ... ..# ..# ..# ..# ..# ..# ##.',
    'k': '#... #... #..# #.#. ##.. #.#. #..#',
    'l': '#. #. #. #. #. #. .#',
    'm': '..... ..... ####. #.#.# #.#.# #.#.# #.#.#',
    'n': '..... ..... ####. #...# #...# #...# #...#',
    'o': '..... ..... .###. #...# #...# #...# .###.',
    'p': '..... ..... ####. #...# #...# #...# ####. #.... #....',
    'q': '..... ..... .#### #...# #...# #...# .#### ....# ....#',
    'r': '.... .... #.## ##.. #... #... #...',
    's': '..... ..... .#### #.... .###. ....# ####.',
    't': '.#.. .#.. #### .#.. .#.. .#.. ..##',
    'u': '..... ..... #...# #...# #...# #...# .####',
    'v': '..... ..... #...# #...# #...# .#.#. ..#..',
    'w': '..... ..... #...# #.#.# #.#.# #.#.# .#.#.',
    'x': '..... ..... #...# .#.#. ..#.. .#.#. #...#',
    'y': '..... ..... #...# #...# #...# #...# .#### ....# .###.',
    'z': '..... ..... ##### ...#. ..#.. .#... #####',
    '0': '.###. #...# #..## #.#.# ##..# #...# .###.',
    '1': '.#. ##. .#. .#. .#. .#. ###',
    '2': '.###. #...# ....# ...#. ..#.. .#... #####',
    '3': '####. ....# ....# .###. ....# ....# ####.',
    '4': '#..#. #..#. #..#. ##### ...#. ...#. ...#.',
    '5': '##### #.... ####. ....# ....# #...# .###.',
    '6': '.###. #.... #.... ####. #...# #...# .###.',
    '7': '##### ....# ...#. ..#.. ..#.. ..#.. ..#..',
    '8': '.###. #...# #...# .###. #...# #...# .###.',
    '9': '.###. #...# #...# .#### ....# ....# .###.',
    '.': '. . . . . . #',
    ',': '.. .. .. .. .. .. .# #.',
    ':': '. . # . . . #',
    ';': '.. .. .# .. .. .. .# #.',
    "'": '# # . . . . .',
    '\u2019': '.# #. .. .. .. .. ..',
    '"': '#.# #.# ... ... ... ... ...',
    '!': '# # # # # . #',
    '?': '.###. #...# ....# ...#. ..#.. ..... ..#..',
    '-': '... ... ... ### ... ... ...',
    '\u2013': '..... ..... ..... ##### ..... ..... .....',
    '(': '.# #. #. #. #. #. .#',
    ')': '#. .# .# .# .# .# #.',
    '/': '....# ....# ...#. ..#.. .#... #.... #....',
    '+': '..... ..#.. ..#.. ##### ..#.. ..#.. .....',
    '%': '##..# ##..# ...#. ..#.. .#... #..## #..##',
}
RING = [(0, -1), (1, -2), (1, 0), (2, -1)]  # x from the left of the mark, y up from its foot
DOTS = [(0, 0), (2, 0)]
ACUTE = [(2, -1), (1, 0)]
MARKS = {'å': ('a', RING, 0), 'ä': ('a', DOTS, 0), 'ö': ('o', DOTS, 0), 'é': ('e', ACUTE, 0),
         'Å': ('A', RING, -1), 'Ä': ('A', DOTS, -2), 'Ö': ('O', DOTS, -2), 'É': ('E', ACUTE, -2)}


def pixels(ch):
    if ch in MARKS:
        base, mark, row = MARKS[ch]
        p, w = pixels(base)
        return p | {(x + 1, y + row) for x, y in mark}, w
    rows = G[ch].split()
    return {(x, y) for y, r in enumerate(rows) for x, c in enumerate(r) if c == '#'}, max(map(len, rows))


def outline(p):
    """Walks round the filled pixels and gives closed corners, filled side on the right."""
    nxt = {}
    for x, y in p:
        if (x, y - 1) not in p:
            nxt.setdefault((x, y), []).append((x + 1, y))
        if (x + 1, y) not in p:
            nxt.setdefault((x + 1, y), []).append((x + 1, y + 1))
        if (x, y + 1) not in p:
            nxt.setdefault((x + 1, y + 1), []).append((x, y + 1))
        if (x - 1, y) not in p:
            nxt.setdefault((x, y + 1), []).append((x, y))
    loops = []
    while nxt:
        start = next(iter(nxt))
        at, came, loop = start, None, []
        while True:
            ways = nxt[at]
            i = 0
            if len(ways) > 1 and came:
                # Two pixels touch at a corner: turn right, stay on the same pixel.
                right = (-came[1], came[0])
                i = next((k for k, w in enumerate(ways) if (w[0] - at[0], w[1] - at[1]) == right), 0)
            to = ways.pop(i)
            if not ways:
                del nxt[at]
            step = (to[0] - at[0], to[1] - at[1])
            if step != came:
                loop.append(at)
            came, at = step, to
            if at == start and (at not in nxt or len(loop) > 2):
                break
        loops.append(loop)
    return loops


def main():
    order = ['.notdef', 'space']
    glyphs, metrics, cmap = {}, {}, {32: 'space', 160: 'space'}
    for name in order:
        glyphs[name] = TTGlyphPen(None).glyph()
    metrics['.notdef'] = (4 * PX, 0)
    metrics['space'] = (4 * PX, 0)
    for ch in list(G) + list(MARKS):
        name = f'u{ord(ch):04X}'
        p, w = pixels(ch)
        pen = TTGlyphPen(None)
        for loop in outline(p):
            pts = [(x * PX, (7 - y) * PX) for x, y in loop]
            pen.moveTo(pts[0])
            for q in pts[1:]:
                pen.lineTo(q)
            pen.closePath()
        order.append(name)
        glyphs[name] = pen.glyph()
        metrics[name] = ((w + 1) * PX, min(x for x, _ in p) * PX)
        cmap[ord(ch)] = name
    fb = FontBuilder(EM * PX, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=10 * PX, descent=-2 * PX)
    fb.setupNameTable({'familyName': 'Sandflykt Letters', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=10 * PX, sTypoDescender=-2 * PX, sTypoLineGap=0, usWinAscent=10 * PX, usWinDescent=2 * PX, sxHeight=5 * PX, sCapHeight=7 * PX)
    fb.setupPost()
    # The same file every time, so that a rebuild shows no change.
    fb.font['head'].created = fb.font['head'].modified = 3849206400
    fb.font.recalcTimestamp = False
    fb.font.flavor = 'woff'
    fb.save(OUT)
    print(f'{len(order)} letters, {OUT.stat().st_size} bytes')


if __name__ == '__main__':
    main()
