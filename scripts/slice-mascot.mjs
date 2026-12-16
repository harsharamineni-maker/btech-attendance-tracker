/**
 * scripts/slice-mascot.mjs
 *
 * Zero-dependency pure-Node PNG slicer, border flood-fill background remover,
 * and 256-color RGBA palette quantizer (PLTE + tRNS) for public/mascot/sheet.png.
 * Outputs 10 clean, trimmed, <40 KB transparent mascot stickers into public/mascot/*.png.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SHEET_PATH = path.resolve('public/mascot/sheet.png');
const SHEET2_PATH = path.resolve('public/mascot/sheet2.png');
const OUT_DIR = path.resolve('public/mascot');

// ---------------------------------------------------------------------------
// Minimal Pure-Node PNG Decoder & Indexed RGBA (PLTE + tRNS) Encoder
// ---------------------------------------------------------------------------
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

function decodePng(filePath) {
  const raw = fs.readFileSync(filePath);
  const sig = raw.subarray(0, 8);
  if (sig.toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('Not a valid PNG file.');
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

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

// Median-cut 256-color RGBA palette quantization (index 0 = transparent)
function quantizeRgba256(rgba, totalPixels) {
  const samples = [];
  for (let i = 0; i < totalPixels; i += 1) {
    const p = i * 4;
    const a = rgba[p + 3];
    if (a <= 12) continue;
    samples.push([rgba[p], rgba[p + 1], rgba[p + 2], a]);
  }

  const palette = [[0, 0, 0, 0]]; // slot 0 strictly fully transparent
  if (samples.length === 0) {
    return { palette, indices: new Uint8Array(totalPixels) };
  }

  // Build up to 255 boxes via median cut
  const boxes = [samples];
  while (boxes.length < 255) {
    let bestIdx = -1;
    let bestRange = -1;
    let bestChan = 0;

    for (let b = 0; b < boxes.length; b += 1) {
      const box = boxes[b];
      if (box.length < 2) continue;
      for (let ch = 0; ch < 4; ch += 1) {
        let minV = 255;
        let maxV = 0;
        for (let i = 0; i < box.length; i += 1) {
          const v = box[i][ch];
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        const weight = ch === 3 ? (maxV - minV) * 1.4 : maxV - minV;
        if (weight > bestRange) {
          bestRange = weight;
          bestIdx = b;
          bestChan = ch;
        }
      }
    }

    if (bestIdx === -1 || bestRange <= 1) break;
    const box = boxes.splice(bestIdx, 1)[0];
    box.sort((a, b) => a[bestChan] - b[bestChan]);
    const mid = box.length >> 1;
    boxes.push(box.slice(0, mid), box.slice(mid));
  }

  for (const box of boxes) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sa = 0;
    for (let i = 0; i < box.length; i += 1) {
      sr += box[i][0];
      sg += box[i][1];
      sb += box[i][2];
      sa += box[i][3];
    }
    const n = box.length;
    palette.push([
      Math.round(sr / n),
      Math.round(sg / n),
      Math.round(sb / n),
      Math.round(sa / n),
    ]);
  }

  const indices = new Uint8Array(totalPixels);
  const cache = new Map();
  for (let i = 0; i < totalPixels; i += 1) {
    const p = i * 4;
    const a = rgba[p + 3];
    if (a <= 12) {
      indices[i] = 0;
      continue;
    }
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const key = ((r >> 1) << 21) | ((g >> 1) << 14) | ((b >> 1) << 7) | (a >> 1);
    let best = cache.get(key);
    if (best === undefined) {
      let minDist = Infinity;
      best = 1;
      for (let k = 1; k < palette.length; k += 1) {
        const pal = palette[k];
        const dr = r - pal[0];
        const dg = g - pal[1];
        const db = b - pal[2];
        const da = a - pal[3];
        const dist = dr * dr + dg * dg + db * db + da * da * 2;
        if (dist < minDist) {
          minDist = dist;
          best = k;
          if (dist === 0) break;
        }
      }
      cache.set(key, best);
    }
    indices[i] = best;
  }

  return { palette, indices };
}

function encodePngIndexed(width, height, rgba) {
  const { palette, indices } = quantizeRgba256(rgba, width * height);
  const sig = Buffer.from('89504e470d0a1a0a', 'hex');

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // indexed-color (PLTE + tRNS)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const plte = Buffer.alloc(palette.length * 3);
  const trns = Buffer.alloc(palette.length);
  for (let i = 0; i < palette.length; i += 1) {
    plte[i * 3] = palette[i][0];
    plte[i * 3 + 1] = palette[i][1];
    plte[i * 3 + 2] = palette[i][2];
    trns[i] = palette[i][3];
  }

  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width + 1);
    raw[rowStart] = 0; // filter None compresses best for indexed PNGs
    raw.set(indices.subarray(y * width, (y + 1) * width), rowStart + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('PLTE', plte),
    makeChunk('tRNS', trns),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Crop, Caption Suppression, Border Flood-Fill Background Removal, Trim, Resize
// ---------------------------------------------------------------------------
function cropImage(src, x0, y0, x1, y1) {
  const w = x1 - x0;
  const h = y1 - y0;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const sy = y0 + y;
    const srcStart = (sy * src.width + x0) * 4;
    const dstStart = y * w * 4;
    out.set(src.data.subarray(srcStart, srcStart + w * 4), dstStart);
  }
  return { width: w, height: h, data: out };
}

function paintRectToPaper(img, rx0, ry0, rx1, ry1) {
  const cx0 = Math.max(0, rx0);
  const cy0 = Math.max(0, ry0);
  const cx1 = Math.min(img.width, rx1);
  const cy1 = Math.min(img.height, ry1);
  for (let y = cy0; y < cy1; y += 1) {
    for (let x = cx0; x < cx1; x += 1) {
      const i = (y * img.width + x) * 4;
      img.data[i] = 247;
      img.data[i + 1] = 242;
      img.data[i + 2] = 234;
      img.data[i + 3] = 255;
    }
  }
}

function isPaperOrGridPixel(r, g, b) {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC - minC;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma >= 210 && sat <= 32;
}

function removeBackgroundFloodFill(img, { keepColorAccents = false } = {}) {
  const { width, height, data } = img;
  const total = width * height;
  const visited = new Uint8Array(total);
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = y * width + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    const p = idx * 4;
    if (isPaperOrGridPixel(data[p], data[p + 1], data[p + 2])) {
      isBg[idx] = 1;
      queue[tail] = idx;
      tail += 1;
    }
  };

  for (let x = 0; x < width; x += 1) {
    tryEnqueue(x, 0);
    tryEnqueue(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    tryEnqueue(0, y);
    tryEnqueue(width - 1, y);
  }

  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) tryEnqueue(x - 1, y);
    if (x + 1 < width) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y + 1 < height) tryEnqueue(x, y + 1);
  }

  for (let idx = 0; idx < total; idx += 1) {
    if (isBg[idx]) {
      data[idx * 4 + 3] = 0;
    }
  }

  // Soft 1px alpha feather on foreground outline pixels touching background
  const alphaCopy = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) alphaCopy[i] = data[i * 4 + 3];

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      if (alphaCopy[idx] === 0) continue;
      let bgNeighbors = 0;
      if (alphaCopy[idx - 1] === 0) bgNeighbors += 1;
      if (alphaCopy[idx + 1] === 0) bgNeighbors += 1;
      if (alphaCopy[idx - width] === 0) bgNeighbors += 1;
      if (alphaCopy[idx + width] === 0) bgNeighbors += 1;
      if (bgNeighbors === 0) continue;

      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);

      if (luma > 188 && sat < 35) {
        const factor = Math.max(0, Math.min(1, (226 - luma) / 48));
        data[p + 3] = Math.round(255 * factor);
      } else if (bgNeighbors >= 3 && luma > 170) {
        data[p + 3] = 175;
      }
    }
  }

  // Isolate connected components: keep #0 (main character), and drop detached grayscale text/arrows/edge scraps
  const compVisited = new Uint8Array(total);
  const components = [];
  const stack = new Int32Array(total);

  for (let start = 0; start < total; start += 1) {
    if (compVisited[start] || data[start * 4 + 3] <= 20) continue;
    let sp = 0;
    stack[sp++] = start;
    compVisited[start] = 1;
    const pixels = [];
    let maxSat = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;

    while (sp > 0) {
      const cur = stack[--sp];
      pixels.push(cur);
      const p = cur * 4;
      const sat = Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]);
      if (sat > maxSat) maxSat = sat;
      const cx = cur % width;
      const cy = (cur - cx) / width;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      const neighbors = [
        cx > 0 ? cur - 1 : -1,
        cx + 1 < width ? cur + 1 : -1,
        cy > 0 ? cur - width : -1,
        cy + 1 < height ? cur + width : -1,
      ];
      for (let k = 0; k < 4; k += 1) {
        const nb = neighbors[k];
        if (nb >= 0 && !compVisited[nb] && data[nb * 4 + 3] > 20) {
          compVisited[nb] = 1;
          stack[sp++] = nb;
        }
      }
    }
    components.push({ pixels, maxSat, minX, maxX, minY, maxY });
  }

  components.sort((a, b) => b.pixels.length - a.pixels.length);
  const bodySize = components[0]?.pixels.length || 1;
  for (let c = 1; c < components.length; c += 1) {
    const comp = components[c];
    const touchesEdge =
      comp.minX <= 3 || comp.maxX >= width - 4 || comp.minY <= 3 || comp.maxY >= height - 4;
    const isTinySpeck = comp.pixels.length < 36;
    const isSubstantialBodyPart = comp.pixels.length > bodySize * 0.04 && !touchesEdge;
    const isSaturatedAccent = keepColorAccents && comp.maxSat >= 34 && comp.pixels.length >= 45 && !touchesEdge;

    if (isTinySpeck || (!isSubstantialBodyPart && !isSaturatedAccent)) {
      for (const px of comp.pixels) {
        data[px * 4 + 3] = 0;
      }
    }
  }

  return img;
}

function trimTransparent(img, pad = 6) {
  const { width, height, data } = img;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return img;
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(width, maxX + 1 + pad);
  const y1 = Math.min(height, maxY + 1 + pad);
  return cropImage(img, x0, y0, x1, y1);
}

function resizeAreaDownsample(img, maxDim = 264) {
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  if (scale >= 0.99) return img;

  const dstW = Math.max(1, Math.round(img.width * scale));
  const dstH = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8Array(dstW * dstH * 4);

  const rx = img.width / dstW;
  const ry = img.height / dstH;

  for (let dy = 0; dy < dstH; dy += 1) {
    const sy0 = dy * ry;
    const sy1 = Math.min(img.height, (dy + 1) * ry);
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(img.height - 1, Math.floor(sy1));

    for (let dx = 0; dx < dstW; dx += 1) {
      const sx0 = dx * rx;
      const sx1 = Math.min(img.width, (dx + 1) * rx);
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(img.width - 1, Math.floor(sx1));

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
          const p = (sy * img.width + sx) * 4;
          const a = img.data[p + 3] / 255;
          sumR += img.data[p] * a * w;
          sumG += img.data[p + 1] * a * w;
          sumB += img.data[p + 2] * a * w;
          sumA += img.data[p + 3] * w;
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

// ---------------------------------------------------------------------------
// Calibrated Pose Crops (for 2720 x 1530 sheet.png)
// ---------------------------------------------------------------------------
const POSES = [
  {
    name: 'wave.png',
    box: [55, 315, 595, 975],
    keepColorAccents: false,
    maskRects: [[470, 0, 540, 140]], // "SOFT TWINTAILS" corner
  },
  {
    name: 'walk.png',
    box: [580, 320, 1055, 1015],
    keepColorAccents: false,
    maskRects: [[0, 0, 130, 95]], // clear corner safely away from hair/bow
  },
  {
    name: 'smile.png',
    box: [1085, 310, 1370, 622],
    keepColorAccents: false,
    maskRects: [],
  },
  {
    name: 'pout.png',
    box: [1385, 310, 1708, 622],
    keepColorAccents: false,
    maskRects: [],
  },
  {
    name: 'wink.png',
    box: [1085, 686, 1370, 1002],
    keepColorAccents: false,
    maskRects: [],
  },
  {
    name: 'surprised.png',
    box: [1385, 680, 1705, 1002],
    keepColorAccents: true, // keep coral exclamation & shock marks
    maskRects: [],
  },
  {
    name: 'sleepy.png',
    box: [1082, 1068, 1384, 1396],
    keepColorAccents: false,
    maskRects: [],
  },
  {
    name: 'excited.png',
    box: [1394, 1068, 1706, 1396],
    keepColorAccents: true, // keep golden sparkles
    maskRects: [],
  },
  {
    name: 'thinking.png',
    box: [1755, 325, 2128, 1015],
    keepColorAccents: true, // keep golden sparkles
    maskRects: [],
  },
  {
    name: 'shy.png',
    box: [2280, 325, 2655, 1015],
    keepColorAccents: false,
    maskRects: [[0, 40, 55, 225]], // clear left arrow tip
  },
];

const POSES_SHEET2 = [
  { name: 'kiss.png', box: [60, 40, 710, 735], keepColorAccents: true, maskRects: [] },
  { name: 'heart.png', box: [720, 40, 1360, 735], keepColorAccents: false, maskRects: [] },
  { name: 'smirk.png', box: [1380, 40, 2030, 718], keepColorAccents: false, maskRects: [] },
  { name: 'blush_peek.png', box: [2040, 40, 2680, 735], keepColorAccents: false, maskRects: [] },
  { name: 'secret.png', box: [60, 765, 710, 1495], keepColorAccents: false, maskRects: [] },
  { name: 'jealous.png', box: [720, 765, 1360, 1495], keepColorAccents: false, maskRects: [] },
  { name: 'starry.png', box: [1380, 765, 2030, 1495], keepColorAccents: false, maskRects: [] },
  { name: 'beckon.png', box: [2040, 765, 2680, 1495], keepColorAccents: false, maskRects: [] },
];

function processSheet(sheetPath, poses) {
  if (!fs.existsSync(sheetPath)) {
    console.warn(`Skipping missing sheet: ${sheetPath}`);
    return;
  }
  console.log(`Decoding ${sheetPath}...`);
  const sheet = decodePng(sheetPath);
  console.log(`Loaded sheet: ${sheet.width}x${sheet.height}`);

  for (const pose of poses) {
    const [x0, y0, x1, y1] = pose.box;
    let patch = cropImage(sheet, x0, y0, x1, y1);
    for (const r of pose.maskRects) {
      paintRectToPaper(patch, r[0], r[1], r[2], r[3]);
    }
    patch = removeBackgroundFloodFill(patch, {
      keepColorAccents: pose.keepColorAccents,
    });
    patch = trimTransparent(patch, 6);
    patch = resizeAreaDownsample(patch, 264);

    const outPath = path.join(OUT_DIR, pose.name);
    const encoded = encodePngIndexed(patch.width, patch.height, patch.data);
    fs.writeFileSync(outPath, encoded);
    console.log(
      `  ✓ ${pose.name.padEnd(16)} ${patch.width}x${patch.height}  (${(encoded.length / 1024).toFixed(1)} KB)`
    );
  }
}

function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  processSheet(SHEET_PATH, POSES);
  processSheet(SHEET2_PATH, POSES_SHEET2);
}

run();
