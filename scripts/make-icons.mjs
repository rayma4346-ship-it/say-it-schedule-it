// Generates the placeholder app icon (no dependencies): build/icon.png, build/icon.ico,
// resources/icons/icon.png, icon.ico, tray.png.
// Design: indigo rounded square, white calendar page, three priority bars (red / blue / grey).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

function crc32(buf) {
  let c;
  const table = crc32.table ??= Array.from({ length: 256 }, (_, n) => {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function png(size, rgba) {
  return pngWH(size, size, rgba);
}

function pngWH(width, height, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distance to a rounded rectangle (coords in 0..1 space).
function rrect(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2 - r, hy = (y1 - y0) / 2 - r;
  const dx = Math.abs(x - cx) - hx, dy = Math.abs(y - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function shade(x, y, tray, mode = 'tile') {
  // returns [r,g,b,a] for a point, layers painted back to front
  let col = [0, 0, 0, 0];
  const over = (c, inside) => {
    if (inside) col = c;
  };
  if (mode === 'round') over([79, 70, 229, 255], Math.hypot(x - 0.5, y - 0.5) <= 0.48);
  else if (mode === 'tile') over([79, 70, 229, 255], rrect(x, y, 0.04, 0.04, 0.96, 0.96, tray ? 0.22 : 0.2) <= 0); // indigo tile
  if (mode === 'notify') {
    // Android status-bar icon: white silhouette, bars cut out
    over([255, 255, 255, 255], rrect(x, y, 0.14, 0.12, 0.86, 0.9, 0.09) <= 0);
    for (const [y0, x1] of [[0.4, 0.74], [0.55, 0.62], [0.7, 0.5]]) if (rrect(x, y, 0.28, y0, x1, y0 + 0.08, 0.04) <= 0) col = [0, 0, 0, 0];
    return col;
  }
  over([255, 255, 255, 255], rrect(x, y, 0.2, 0.24, 0.8, 0.82, 0.07) <= 0); // page
  over([199, 210, 254, 255], rrect(x, y, 0.2, 0.24, 0.8, 0.36, 0.07) <= 0 && y < 0.36); // header band
  over([79, 70, 229, 255], rrect(x, y, 0.32, 0.17, 0.38, 0.3, 0.03) <= 0); // rings
  over([79, 70, 229, 255], rrect(x, y, 0.62, 0.17, 0.68, 0.3, 0.03) <= 0);
  over([220, 38, 38, 255], rrect(x, y, 0.28, 0.43, 0.72, 0.51, 0.04) <= 0); // High
  over([2, 132, 199, 255], rrect(x, y, 0.28, 0.56, 0.62, 0.64, 0.04) <= 0); // Medium
  over([148, 163, 184, 255], rrect(x, y, 0.28, 0.69, 0.52, 0.77, 0.04) <= 0); // Low
  return col;
}

function renderRaw(size, tray = false, mode = 'tile', scale = 1) {
  const ss = 4;
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = ((px + (sx + 0.5) / ss) / size - 0.5) / scale + 0.5;
          const v = ((py + (sy + 0.5) / ss) / size - 0.5) / scale + 0.5;
          const [cr, cg, cb, ca] = u < 0 || u > 1 || v < 0 || v > 1 ? [0, 0, 0, 0] : shade(u, v, tray, mode);
          r += cr * ca; g += cg * ca; b += cb * ca; a += ca;
        }
      }
      const i = (py * size + px) * 4;
      buf[i] = a ? Math.round(r / a) : 0;
      buf[i + 1] = a ? Math.round(g / a) : 0;
      buf[i + 2] = a ? Math.round(b / a) : 0;
      buf[i + 3] = Math.round(a / (ss * ss));
    }
  }
  return buf;
}

function render(size, tray = false, mode = 'tile', scale = 1) {
  return png(size, renderRaw(size, tray, mode, scale));
}

function splash(w, h) {
  const icon = Math.round(Math.min(w, h) * 0.28);
  const iconPng = renderRaw(icon);
  const buf = Buffer.alloc(w * h * 4, 255);
  const ox = Math.round((w - icon) / 2), oy = Math.round((h - icon) / 2);
  for (let y = 0; y < icon; y++)
    for (let x = 0; x < icon; x++) {
      const si = (y * icon + x) * 4, di = ((y + oy) * w + (x + ox)) * 4, a = iconPng[si + 3] / 255;
      for (let c = 0; c < 3; c++) buf[di + c] = Math.round(iconPng[si + c] * a + 255 * (1 - a));
    }
  return pngWH(w, h, buf);
}

function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const entries = [];
  let offset = 6 + 16 * pngs.length;
  for (const { size, data } of pngs) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)]);
}

const big = render(512);
const icoBuf = ico([16, 24, 32, 48, 64, 128, 256].map((s) => ({ size: s, data: render(s) })));
for (const dir of ['build', 'resources/icons']) fs.mkdirSync(path.join(root, dir), { recursive: true });
fs.writeFileSync(path.join(root, 'build/icon.png'), big);
fs.writeFileSync(path.join(root, 'build/icon.ico'), icoBuf);
fs.writeFileSync(path.join(root, 'resources/icons/icon.png'), render(256));
fs.writeFileSync(path.join(root, 'resources/icons/icon.ico'), icoBuf);
fs.writeFileSync(path.join(root, 'resources/icons/tray.png'), render(32, true));
// ---- Android (only if the Capacitor project exists) ----
const res = path.join(root, 'android/app/src/main/res');
if (fs.existsSync(res)) {
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    const dir = path.join(res, `mipmap-${d}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), render(Math.round(48 * k)));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), render(Math.round(48 * k), false, 'round'));
    // Adaptive icon foreground: 108dp canvas, artwork inside the 66dp safe zone, on the indigo background colour.
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), render(Math.round(108 * k), false, 'page', 0.62));
    const nd = path.join(res, `drawable-${d}`);
    fs.mkdirSync(nd, { recursive: true });
    fs.writeFileSync(path.join(nd, 'ic_stat_notify.png'), render(Math.round(24 * k), false, 'notify'));
  }
  fs.writeFileSync(path.join(res, 'values/ic_launcher_background.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#4F46E5</color>\n</resources>\n');
  // Splash screens: the icon centred on white (replaces Capacitor's logo).
  for (const dir of fs.readdirSync(res).filter((d) => /^drawable(-land|-port)?(-\w+dpi)?$/.test(d))) {
    const f = path.join(res, dir, 'splash.png');
    if (!fs.existsSync(f)) continue;
    const buf = fs.readFileSync(f);
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    fs.writeFileSync(f, splash(w, h));
  }
  console.log('Android icons written to android/app/src/main/res');
}
console.log('Icons written to build/ and resources/icons/');
