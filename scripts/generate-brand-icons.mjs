/**
 * scripts/generate-brand-icons.mjs
 *
 * Repeatable sharp-based generator processing `scripts/bunkly-logo-source.png`:
 * 1. Isolates the top `61` monogram only (excluding the "Bunkly" wordmark).
 * 2. Removes the white background with color-decontaminated anti-aliased alpha
 *    (zero white halo on dark Liquid Glass surfaces).
 * 3. Exports lightweight optimized PNGs into `public/`:
 *    - brand-mark.png (256x256, transparent, ~8% padding)
 *    - favicon-32x32.png (32x32, #0B1020 rounded tile, ~14% padding)
 *    - favicon.png (64x64, #0B1020 rounded tile, ~14% padding)
 *    - apple-touch-icon.png (180x180, 62% safe zone, #0B1020 + #1E1B4B glow)
 *    - pwa-192x192.png (192x192, 62% safe zone, #0B1020 + #1E1B4B glow)
 *    - pwa-512x512.png (512x512, 62% safe zone, #0B1020 + #1E1B4B glow)
 *    - pwa-maskable-512x512.png (512x512, 62% safe zone, #0B1020 + #1E1B4B glow)
 *    - notif-icon.png (192x192, 62% safe zone, #0B1020 + #1E1B4B glow)
 *    - notif-badge.png (96x96, pure #FFFFFF silhouette on transparent, ~16% padding)
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC_PATH = path.resolve('scripts/bunkly-logo-source.png');
const OUT_DIR = path.resolve('public');

if (!fs.existsSync(SRC_PATH)) {
  throw new Error(`Missing brand source image at ${SRC_PATH}`);
}

const PNG_OPTS = { compressionLevel: 9, adaptiveFiltering: true, effort: 10 };
const PALETTE_PNG_OPTS = { compressionLevel: 9, palette: true, quality: 92, effort: 10 };

function makeDarkTileSvg(size, { rounded = false, glow = true } = {}) {
  const rx = rounded ? Math.round(size * 0.22) : 0;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <defs>
        ${
          glow
            ? `<radialGradient id="g" cx="50%" cy="46%" r="58%">
                 <stop offset="0%" stop-color="#1E1B4B" stop-opacity="0.92"/>
                 <stop offset="55%" stop-color="#111630" stop-opacity="0.65"/>
                 <stop offset="100%" stop-color="#0B1020" stop-opacity="0"/>
               </radialGradient>`
            : ''
        }
      </defs>
      <rect width="${size}" height="${size}" rx="${rx}" ry="${rx}" fill="#0B1020"/>
      ${glow ? `<rect width="${size}" height="${size}" rx="${rx}" ry="${rx}" fill="url(#g)"/>` : ''}
    </svg>`
  );
}

/**
 * Load source, auto-isolate top `61` monogram (excluding "Bunkly" text below),
 * and perform white-background removal with color decontamination.
 */
async function extractCleanMonogram() {
  const { data, info } = await sharp(SRC_PATH)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const isInk = (r, g, b, a) => {
    if (a < 20) return false;
    return Math.max(255 - r, 255 - g, 255 - b) > 22;
  };

  // Detect row bands containing ink
  let topY = -1;
  let monogramBottomY = -1;
  let emptyStreak = 0;

  for (let y = 0; y < height; y += 1) {
    let rowHasInk = false;
    const rowOffset = y * width * channels;
    for (let x = 0; x < width; x += 1) {
      const i = rowOffset + x * channels;
      if (isInk(data[i], data[i + 1], data[i + 2], data[i + 3])) {
        rowHasInk = true;
        break;
      }
    }
    if (rowHasInk) {
      if (topY === -1) topY = y;
      monogramBottomY = y;
      emptyStreak = 0;
    } else if (topY !== -1) {
      emptyStreak += 1;
      // Clear horizontal gap between the "61" monogram and "Bunkly" wordmark
      if (emptyStreak >= Math.max(12, Math.round(height * 0.015))) {
        break;
      }
    }
  }

  if (topY === -1 || monogramBottomY <= topY) {
    throw new Error('Could not locate top 61 monogram in source image.');
  }

  // Find tight X bounds strictly inside [topY .. monogramBottomY]
  let minX = width;
  let maxX = 0;
  for (let y = topY; y <= monogramBottomY; y += 1) {
    const rowOffset = y * width * channels;
    for (let x = 0; x < width; x += 1) {
      const i = rowOffset + x * channels;
      if (isInk(data[i], data[i + 1], data[i + 2], data[i + 3])) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
  }

  const pad = 4;
  const cropLeft = Math.max(0, minX - pad);
  const cropTop = Math.max(0, topY - pad);
  const cropW = Math.min(width - cropLeft, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(height - cropTop, monogramBottomY - topY + 1 + pad * 2);

  // Extract raw RGBA pixels of cropped monogram and decontaminate white background
  const colorBuf = Buffer.alloc(cropW * cropH * 4);
  const whiteMaskBuf = Buffer.alloc(cropW * cropH * 4);

  for (let y = 0; y < cropH; y += 1) {
    for (let x = 0; x < cropW; x += 1) {
      const sIdx = ((cropTop + y) * width + (cropLeft + x)) * channels;
      const dIdx = (y * cropW + x) * 4;
      const r = data[sIdx];
      const g = data[sIdx + 1];
      const b = data[sIdx + 2];
      const srcA = data[sIdx + 3] / 255;

      // Measure color deviation from pure white background (indigo/cyan have huge deviation)
      const distFromWhite = Math.max(255 - r, 255 - g, 255 - b);
      // Expected saturation range for this brand mark: pure white = 0, solid #3B49DF ~ 196, #00B2CC ~ 255
      let fgAlpha = 0;
      if (distFromWhite <= 10 || srcA < 0.05) {
        fgAlpha = 0;
      } else if (distFromWhite >= 165) {
        fgAlpha = 1;
      } else {
        fgAlpha = (distFromWhite - 10) / (165 - 10);
      }

      if (fgAlpha <= 0.01) {
        colorBuf[dIdx + 3] = 0;
        whiteMaskBuf[dIdx + 3] = 0;
      } else {
        // Un-blend white background from anti-aliased edge pixels so zero halo shows on dark glass
        const decontam = (c) =>
          Math.max(0, Math.min(255, Math.round((c - 255 * (1 - fgAlpha)) / fgAlpha)));
        colorBuf[dIdx] = fgAlpha >= 0.99 ? r : decontam(r);
        colorBuf[dIdx + 1] = fgAlpha >= 0.99 ? g : decontam(g);
        colorBuf[dIdx + 2] = fgAlpha >= 0.99 ? b : decontam(b);
        colorBuf[dIdx + 3] = Math.min(255, Math.round(fgAlpha * srcA * 255));

        // Pure solid white monochrome silhouette (#FFFFFF)
        whiteMaskBuf[dIdx] = 255;
        whiteMaskBuf[dIdx + 1] = 255;
        whiteMaskBuf[dIdx + 2] = 255;
        whiteMaskBuf[dIdx + 3] = colorBuf[dIdx + 3];
      }
    }
  }

  console.log(
    `Isolated top 61 monogram: ${cropW}x${cropH} from (${cropLeft},${cropTop}) [source ${width}x${height}]`
  );

  return {
    cropW,
    cropH,
    colorPng: await sharp(colorBuf, { raw: { width: cropW, height: cropH, channels: 4 } })
      .png(PNG_OPTS)
      .toBuffer(),
    whitePng: await sharp(whiteMaskBuf, { raw: { width: cropW, height: cropH, channels: 4 } })
      .png(PNG_OPTS)
      .toBuffer(),
  };
}

async function exportCenteredMark(markPng, size, innerRatio, outFile) {
  const inner = Math.round(size * innerRatio);
  const resized = await sharp(markPng)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();

  const outBuf = await sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .png(PNG_OPTS)
    .toBuffer();

  const abs = path.join(OUT_DIR, outFile);
  fs.writeFileSync(abs, outBuf);
  console.log(`Generated public/${outFile} (${size}x${size}, ${(outBuf.length / 1024).toFixed(1)} KB)`);
}

async function exportWhiteBadge(whitePng, size, innerRatio, outFile) {
  const inner = Math.round(size * innerRatio);
  const resized = await sharp(whitePng)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();

  const { data, info } = await sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Guarantee EVERY non-transparent pixel is strictly pure #FFFFFF (zero premultiplied tint)
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 0) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
    } else {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
    }
  }

  const outBuf = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png(PNG_OPTS)
    .toBuffer();

  const abs = path.join(OUT_DIR, outFile);
  fs.writeFileSync(abs, outBuf);
  console.log(`Generated public/${outFile} (${size}x${size}, ${(outBuf.length / 1024).toFixed(1)} KB)`);
}

async function exportDarkTileIcon(markPng, size, innerRatio, { rounded = false, glow = true }, outFile) {
  const inner = Math.round(size * innerRatio);
  const bgSvg = makeDarkTileSvg(size, { rounded, glow });
  const resized = await sharp(markPng)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();

  const outBuf = await sharp(bgSvg)
    .composite([{ input: resized, gravity: 'center' }])
    .png(size >= 256 ? PALETTE_PNG_OPTS : PNG_OPTS)
    .toBuffer();

  const abs = path.join(OUT_DIR, outFile);
  fs.writeFileSync(abs, outBuf);
  console.log(`Generated public/${outFile} (${size}x${size}, ${(outBuf.length / 1024).toFixed(1)} KB)`);
}

const { colorPng, whitePng } = await extractCleanMonogram();

// 1. Transparent in-app brand mark (~8% padding -> 84% inner box)
await exportCenteredMark(colorPng, 256, 0.84, 'brand-mark.png');

// 2. Crisp favicons on dark midnight-navy rounded tiles (~14% padding -> 72% inner box)
await exportDarkTileIcon(colorPng, 32, 0.72, { rounded: true, glow: false }, 'favicon-32x32.png');
await exportDarkTileIcon(colorPng, 64, 0.72, { rounded: true, glow: false }, 'favicon.png');

// 3. Safe-zone 62% PWA / Touch / Notification icons (#0B1020 + soft radial #1E1B4B glow)
await exportDarkTileIcon(colorPng, 180, 0.62, { rounded: false, glow: true }, 'apple-touch-icon.png');
await exportDarkTileIcon(colorPng, 192, 0.62, { rounded: false, glow: true }, 'pwa-192x192.png');
await exportDarkTileIcon(colorPng, 512, 0.62, { rounded: false, glow: true }, 'pwa-512x512.png');
await exportDarkTileIcon(colorPng, 512, 0.62, { rounded: false, glow: true }, 'pwa-maskable-512x512.png');
await exportDarkTileIcon(colorPng, 192, 0.62, { rounded: false, glow: true }, 'notif-icon.png');

// 4. Monochrome pure #FFFFFF Android status bar badge (~16% padding -> 68% inner box)
await exportWhiteBadge(whitePng, 96, 0.68, 'notif-badge.png');
