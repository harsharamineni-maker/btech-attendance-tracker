import { useEffect, useId, useMemo, useRef, useState } from 'react';

let cachedChromiumFlag = null;

/**
 * Reliable Chromium engine check (excludes Safari & Firefox so non-Chromium browsers
 * never drop the entire `backdrop-filter` property due to SVG `url(#...)` refs).
 */
export function detectChromiumRefract() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (cachedChromiumFlag !== null) return cachedChromiumFlag;

  try {
    if (window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches) {
      cachedChromiumFlag = false;
      return false;
    }
    const uaData = navigator.userAgentData;
    if (Array.isArray(uaData?.brands)) {
      const hasChromium = uaData.brands.some((b) =>
        /chromium|google chrome|microsoft edge|brave|opera|vivaldi/i.test(b?.brand || '')
      );
      if (hasChromium) {
        cachedChromiumFlag = true;
        return true;
      }
    }
    const ua = navigator.userAgent || '';
    const isFirefox = /Firefox\//i.test(ua);
    const isIosWebkit = /iPad|iPhone|iPod/.test(ua);
    const isSafariOnly = /Safari\//i.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\//i.test(ua);
    cachedChromiumFlag =
      !isFirefox && !isIosWebkit && !isSafariOnly && /Chrome\/|Chromium\/|Edg\/|OPR\//i.test(ua);
  } catch {
    cachedChromiumFlag = false;
  }
  return cachedChromiumFlag;
}

/**
 * Applies `.lg-chromium-refract` onto <html> once at startup.
 */
export function applyChromiumRefractClass() {
  if (typeof document === 'undefined') return false;
  const enabled = detectChromiumRefract();
  document.documentElement.classList.toggle('lg-chromium-refract', enabled);
  return enabled;
}

/**
 * Generates a rounded-rect Signed Distance Field (SDF) convex bezel normal map on an
 * offscreen <canvas>.
 * - Center interior: exact neutral rgb(128, 128, 128) (zero distortion for labels/icons)
 * - Outer bezel (`bezelPx` wide): steep smooth convex curve bending R (X) and G (Y)
 *   normals smoothly toward 0 / 255 right at the rounded border.
 */
export function generateRoundedRectBezelMap(width, height, borderRadius, bezelPx = 22) {
  if (typeof document === 'undefined' || width < 8 || height < 8) return '';

  const maxDim = 420;
  const ds = Math.min(1, maxDim / Math.max(width, height));
  const cw = Math.max(8, Math.round(width * ds));
  const ch = Math.max(8, Math.round(height * ds));
  const r = Math.min(Math.max(0, borderRadius * ds), cw / 2, ch / 2);
  const bezel = Math.max(4, Math.min(bezelPx * ds, cw * 0.45, ch * 0.48));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  const halfW = cw / 2;
  const halfH = ch / 2;
  const boxX = halfW - r;
  const boxY = halfH - r;

  for (let y = 0; y < ch; y += 1) {
    const py = y + 0.5 - halfH;
    const ay = Math.abs(py);
    const qy = ay - boxY;
    const sy = py < 0 ? -1 : 1;

    for (let x = 0; x < cw; x += 1) {
      const px = x + 0.5 - halfW;
      const ax = Math.abs(px);
      const qx = ax - boxX;
      const sx = px < 0 ? -1 : 1;

      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const outsideLen = Math.hypot(ox, oy);
      const insideDist = Math.min(Math.max(qx, qy), 0);
      const sdf = outsideLen + insideDist - r; // <= 0 inside rounded rect

      const idx = (y * cw + x) * 4;
      const depthInside = -sdf;

      if (depthInside >= bezel) {
        // Exact neutral interior — zero distortion
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
        continue;
      }

      // Compute outward unit normal (nx, ny) of the rounded rectangle SDF
      let nx = 0;
      let ny = 0;
      if (outsideLen > 0.0001) {
        nx = (ox / outsideLen) * sx;
        ny = (oy / outsideLen) * sy;
      } else if (qx > qy) {
        nx = sx;
      } else {
        ny = sy;
      }

      // Smooth convex bezel profile: steepest right at the rim (t = 1 -> edge, t = 0 -> flat center)
      const t = Math.max(0, Math.min(1, 1 - depthInside / bezel));
      const mag = Math.pow(Math.sin(t * Math.PI * 0.5), 1.45);

      data[idx] = Math.round(128 + nx * mag * 127);
      data[idx + 1] = Math.round(128 + ny * mag * 127);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

/**
 * Reusable Crystal Liquid Lens container (Top Header, Bottom Nav Dock, Floating Pills).
 * Applies real per-element aspect-ratio convex bezel displacement + subtle chromatic prism
 * dispersion on Chromium engines, falling back cleanly to glossy translucent glass on Safari/Firefox.
 */
export default function LiquidGlassSurface({
  as: Component = 'div',
  className = '',
  style = undefined,
  bezelWidth = 22,
  scale = 48,
  prismOffset = 2.5,
  children,
  ...rest
}) {
  const hostRef = useRef(null);
  const rawId = useId();
  const filterId = useMemo(
    () => `lg-bezel-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [rawId]
  );

  const [isChromium] = useState(() => detectChromiumRefract());
  const [mapDataUrl, setMapDataUrl] = useState('');

  useEffect(() => {
    if (!isChromium) return undefined;
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;

    let timer = null;
    let lastSig = '';

    const rebuild = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w < 12 || h < 12) return;
      const cs = window.getComputedStyle(el);
      const rawRadius = parseFloat(cs.borderTopLeftRadius) || Math.min(w, h) / 2;
      const radius = Math.min(rawRadius, w / 2, h / 2);
      const sig = `${w}x${h}:${Math.round(radius)}:${bezelWidth}`;
      if (sig === lastSig) return;
      lastSig = sig;
      const url = generateRoundedRectBezelMap(w, h, radius, bezelWidth);
      if (url) setMapDataUrl(url);
    };

    rebuild();
    const ro = new ResizeObserver(() => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(rebuild, 90);
    });
    ro.observe(el);

    return () => {
      if (timer) window.clearTimeout(timer);
      ro.disconnect();
    };
  }, [isChromium, bezelWidth]);

  const useSvgFilter = isChromium && Boolean(mapDataUrl);

  const mergedStyle = useMemo(() => {
    if (!useSvgFilter) return style;
    return {
      ...style,
      backdropFilter: `url(#${filterId}) blur(2.5px) saturate(200%) brightness(1.08)`,
    };
  }, [style, useSvgFilter, filterId]);

  const rScale = scale + prismOffset;
  const bScale = Math.max(0, scale - prismOffset);

  return (
    <>
      {useSvgFilter && (
        <svg
          width="0"
          height="0"
          aria-hidden="true"
          focusable="false"
          style={{
            position: 'absolute',
            width: 0,
            height: 0,
            overflow: 'hidden',
            pointerEvents: 'none',
          }}
        >
          <defs>
            <filter
              id={filterId}
              colorInterpolationFilters="sRGB"
              x="0%"
              y="0%"
              width="100%"
              height="100%"
            >
              <feImage
                href={mapDataUrl}
                x="0"
                y="0"
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                result="bezelMap"
              />
              {/* Green (center index of refraction) */}
              <feDisplacementMap
                in="SourceGraphic"
                in2="bezelMap"
                scale={scale}
                xChannelSelector="R"
                yChannelSelector="G"
                result="dispG"
              />
              {/* Red slight outer dispersion */}
              <feDisplacementMap
                in="SourceGraphic"
                in2="bezelMap"
                scale={rScale}
                xChannelSelector="R"
                yChannelSelector="G"
                result="dispR"
              />
              {/* Blue slight inner dispersion */}
              <feDisplacementMap
                in="SourceGraphic"
                in2="bezelMap"
                scale={bScale}
                xChannelSelector="R"
                yChannelSelector="G"
                result="dispB"
              />
              <feColorMatrix
                in="dispR"
                type="matrix"
                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="chanR"
              />
              <feColorMatrix
                in="dispG"
                type="matrix"
                values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="chanG"
              />
              <feColorMatrix
                in="dispB"
                type="matrix"
                values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                result="chanB"
              />
              <feBlend in="chanR" in2="chanG" mode="screen" result="rg" />
              <feBlend in="rg" in2="chanB" mode="screen" />
            </filter>
          </defs>
        </svg>
      )}
      <Component ref={hostRef} className={className} style={mergedStyle} {...rest}>
        {children}
      </Component>
    </>
  );
}
