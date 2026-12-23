// Reads the packed art: 8-bit PNG with a colour table, no filters, not interlaced
// (tools/pack.py writes them so). Done here instead of through a canvas, because
// the renderer needs the palette numbers, and because some browsers alter the
// pixels a page reads back from a canvas.

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_BITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// Canonical Huffman table: how many codes of each length, and the symbols in order.
function huffman(lengths) {
  const count = new Uint16Array(16);
  for (const l of lengths) count[l]++;
  count[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  const symbol = new Uint16Array(lengths.length);
  lengths.forEach((l, s) => l && (symbol[offs[l]++] = s));
  return { count, symbol };
}

function inflate(src, size) {
  const out = new Uint8Array(size);
  let at = 2; // after the zlib header
  let bitBuf = 0;
  let bitCount = 0;
  let to = 0;
  const bits = (n) => {
    while (bitCount < n) {
      bitBuf |= src[at++] << bitCount;
      bitCount += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCount -= n;
    return v;
  };
  const decode = ({ count, symbol }) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const c = count[len];
      if (code - first < c) return symbol[index + code - first];
      index += c;
      first = (first + c) << 1;
      code <<= 1;
    }
    throw new Error('the packed art is damaged');
  };
  const fixed = () => {
    const l = [];
    for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
    return [huffman(l), huffman(new Array(30).fill(5))];
  };
  const dynamic = () => {
    const nl = bits(5) + 257;
    const nd = bits(5) + 1;
    const nc = bits(4) + 4;
    const cl = new Array(19).fill(0);
    for (let i = 0; i < nc; i++) cl[ORDER[i]] = bits(3);
    const h = huffman(cl);
    const l = [];
    while (l.length < nl + nd) {
      const s = decode(h);
      if (s < 16) l.push(s);
      else {
        const v = s === 16 ? l[l.length - 1] : 0;
        let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
        while (n--) l.push(v);
      }
    }
    return [huffman(l.slice(0, nl)), huffman(l.slice(nl))];
  };

  for (let last = 0; !last; ) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = bitCount = 0;
      const n = src[at] | (src[at + 1] << 8);
      at += 4;
      out.set(src.subarray(at, at + n), to);
      at += n;
      to += n;
      continue;
    }
    const [lit, dist] = type === 1 ? fixed() : dynamic();
    for (;;) {
      const s = decode(lit);
      if (s < 256) out[to++] = s;
      else if (s === 256) break;
      else {
        const n = LEN_BASE[s - 257] + bits(LEN_BITS[s - 257]);
        const d = decode(dist);
        const back = DIST_BASE[d] + bits(DIST_BITS[d]);
        for (let i = 0; i < n; i++, to++) out[to] = out[to - back];
      }
    }
  }
  return out;
}

// Returns { w, h, data, palette }: one palette number per pixel, and the RGB table.
export function readPng(uri) {
  const raw = atob(uri.slice(uri.indexOf(',') + 1));
  const b = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
  const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  let w = 0;
  let h = 0;
  let palette = null;
  const idat = [];
  for (let i = 8; i < b.length; ) {
    const n = u32(i);
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    const body = b.subarray(i + 8, i + 8 + n);
    if (type === 'IHDR') {
      w = u32(i + 8);
      h = u32(i + 12);
      if (body[8] !== 8 || body[9] !== 3 || body[12] !== 0) throw new Error('the packed art has the wrong format');
    } else if (type === 'PLTE') palette = body;
    else if (type === 'IDAT') idat.push(body);
    i += 12 + n;
  }
  const z = new Uint8Array(idat.reduce((n, d) => n + d.length, 0));
  let o = 0;
  for (const d of idat) {
    z.set(d, o);
    o += d.length;
  }
  const rows = inflate(z, (w + 1) * h);
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    if (rows[y * (w + 1)] !== 0) throw new Error('the packed art uses a row filter');
    data.set(rows.subarray(y * (w + 1) + 1, (y + 1) * (w + 1)), y * w);
  }
  return { w, h, data, palette };
}
