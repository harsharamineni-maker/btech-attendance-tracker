/**
 * scripts/build-notif-icons.mjs
 *
 * Pure-Node generator for crisp, lightweight Web Push notification icons:
 * - public/notif-icon.png  (192x192 PNG): Solid Bunkly dark olive-moss (#182012)
 *   background with the Bunkly emblem (open olive ring + amber star + mascot)
 *   extracted from public/icon-192.png (removing outer beige & corner watermark)
 *   and centered inside a 64% safe inner zone (~18% padding on all sides) so
 *   Android circular/squircle masks never clip the logo.
 * - public/notif-badge.png (96x96 RGBA PNG): Transparent background with the
 *   signature Bunkly open-ring + 4-point star mark rendered in pure solid white
 *   (#FFFFFF) via 4x supersampled anti-aliasing and ~15% transparent padding.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SRC_PATH = path.resolve('public/icon-192.png');
const OUT_ICON = path.resolve('public/notif-icon.png');
const OUT_BADGE = path.resolve('public/notif-badge.png');

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}
const CRC_TABLE = makeCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function decodePng(filePath) {
  const raw = fs.readFileSync(filePath);
  if (raw.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error(`Not a valid PNG file: ${filePath}`);
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  while (offset < raw.length) {
    const length = raw.readUInt32BE(offset);
    const type = raw.subarray(offset + 4, offset + 8).toString('ascii');
    const data = raw.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const rgba = new Uint8Array(width * height * 4);
  const prevRow = new Uint8Array(stride);
  const currRow = new Uint8Array(stride);
  let inPos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = inflated[inPos];
    inPos += 1;
    for (let x = 0; x < stride; x += 1) {
      const val = inflated[inPos + x];
      const a = x >= bpp ? currRow[x - bpp] : 0;
      const b = prevRow[x];
      const c = x >= bpp ? prevRow[x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      currRow[x] = recon;
    }
    inPos += stride;
    const dstRow = y * width * 4;
    if (bpp === 4) {
      rgba.set(currRow, dstRow);
    } else {
      for (let x = 0; x < width; x += 1) {
        const s = x * 3;
        const d = dstRow + x * 4;
        rgba[d] = currRow[s];
        rgba[d + 1] = currRow[s + 1];
        rgba[d + 2] = currRow[s + 2];
        rgba[d + 3] = 255;
      }
    }
    prevRow.set(currRow);
  }
  return { width, height, data: rgba };
}

function encodePngRgba(width, height, rgba) {
  const sig = Buffer.from('89504e470d0a1a0a', 'hex');
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  let prevRow = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const srcStart = y * stride;
    const dstStart = y * (stride + 1);
    raw[dstStart] = 4; // Paeth filter
    const currRow = rgba.subarray(srcStart, srcStart + stride);
    for (let x = 0; x < stride; x += 1) {
      const a = x >= 4 ? currRow[x - 4] : 0;
      const b = prevRow[x];
      const c = x >= 4 ? prevRow[x - 4] : 0;
      raw[dstStart + 1 + x] = (currRow[x] - paethPredictor(a, b, c)) & 0xff;
    }
    prevRow = currRow;
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sampleBilinear(img, fx, fy) {
  const x0 = Math.max(0, Math.min(img.width - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(img.height - 1, Math.floor(fy)));
  const x1 = Math.min(img.width - 1, x0 + 1);
  const y1 = Math.min(img.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const out = [0, 0, 0, 0];
  for (let c = 0; c < 4; c += 1) {
    const p00 = img.data[(y0 * img.width + x0) * 4 + c];
    const p10 = img.data[(y0 * img.width + x1) * 4 + c];
    const p01 = img.data[(y1 * img.width + x0) * 4 + c];
    const p11 = img.data[(y1 * img.width + x1) * 4 + c];
    const top = p00 * (1 - tx) + p10 * tx;
    const bot = p01 * (1 - tx) + p11 * tx;
    out[c] = top * (1 - ty) + bot * ty;
  }
  return out;
}

function buildNotifIcon(srcImg) {
  const W = 192;
  const H = 192;
  const bgR = 0x1a; // Deep Bunkly Olive-Moss (#1A2213)
  const bgG = 0x22;
  const bgB = 0x13;

  // Sample outer warm beige color from corners to cleanly lift the outer background
  const corner = [0, 0, 0];
  const samplePts = [
    [4, 4],
    [187, 4],
    [4, 187],
  ];
  for (const [sx, sy] of samplePts) {
    const idx = (sy * srcImg.width + sx) * 4;
    corner[0] += srcImg.data[idx];
    corner[1] += srcImg.data[idx + 1];
    corner[2] += srcImg.data[idx + 2];
  }
  corner[0] /= 3;
  corner[1] /= 3;
  corner[2] /= 3;

  // Locate exact bounding box of non-beige foreground (ignoring bottom-right corner watermark)
  let minX = srcImg.width;
  let maxX = 0;
  let minY = srcImg.height;
  let maxY = 0;
  for (let y = 0; y < srcImg.height; y += 1) {
    for (let x = 0; x < srcImg.width; x += 1) {
      // Ignore tiny bottom-right watermark area
      if (x > srcImg.width * 0.82 && y > srcImg.height * 0.82) continue;
      const idx = (y * srcImg.width + x) * 4;
      const dr = srcImg.data[idx] - corner[0];
      const dg = srcImg.data[idx + 1] - corner[1];
      const db = srcImg.data[idx + 2] - corner[2];
      const dist = Math.hypot(dr, dg, db);
      if (dist > 26) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const fgW = Math.max(1, maxX - minX + 1);
  const fgH = Math.max(1, maxY - minY + 1);
  const fgCx = (minX + maxX) / 2;
  const fgCy = (minY + maxY) / 2;
  const fgSpan = Math.max(fgW, fgH);

  // Target inner safe zone: ~64% of 192px (123px) -> ~18% dark padding on all sides
  const safeDiameter = Math.round(W * 0.64);
  // Build a crisp warm cream circular disc slightly larger (74%) so the emblem
  // reads super crisply on both light and dark OS notification shades without jagged chroma bleed.
  const discRadius = (W * 0.74) / 2;
  const ringStroke = 2.0;

  const out = new Uint8Array(W * H * 4);
  const cx = (W - 1) / 2;
  const cy = (H - 1) / 2;
  const scale = fgSpan / safeDiameter;

  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const idx = (y * W + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);

      // Start with solid dark olive-moss background
      let R = bgR;
      let G = bgG;
      let B = bgB;

      // Subtle anti-aliased warm cream circular emblem plate (centered inside 74% diameter)
      const edgeDelta = r - discRadius;
      if (edgeDelta < 1.5) {
        // Soft sage rim highlight right at the disc boundary
        const rimAlpha = Math.max(0, 1 - Math.abs(r - (discRadius + 0.5)) / ringStroke);
        // Inner warm beige disc sampled cleanly from source center emblem
        const sx = fgCx + dx * scale;
        const sy = fgCy + dy * scale;
        const inSrcBounds = sx >= 0 && sx <= srcImg.width - 1 && sy >= 0 && sy <= srcImg.height - 1;
        // Clamp watermark corner out cleanly inside the circular disc
        let discR = 0xf4;
        let discG = 0xef;
        let discB = 0xe6;
        if (inSrcBounds && !(sx > srcImg.width * 0.85 && sy > srcImg.height * 0.85)) {
          const s = sampleBilinear(srcImg, sx, sy);
          // Smooth flat beige background grain inside the circular plate for crisp compression
          const bgDiff = Math.hypot(s[0] - corner[0], s[1] - corner[1], s[2] - corner[2]);
          if (bgDiff < 18) {
            discR = 0xf4;
            discG = 0xef;
            discB = 0xe6;
          } else {
            discR = s[0];
            discG = s[1];
            discB = s[2];
          }
        }

        // Smooth circular clip alpha
        const plateAlpha = Math.max(0, Math.min(1, 0.5 - edgeDelta));
        R = bgR * (1 - plateAlpha) + discR * plateAlpha;
        G = bgG * (1 - plateAlpha) + discG * plateAlpha;
        B = bgB * (1 - plateAlpha) + discB * plateAlpha;

        if (rimAlpha > 0 && edgeDelta > -1.2) {
          const rimMix = rimAlpha * 0.35;
          R = R * (1 - rimMix) + 0x8f * rimMix;
          G = G * (1 - rimMix) + 0xb3 * rimMix;
          B = B * (1 - rimMix) + 0x59 * rimMix;
        }
      }

      out[idx] = Math.round(Math.max(0, Math.min(255, R)));
      out[idx + 1] = Math.round(Math.max(0, Math.min(255, G)));
      out[idx + 2] = Math.round(Math.max(0, Math.min(255, B)));
      out[idx + 3] = 255;
    }
  }

  const buf = encodePngRgba(W, H, out);
  fs.writeFileSync(OUT_ICON, buf);
  console.log(
    `Generated public/notif-icon.png (${W}x${H}, ${(buf.length / 1024).toFixed(1)} KB, fg=${fgW}x${fgH})`
  );
}

/**
 * Render signature Bunkly monochrome mark (open circular ring + 4-point top star)
 * purely in #FFFFFF on strictly transparent background (96x96, 4x supersampled).
 */
function buildNotifBadge() {
  const S = 96;
  const SS = 4; // 4x supersampling for crisp anti-aliased edges
  const out = new Uint8Array(S * S * 4);

  const cx = S / 2;
  // Slight downward shift so top star + ring visually balance nicely around center
  const ringCy = S * 0.53;
  // ~15% transparent padding on every side => max extent fits inside [14.4 .. 81.6]
  const outerR = S * 0.34;
  const innerR = S * 0.255;
  const gapHalfAngle = 0.36; // radians (~20.6° each side) centered at top (-PI/2)

  // 4-point diamond star centered neatly in the top gap
  const starCx = cx;
  const starCy = ringCy - (outerR + innerR) / 2 - S * 0.045;
  const starR = S * 0.105;

  function insideStar(px, py) {
    // Astroid / crisp 4-point sparkle equation: |dx|^0.62 + |dy|^0.62 <= r^0.62
    const dx = Math.abs(px - starCx) / starR;
    const dy = Math.abs(py - starCy) / starR;
    if (dx > 1 || dy > 1) return false;
    return Math.pow(dx, 0.58) + Math.pow(dy, 0.58) <= 1.0;
  }

  function insideRing(px, py) {
    const dx = px - cx;
    const dy = py - ringCy;
    const r = Math.hypot(dx, dy);
    if (r < innerR || r > outerR) return false;
    const ang = Math.atan2(dy, dx); // -PI..PI, top is -PI/2
    const distFromTop = Math.abs(ang + Math.PI / 2);
    if (distFromTop < gapHalfAngle) return false;
    return true;
  }

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        const py = y + (sy + 0.5) / SS;
        for (let sx = 0; sx < SS; sx += 1) {
          const px = x + (sx + 0.5) / SS;
          if (insideRing(px, py) || insideStar(px, py)) {
            hits += 1;
          }
        }
      }
      const alpha = Math.round((hits / (SS * SS)) * 255);
      const idx = (y * S + x) * 4;
      if (alpha > 0) {
        out[idx] = 255;
        out[idx + 1] = 255;
        out[idx + 2] = 255;
        out[idx + 3] = alpha;
      } else {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
      }
    }
  }

  const buf = encodePngRgba(S, S, out);
  fs.writeFileSync(OUT_BADGE, buf);
  console.log(`Generated public/notif-badge.png (${S}x${S}, ${(buf.length / 1024).toFixed(1)} KB)`);
}

if (!fs.existsSync(SRC_PATH)) {
  throw new Error(`Missing source icon at ${SRC_PATH}`);
}

const srcImg = decodePng(SRC_PATH);
buildNotifIcon(srcImg);
buildNotifBadge();
