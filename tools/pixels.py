"""Shared steps for turning a generated picture into native pixel art."""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets-src'


def load_palette():
    rows = (SRC / 'palette.hex').read_text().split()
    return np.array([[int(h[i:i + 2], 16) for i in (0, 2, 4)] for h in rows], float)


PALETTE = load_palette()


def oklab(c):
    c = np.asarray(c, float) / 255
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    a = np.array([[.4122214708, .5363325363, .0514459929],
                  [.2119034982, .6806995451, .1073969566],
                  [.0883024619, .2817188376, .6299787005]])
    b = np.array([[.2104542553, .7936177850, -.0040720468],
                  [1.9779984951, -2.4285922050, .4505937099],
                  [.0259040371, .7827717662, -.8086757660]])
    return np.cbrt(lin @ a.T) @ b.T


def is_magenta(rgb):
    """The key colour, and the pinkish mixes it leaves along an edge."""
    r, g, b = (rgb[..., i].astype(float) for i in range(3))
    return (np.minimum(r, b) - g > 62) & (np.abs(r - b) < 110)


def edge_strength(rgb):
    d = np.abs(np.diff(rgb.astype(float), axis=1)).sum(2)
    # A soft edge is spread over two or three image pixels: keep its peak only.
    p = np.pad(d, ((0, 0), (1, 1)))
    peak = (d >= p[:, :-2]) & (d > p[:, 2:])
    return np.where(peak & (d > 24), np.minimum(d, 200), 0)


def pitch_of(rgb):
    """The width of one art pixel along x, from the distances between edges.
    The blocks a model draws are not quite even, so this is an average."""
    e = edge_strength(rgb)
    gaps = []
    for row in e[::2]:
        x = np.where(row > 0)[0]
        gaps.append(np.diff(x))
    gaps = np.concatenate(gaps)
    n = np.bincount(gaps[gaps < 60], minlength=60).astype(float)
    best = (0, 8)
    for p in np.arange(3.6, 16, 0.05):
        k = np.arange(1, 4)[:, None] * p
        g = np.arange(60)[None]
        score = (np.exp(-(((g - k) / (0.09 * p)) ** 2)) * n[None] / np.arange(1, 4)[:, None] ** 0.5).sum() / p ** 0.35
        best = max(best, (score, p))
    return best[1]


def lines(rgb, pitch):
    """Grid lines along x that fall on as many edges as possible, with cells
    between 0.7 and 1.3 of the pitch."""
    e = edge_strength(rgb).sum(0)
    e = np.concatenate([[0], e, [0]])  # e[i]: strength of a line before column i
    e = np.maximum(np.maximum(e, 0.6 * np.roll(e, 1)), 0.6 * np.roll(e, -1))
    e = e / (np.percentile(e, 95) + 1e-9)
    e = np.minimum(e, 1.5)
    n = len(e)
    lo, hi = max(2, int(np.floor(pitch * 0.7))), int(np.ceil(pitch * 1.3))
    best = np.full(n, -1e9)
    back = np.zeros(n, int)
    best[:hi] = e[:hi]
    back[:hi] = -1
    for i in range(lo, n):
        for g in range(lo, min(hi, i) + 1):
            v = best[i - g] + e[i] - 0.9 * ((g - pitch) / pitch) ** 2 * 4 - 0.25
            if v > best[i]:
                best[i] = v
                back[i] = i - g
    i = n - hi + int(np.argmax(best[n - hi:]))
    out = []
    while i >= 0:
        out.append(i)
        i = back[i]
    return out[::-1]


def to_grid(img, pitch=None):
    """One colour per art pixel: the median of the middle of its cell.
    Returns (rgb, alpha, (pitch x, pitch y))."""
    rgb = np.asarray(img.convert('RGB'))
    turned = rgb.transpose(1, 0, 2)
    px = pitch or pitch_of(rgb)
    py = pitch or pitch_of(turned)
    # One art pixel is square, so both directions share a pitch.
    px = py = (px * py) ** 0.5 if max(px, py) / min(px, py) < 1.25 else min(px, py)
    gx, gy = lines(rgb, px), lines(turned, py)
    key = is_magenta(rgb)
    out = np.zeros((len(gy) - 1, len(gx) - 1, 3))
    alpha = np.zeros(out.shape[:2], bool)
    for j in range(len(gy) - 1):
        m = (gy[j + 1] - gy[j]) * 0.22
        ya, yb = int(round(gy[j] + m)), int(round(gy[j + 1] - m))
        for i in range(len(gx) - 1):
            m = (gx[i + 1] - gx[i]) * 0.22
            xa, xb = int(round(gx[i] + m)), int(round(gx[i + 1] - m))
            k = key[ya:yb, xa:xb]
            if k.size and k.mean() < 0.5:
                alpha[j, i] = True
                out[j, i] = np.median(rgb[ya:yb, xa:xb][~k], axis=0)
    return out, alpha, (px, py)


def scale(rgb, alpha, w, h):
    """Averages down to w x h, with the colour weighted by coverage."""
    a = alpha.astype(np.float32)
    layers = [Image.fromarray((rgb[..., i] * a).astype(np.float32), 'F') for i in range(3)]
    layers = [np.asarray(l.resize((w, h), Image.BOX)) for l in layers]
    cover = np.asarray(Image.fromarray(a, 'F').resize((w, h), Image.BOX))
    out = np.stack(layers, 2) / np.maximum(cover, 1e-6)[..., None]
    return out, cover >= 0.5


def to_palette(rgb, alpha, allow=None):
    """Palette numbers, 1 and up. 0 is transparent."""
    use = np.arange(len(PALETTE)) if allow is None else np.asarray(allow)
    lab = oklab(rgb.reshape(-1, 3))
    pal = oklab(PALETTE[use])
    out = np.zeros(len(lab), np.uint8)
    for i in range(0, len(lab), 20000):
        d = ((lab[i:i + 20000, None] - pal[None]) ** 2).sum(2)
        out[i:i + 20000] = use[d.argmin(1)] + 1
    out = out.reshape(alpha.shape)
    out[~alpha] = 0
    return out


def clean(idx):
    """Removes single stray pixels and fills single holes."""
    a = idx > 0
    p = np.pad(a, 1)
    n = sum(np.roll(np.roll(p, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx)[1:-1, 1:-1]
    out = idx.copy()
    out[a & (n == 0)] = 0
    return out


def trim(idx):
    ys, xs = np.where(idx > 0)
    return idx[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def show(idx, zoom=4, bg=(120, 128, 134)):
    table = np.vstack([[bg], PALETTE]).astype(np.uint8)
    img = Image.fromarray(table[np.minimum(idx, len(PALETTE))])
    return img.resize((img.width * zoom, img.height * zoom), Image.NEAREST)


def islands(alpha, gap=2):
    """Splits a sheet into its separate things. gap: pixels that still join."""
    h, w = alpha.shape
    grown = alpha.copy()
    for _ in range(gap):
        p = np.pad(grown, 1)
        grown = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    seen = np.zeros_like(alpha, int)
    out = []
    for y0, x0 in zip(*np.where(grown)):
        if seen[y0, x0]:
            continue
        label = len(out) + 1
        stack = [(y0, x0)]
        seen[y0, x0] = label
        while stack:
            y, x = stack.pop()
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < h and 0 <= xx < w and grown[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = label
                    stack.append((yy, xx))
        out.append((seen == label) & alpha)
    boxes = []
    for m in out:
        ys, xs = np.where(m)
        if len(ys) < 12:
            continue
        boxes.append((m, xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    # Reading order: rows first.
    boxes.sort(key=lambda b: (round((b[2] + b[4]) / 2 / (h / 4)), b[1]))
    return boxes
