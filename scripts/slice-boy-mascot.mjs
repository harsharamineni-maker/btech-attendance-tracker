/**
 * scripts/slice-boy-mascot.mjs
 *
 * Slices public/mascot/boy/sheet1.webp (or .png) and sheet2.webp (or .png)
 * into 18 crisp, transparent-background ~360x360 PNG stickers inside public/mascot/boy/.
 * Uses sharp for WebP/PNG decoding + crisp Lanczos resize + PNG palette compression,
 * plus pure-JS border flood-fill & isolated-component filtering for clean sticker cutouts.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/mascot/boy');

function resolveSheetPath(baseName) {
  for (const ext of ['.webp', '.png', '.jpg', '.jpeg']) {
    const candidate = path.join(OUT_DIR, `${baseName}${ext}`);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function isPaperPixel(r, g, b, tol = 32) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max - min;
  return r >= 255 - tol && g >= 255 - tol && b >= 255 - tol && sat <= 24;
}

function maskCornerRect(data, width, height, x0, y0, x1, y1) {
  const rx0 = Math.max(0, Math.floor(x0));
  const ry0 = Math.max(0, Math.floor(y0));
  const rx1 = Math.min(width, Math.ceil(x1));
  const ry1 = Math.min(height, Math.ceil(y1));
  for (let y = ry0; y < ry1; y += 1) {
    for (let x = rx0; x < rx1; x += 1) {
      const idx = (y * width + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = 255;
    }
  }
}

function removeBackgroundFloodFill(rgba, width, height, { keepColorAccents = false } = {}) {
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryPush = (px) => {
    if (visited[px]) return;
    const p = px * 4;
    if (isPaperPixel(rgba[p], rgba[p + 1], rgba[p + 2], 34)) {
      visited[px] = 1;
      queue[tail] = px;
      tail += 1;
    }
  };

  for (let x = 0; x < width; x += 1) {
    tryPush(x);
    tryPush((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    tryPush(y * width);
    tryPush(y * width + (width - 1));
  }

  while (head < tail) {
    const px = queue[head];
    head += 1;
    rgba[px * 4 + 3] = 0;

    const x = px % width;
    const y = (px / width) | 0;
    if (x > 0) tryPush(px - 1);
    if (x + 1 < width) tryPush(px + 1);
    if (y > 0) tryPush(px - width);
    if (y + 1 < height) tryPush(px + width);
  }

  // Soft 1px alpha feather on pixels directly touching removed background
  const alphaCopy = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    alphaCopy[i] = rgba[i * 4 + 3];
  }
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      if (alphaCopy[i] === 0) continue;
      const p = i * 4;
      const touchesBg =
        alphaCopy[i - 1] === 0 ||
        alphaCopy[i + 1] === 0 ||
        alphaCopy[i - width] === 0 ||
        alphaCopy[i + width] === 0;
      if (!touchesBg) continue;
      const lum = (rgba[p] + rgba[p + 1] + rgba[p + 2]) / 3;
      const sat = Math.max(rgba[p], rgba[p + 1], rgba[p + 2]) - Math.min(rgba[p], rgba[p + 1], rgba[p + 2]);
      if (lum > 205 && sat < 26) {
        rgba[p + 3] = Math.round(rgba[p + 3] * 0.28);
      }
    }
  }

  // Remove isolated tiny noise specks or corner watermarks
  const compVisited = new Uint8Array(total);
  const stack = new Int32Array(total);
  const components = [];

  for (let i = 0; i < total; i += 1) {
    if (compVisited[i] || rgba[i * 4 + 3] <= 12) continue;
    let sp = 0;
    stack[sp++] = i;
    compVisited[i] = 1;
    const pixels = [];
    let maxSat = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;

    while (sp > 0) {
      const cur = stack[--sp];
      pixels.push(cur);
      const x = cur % width;
      const y = (cur / width) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const p = cur * 4;
      const sat = Math.max(rgba[p], rgba[p + 1], rgba[p + 2]) - Math.min(rgba[p], rgba[p + 1], rgba[p + 2]);
      if (sat > maxSat) maxSat = sat;

      const neighbors = [
        x > 0 ? cur - 1 : -1,
        x + 1 < width ? cur + 1 : -1,
        y > 0 ? cur - width : -1,
        y + 1 < height ? cur + width : -1,
      ];
      for (let k = 0; k < 4; k += 1) {
        const nb = neighbors[k];
        if (nb >= 0 && !compVisited[nb] && rgba[nb * 4 + 3] > 12) {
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
    const isTinySpeck = comp.pixels.length < 48;
    const isSubstantialBodyPart = comp.pixels.length > bodySize * 0.04 && !touchesEdge;
    const isSaturatedAccent =
      keepColorAccents && comp.maxSat >= 34 && comp.pixels.length >= 60 && !touchesEdge;

    if (isTinySpeck || (!isSubstantialBodyPart && !isSaturatedAccent)) {
      for (const px of comp.pixels) {
        rgba[px * 4 + 3] = 0;
      }
    }
  }
}

const SHEET1_GRID = [
  ['wave.png', 'walk.png', 'smile.png'],
  ['pout.png', 'wink.png', 'surprised.png'],
  ['sleepy.png', 'excited.png', 'thinking.png'],
];

const SHEET2_GRID = [
  ['shy.png', 'kiss.png', 'heart.png'],
  ['smirk.png', 'blush_peek.png', 'secret.png'],
  ['jealous.png', 'starry.png', 'beckon.png'],
];

const ACCENT_FILES = new Set(['kiss.png', 'heart.png']);

async function sliceSheet(sheetPath, grid) {
  const image = sharp(sheetPath);
  const meta = await image.metadata();
  const sheetW = meta.width;
  const sheetH = meta.height;
  if (!sheetW || !sheetH) {
    throw new Error(`Invalid dimensions for ${sheetPath}`);
  }

  const cellW = Math.floor(sheetW / 3);
  const cellH = Math.floor(sheetH / 3);
  const padInset = 8;

  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const filename = grid[r][c];
      const left = c * cellW + padInset;
      const top = r * cellH + padInset;
      const extractW = Math.min(sheetW - left, cellW - padInset * 2);
      const extractH = Math.min(sheetH - top, cellH - padInset * 2);

      const { data, info } = await sharp(sheetPath)
        .extract({ left, top, width: extractW, height: extractH })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const rgba = new Uint8Array(data);
      removeBackgroundFloodFill(rgba, info.width, info.height, {
        keepColorAccents: ACCENT_FILES.has(filename),
      });

      // Compute tight opaque bounding box with 10px uniform transparent margin
      let minX = info.width;
      let minY = info.height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < info.height; y += 1) {
        for (let x = 0; x < info.width; x += 1) {
          if (rgba[(y * info.width + x) * 4 + 3] > 12) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      const trimPad = 10;
      const cropX = Math.max(0, minX - trimPad);
      const cropY = Math.max(0, minY - trimPad);
      const cropW = Math.max(1, Math.min(info.width, maxX + 1 + trimPad) - cropX);
      const cropH = Math.max(1, Math.min(info.height, maxY + 1 + trimPad) - cropY);

      const outPath = path.join(OUT_DIR, filename);
      await sharp(Buffer.from(rgba), {
        raw: { width: info.width, height: info.height, channels: 4 },
      })
        .extract({ left: cropX, top: cropY, width: cropW, height: cropH })
        .resize(360, 360, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
          kernel: sharp.kernel.lanczos3,
        })
        .png({
          compressionLevel: 9,
          palette: true,
          quality: 90,
          effort: 8,
        })
        .toFile(outPath);

      const bytes = fs.statSync(outPath).size;
      console.log(`  ✓ boy/${filename.padEnd(16)} 360x360 (${(bytes / 1024).toFixed(1)} KB)`);
    }
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const sheet1 = resolveSheetPath('sheet1');
  const sheet2 = resolveSheetPath('sheet2');

  if (!sheet1 || !sheet2) {
    throw new Error('Expected sheet1 and sheet2 (.webp or .png) in public/mascot/boy/');
  }

  console.log(`Slicing ${path.basename(sheet1)} & ${path.basename(sheet2)} with sharp...`);
  await sliceSheet(sheet1, SHEET1_GRID);
  await sliceSheet(sheet2, SHEET2_GRID);
  console.log('Done! All 18 male companion stickers generated in public/mascot/boy/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
