/**
 * scripts/build-icons.mjs
 *
 * Pure-Node PNG icon generator: area-downsamples `public/logo.png` cleanly into:
 * - public/favicon-32x32.png (32x32)
 * - public/favicon-16x16.png (16x16)
 * - public/apple-touch-icon.png (180x180)
 * - public/icon-192.png (192x192)
 * - public/icon-512.png (512x512)
 * Also refreshes matching assets in public/icons/ so legacy/TWA links stay in sync.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SRC_PATH = path.resolve('public/logo.png');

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
  const sig = raw.subarray(0, 8);
  if (sig.toString('hex') !== '89504e470d0a1a0a') {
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

  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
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

function resizeArea(src, dstW, dstH) {
  const out = new Uint8Array(dstW * dstH * 4);
  const rx = src.width / dstW;
  const ry = src.height / dstH;

  for (let dy = 0; dy < dstH; dy += 1) {
    const sy0 = dy * ry;
    const sy1 = Math.min(src.height, (dy + 1) * ry);
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(src.height - 1, Math.floor(sy1));

    for (let dx = 0; dx < dstW; dx += 1) {
      const sx0 = dx * rx;
      const sx1 = Math.min(src.width, (dx + 1) * rx);
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(src.width - 1, Math.floor(sx1));

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;
      let totalWeight = 0;

      for (let sy = iy0; sy <= iy1; sy += 1) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        for (let sx = ix0; sx <= ix1; sx += 1) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;
          const w = wx * wy;
          const p = (sy * src.width + sx) * 4;
          const a = src.data[p + 3] / 255;
          sumR += src.data[p] * a * w;
          sumG += src.data[p + 1] * a * w;
          sumB += src.data[p + 2] * a * w;
          sumA += src.data[p + 3] * w;
          totalWeight += w;
        }
      }

      const d = (dy * dstW + dx) * 4;
      const avgA = totalWeight > 0 ? sumA / totalWeight : 0;
      if (avgA > 1) {
        const aNorm = (avgA / 255) * totalWeight;
        out[d] = Math.min(255, Math.round(sumR / aNorm));
        out[d + 1] = Math.min(255, Math.round(sumG / aNorm));
        out[d + 2] = Math.min(255, Math.round(sumB / aNorm));
        out[d + 3] = Math.min(255, Math.round(avgA));
      } else {
        out[d + 3] = 0;
      }
    }
  }
  return { width: dstW, height: dstH, data: out };
}

function encodePngRgba(width, height, rgba) {
  const sig = Buffer.from('89504e470d0a1a0a', 'hex');
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA truecolor
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  let prevRow = new Uint8Array(stride);

  for (let y = 0; y < height; y += 1) {
    const srcStart = y * stride;
    const dstStart = y * (stride + 1);
    raw[dstStart] = 4; // Paeth filter for strong PNG compression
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

if (!fs.existsSync(SRC_PATH)) {
  throw new Error(`Missing source logo at ${SRC_PATH}`);
}

const srcImg = decodePng(SRC_PATH);
console.log(`Decoded ${SRC_PATH} (${srcImg.width}x${srcImg.height})`);

const targets = [
  { file: 'public/favicon-32x32.png', size: 32 },
  { file: 'public/favicon-16x16.png', size: 16 },
  { file: 'public/apple-touch-icon.png', size: 180 },
  { file: 'public/icon-192.png', size: 192 },
  { file: 'public/icon-512.png', size: 512 },
  { file: 'public/icons/apple-touch-icon.png', size: 180 },
  { file: 'public/icons/icon-192.png', size: 192 },
  { file: 'public/icons/icon-512.png', size: 512 },
  { file: 'public/icons/icon-maskable-512.png', size: 512 },
];

const cacheBySize = new Map();
for (const t of targets) {
  let pngBuf = cacheBySize.get(t.size);
  if (!pngBuf) {
    const resized = resizeArea(srcImg, t.size, t.size);
    pngBuf = encodePngRgba(resized.width, resized.height, resized.data);
    cacheBySize.set(t.size, pngBuf);
  }
  const absOut = path.resolve(t.file);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, pngBuf);
  console.log(`Generated ${t.file} (${t.size}x${t.size}, ${(pngBuf.length / 1024).toFixed(1)} KB)`);
}
