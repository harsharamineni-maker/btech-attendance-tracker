import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { detectChromiumRefract } from './LiquidGlassSurface';

const TOTAL_MS = 650;
const STAGE1_END = 0.42; // 0% -> 42%: glide to center, eclipse ring forms
const STAGE2_END = 0.58; // 42% -> 58%: ~104ms eclipse hold + theme swap at 50%
const SWITCH_AT = 0.50;

const SIZES = {
  compact: {
    w: 64,
    h: 34,
    knob: 28,
    pad: 3,
    icon: 16,
    ghost: 13,
  },
  large: {
    w: 112,
    h: 56,
    knob: 46,
    pad: 5,
    icon: 26,
    ghost: 20,
  },
};

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutBack(t) {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function buildKnobBezelMap(sizePx) {
  if (typeof document === 'undefined') return '';
  const d = Math.max(24, Math.min(64, Math.round(sizePx)));
  const canvas = document.createElement('canvas');
  canvas.width = d;
  canvas.height = d;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(d, d);
  const data = img.data;
  const half = d / 2;
  const r = half;
  const bezel = half * 0.46;

  for (let y = 0; y < d; y += 1) {
    const py = y + 0.5 - half;
    for (let x = 0; x < d; x += 1) {
      const px = x + 0.5 - half;
      const dist = Math.hypot(px, py);
      const depth = r - dist;
      const idx = (y * d + x) * 4;
      if (depth >= bezel || dist < 0.001) {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
        continue;
      }
      const nx = px / dist;
      const ny = py / dist;
      const t = clamp01(1 - depth / bezel);
      const mag = Math.pow(Math.sin(t * Math.PI * 0.5), 1.4);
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

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const SUN_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * Liquid Glass Solar-Eclipse Dark/Light Theme Toggle.
 * Synchronized 3-stage (~650ms) morph:
 *   Stage 1 (0% -> 42%): Knob glides to center, icon contracts into glowing solar eclipse ring.
 *   Stage 2 (42% -> 58%): Brief eclipse corona hold (~104ms); swaps global theme cleanly at midpoint.
 *   Stage 3 (58% -> 100%): Knob springs to opposite end; ring blooms into crisp Sun or crescent Moon.
 */
export default function EclipseThemeToggle({
  isDark = false,
  onToggle,
  size = 'compact',
  className = '',
  title,
  ariaLabel,
}) {
  const cfg = SIZES[size] || SIZES.compact;
  const travel = cfg.w - cfg.knob - cfg.pad * 2;
  const centerX = travel / 2;

  const rawId = useId();
  const safeId = useMemo(() => rawId.replace(/[^a-zA-Z0-9_-]/g, ''), [rawId]);
  const filterId = `lg-eclipse-knob-${safeId}`;
  const moonMaskId = `eclipse-moon-mask-${safeId}`;

  const [isChromium] = useState(() => detectChromiumRefract());
  const [knobMapUrl, setKnobMapUrl] = useState('');
  const [pressed, setPressed] = useState(false);

  // Visual state driven by rAF during the 650ms morph
  const [visual, setVisual] = useState(() => ({
    x: isDark ? travel : 0,
    scaleX: 1,
    scaleY: 1,
    corona: 0, // 0..1 peak at solar eclipse midpoint
    sunAmount: isDark ? 0 : 1, // 1 = full sun rays, 0 = eclipsed/moon
    moonAmount: isDark ? 1 : 0, // 1 = crescent moon, 0 = full disc/sun
    discDarkness: isDark ? 0.92 : 0, // dark lunar silhouette during eclipse
    ghostSunOpacity: isDark ? 0.55 : 0,
    ghostMoonOpacity: isDark ? 0 : 0.52,
    raySpread: isDark ? 0 : 1,
    moonRotate: isDark ? 0 : -28,
    isTransitioning: false,
  }));

  const animatingRef = useRef(false);
  const rafRef = useRef(0);
  const switchedRef = useRef(false);
  const targetDarkRef = useRef(isDark);
  const onToggleRef = useRef(onToggle);
  onToggleRef.current = onToggle;

  useEffect(() => {
    if (!isChromium) return;
    setKnobMapUrl(buildKnobBezelMap(cfg.knob));
  }, [isChromium, cfg.knob]);

  const setRestingState = useCallback(
    (darkVal) => {
      setVisual({
        x: darkVal ? travel : 0,
        scaleX: 1,
        scaleY: 1,
        corona: 0,
        sunAmount: darkVal ? 0 : 1,
        moonAmount: darkVal ? 1 : 0,
        discDarkness: darkVal ? 0.92 : 0,
        ghostSunOpacity: darkVal ? 0.58 : 0,
        ghostMoonOpacity: darkVal ? 0 : 0.54,
        raySpread: darkVal ? 0 : 1,
        moonRotate: darkVal ? 0 : -28,
        isTransitioning: false,
      });
    },
    [travel]
  );

  // Keep synced when theme changes externally (e.g. System / segmented buttons)
  useEffect(() => {
    if (animatingRef.current) return;
    targetDarkRef.current = isDark;
    setRestingState(isDark);
  }, [isDark, setRestingState]);

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      animatingRef.current = false;
    };
  }, []);

  const triggerThemeCallback = useCallback((nextDark) => {
    const fn = () => {
      onToggleRef.current?.(nextDark ? 'dark' : 'light');
    };
    if (
      typeof document !== 'undefined' &&
      typeof document.startViewTransition === 'function' &&
      !prefersReducedMotion()
    ) {
      try {
        document.startViewTransition(fn);
        return;
      } catch {
        // Fallback to direct call
      }
    }
    fn();
  }, []);

  const handleClick = useCallback(() => {
    if (animatingRef.current) return;
    const fromDark = Boolean(targetDarkRef.current);
    const toDark = !fromDark;
    targetDarkRef.current = toDark;

    if (prefersReducedMotion()) {
      setRestingState(toDark);
      onToggleRef.current?.(toDark ? 'dark' : 'light');
      return;
    }

    animatingRef.current = true;
    switchedRef.current = false;
    const startX = fromDark ? travel : 0;
    const endX = toDark ? travel : 0;
    const startedAt = performance.now();

    const step = (now) => {
      const p = clamp01((now - startedAt) / TOTAL_MS);

      // Trigger actual theme switch cleanly right at eclipse midpoint
      if (!switchedRef.current && p >= SWITCH_AT) {
        switchedRef.current = true;
        triggerThemeCallback(toDark);
      }

      let x = startX;
      let scaleX = 1;
      let scaleY = 1;
      let corona = 0;
      let sunAmount = fromDark ? 0 : 1;
      let moonAmount = fromDark ? 1 : 0;
      let discDarkness = fromDark ? 0.92 : 0;
      let raySpread = fromDark ? 0 : 1;
      let moonRotate = fromDark ? 0 : -24;
      let ghostSunOpacity = fromDark ? 0.58 : 0;
      let ghostMoonOpacity = fromDark ? 0 : 0.54;

      if (p < STAGE1_END) {
        // Stage 1: glide to center + contract into glowing eclipse ring
        const t = p / STAGE1_END;
        const e = easeInOutCubic(t);
        x = startX + (centerX - startX) * e;
        const swell = Math.sin(t * Math.PI * 0.5);
        scaleX = 1 + 0.09 * swell;
        scaleY = 1 + 0.04 * swell;
        corona = easeInOutCubic(Math.max(0, (t - 0.12) / 0.88));
        discDarkness = e * 0.96;

        if (!fromDark) {
          // Sun -> Eclipse
          sunAmount = 1 - e;
          raySpread = 1 - e;
          moonAmount = 0;
          ghostMoonOpacity = 0.54 * (1 - clamp01(t * 1.4));
          ghostSunOpacity = 0;
        } else {
          // Moon -> Eclipse
          moonAmount = 1 - e;
          moonRotate = e * 38;
          sunAmount = 0;
          raySpread = 0;
          ghostSunOpacity = 0.58 * (1 - clamp01(t * 1.4));
          ghostMoonOpacity = 0;
        }
      } else if (p < STAGE2_END) {
        // Stage 2: dramatic solar eclipse hold at exact center (~104ms)
        const t = (p - STAGE1_END) / (STAGE2_END - STAGE1_END);
        x = centerX;
        const breathe = Math.sin(t * Math.PI);
        scaleX = 1.09 + 0.025 * breathe;
        scaleY = 1.04 + 0.02 * breathe;
        corona = 1;
        discDarkness = 0.98;
        sunAmount = 0;
        moonAmount = 0;
        raySpread = 0;
        moonRotate = fromDark ? 38 : -32;
        ghostSunOpacity = 0;
        ghostMoonOpacity = 0;
      } else {
        // Stage 3: spring glide to destination + bloom into Sun or crescent Moon
        const t = (p - STAGE2_END) / (1 - STAGE2_END);
        const ePos = easeOutBack(t);
        const eMorph = easeInOutCubic(t);
        x = centerX + (endX - centerX) * ePos;
        const settle = Math.max(0, 1 - t);
        scaleX = 1 + 0.09 * settle * settle;
        scaleY = 1 + 0.04 * settle * settle;
        corona = 1 - easeInOutCubic(clamp01(t / 0.82));

        if (toDark) {
          // Eclipse -> Moon
          moonAmount = eMorph;
          moonRotate = -32 * (1 - eMorph);
          sunAmount = 0;
          raySpread = 0;
          discDarkness = 0.98 - 0.06 * eMorph;
          ghostSunOpacity = 0.58 * clamp01((t - 0.42) / 0.58);
          ghostMoonOpacity = 0;
        } else {
          // Eclipse -> Sun
          sunAmount = eMorph;
          raySpread = easeOutBack(clamp01((t - 0.08) / 0.92));
          moonAmount = 0;
          discDarkness = 0.98 * (1 - eMorph);
          ghostMoonOpacity = 0.54 * clamp01((t - 0.42) / 0.58);
          ghostSunOpacity = 0;
        }
      }

      setVisual({
        x,
        scaleX,
        scaleY,
        corona,
        sunAmount,
        moonAmount,
        discDarkness,
        ghostSunOpacity,
        ghostMoonOpacity,
        raySpread,
        moonRotate,
        isTransitioning: true,
      });

      if (p < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        animatingRef.current = false;
        setRestingState(toDark);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [travel, centerX, setRestingState, triggerThemeCallback]);

  const useSvgKnobRefract = isChromium && Boolean(knobMapUrl);
  const knobPressScaleX = pressed && !visual.isTransitioning ? 1.08 : 1;
  const knobPressScaleY = pressed && !visual.isTransitioning ? 1.03 : 1;
  const finalScaleX = visual.scaleX * knobPressScaleX;
  const finalScaleY = visual.scaleY * knobPressScaleY;

  const computedAria =
    ariaLabel || (isDark ? 'Switch to light mode' : 'Switch to dark mode');
  const computedTitle =
    title || (isDark ? 'Switch to Warm Beige (Light)' : 'Switch to Dark Moss (Dark)');

  const sunColor = '#C97B12';
  const darkSunColor = '#F4B956';
  const moonColor = '#F6F1E4';
  const coronaColor = '#FFD479';

  return (
    <>
      {useSvgKnobRefract && (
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
                href={knobMapUrl}
                x="0"
                y="0"
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                result="knobMap"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="knobMap"
                scale={size === 'large' ? 16 : 12}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>
      )}

      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={computedAria}
        title={computedTitle}
        data-tour="eclipse-theme-toggle"
        data-size={size}
        data-eclipse-phase={visual.corona > 0.35 ? 'eclipse' : isDark ? 'dark' : 'light'}
        onClick={handleClick}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        style={{ width: cfg.w, height: cfg.h, padding: cfg.pad }}
        className={`eclipse-toggle-track relative inline-flex items-center rounded-full shrink-0 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/50 dark:focus-visible:ring-[#8FB359]/60 ${className}`}
      >
        {/* Ambient eclipse bloom aura inside the pill track during midpoint */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full overflow-hidden"
        >
          <span
            style={{
              opacity: visual.corona * 0.85,
              transform: `scale(${0.65 + visual.corona * 0.45})`,
              background:
                'radial-gradient(circle at 50% 50%, rgba(255,212,121,0.55) 0%, rgba(255,146,54,0.22) 44%, rgba(255,146,54,0) 76%)',
            }}
            className="absolute inset-0 transition-none"
          />
        </span>

        {/* Ghost Sun on Left (visible when Dark, fades out during transit) */}
        <span
          aria-hidden="true"
          style={{
            left: cfg.pad,
            width: cfg.knob,
            height: cfg.knob,
            opacity: visual.ghostSunOpacity,
          }}
          className="pointer-events-none absolute inset-y-0 my-auto flex items-center justify-center transition-none"
        >
          <svg
            width={cfg.ghost}
            height={cfg.ghost}
            viewBox="0 0 24 24"
            fill="none"
            className="text-[#F2ECE0]/70"
          >
            <circle cx="12" cy="12" r="4.1" stroke="currentColor" strokeWidth="1.8" />
            {SUN_ANGLES.map((deg) => (
              <line
                key={deg}
                x1="12"
                y1="2.4"
                x2="12"
                y2="4.9"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                transform={`rotate(${deg} 12 12)`}
              />
            ))}
          </svg>
        </span>

        {/* Ghost Moon on Right (visible when Light, fades out during transit) */}
        <span
          aria-hidden="true"
          style={{
            right: cfg.pad,
            width: cfg.knob,
            height: cfg.knob,
            opacity: visual.ghostMoonOpacity,
          }}
          className="pointer-events-none absolute inset-y-0 my-auto flex items-center justify-center transition-none"
        >
          <svg
            width={cfg.ghost}
            height={cfg.ghost}
            viewBox="0 0 24 24"
            fill="none"
            className="text-[#4A5042]/70"
          >
            <path
              d="M19.5 14.3A7.5 7.5 0 0 1 9.7 4.5a7.5 7.5 0 1 0 9.8 9.8Z"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>

        {/* Convex Liquid Glass Droplet Knob */}
        <span
          aria-hidden="true"
          style={{
            width: cfg.knob,
            height: cfg.knob,
            transform: `translate3d(${visual.x}px, 0, 0) scaleX(${finalScaleX}) scaleY(${finalScaleY})`,
            ...(useSvgKnobRefract
              ? { backdropFilter: `url(#${filterId}) blur(2px) saturate(195%) brightness(1.06)` }
              : {}),
            boxShadow:
              visual.corona > 0.05
                ? `inset 0 2px 2px rgba(255,255,255,0.78), inset 0 -2px 3px rgba(255,212,121,0.34), 0 0 ${Math.round(
                    10 + visual.corona * 14
                  )}px rgba(255,204,102,${(0.35 * visual.corona).toFixed(2)}), 0 4px 12px -2px rgba(0,0,0,0.28)`
                : undefined,
          }}
          className="eclipse-toggle-knob relative z-10 inline-flex items-center justify-center rounded-full pointer-events-none will-change-transform"
        >
          {/* Animated Sun / Solar-Eclipse Ring / Crescent Moon Emblem */}
          <svg
            width={cfg.icon}
            height={cfg.icon}
            viewBox="0 0 24 24"
            fill="none"
            className="overflow-visible"
          >
            <defs>
              <radialGradient id={`${safeId}-corona`} cx="50%" cy="50%" r="50%">
                <stop offset="55%" stopColor="#FFF5D4" stopOpacity="0.98" />
                <stop offset="78%" stopColor="#FFB84D" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#FF9236" stopOpacity="0" />
              </radialGradient>
              <mask id={moonMaskId}>
                <rect x="0" y="0" width="24" height="24" fill="white" />
                <circle
                  cx={12 + visual.moonAmount * 4.35}
                  cy={12 - visual.moonAmount * 3.15}
                  r={visual.moonAmount * 6.55}
                  fill="black"
                />
              </mask>
            </defs>

            {/* Solar Eclipse Outer Corona Halo (peaks right at Stage 2 midpoint) */}
            {visual.corona > 0.01 && (
              <circle
                cx="12"
                cy="12"
                r={8.4 + visual.corona * 2.6}
                fill={`url(#${safeId}-corona)`}
                opacity={visual.corona * 0.92}
              />
            )}

            {/* 8 Sun Radial Rays (stagger outward on bloom, retract inward into eclipse) */}
            {visual.sunAmount > 0.01 && (
              <g opacity={clamp01(visual.sunAmount * 1.15)}>
                {SUN_ANGLES.map((deg, idx) => {
                  const stagger = 1 - idx * 0.035;
                  const rayLen = Math.max(0, Math.min(1.12, visual.raySpread * stagger));
                  const r1 = 7.4;
                  const r2 = r1 + 3.0 * rayLen;
                  return (
                    <line
                      key={deg}
                      x1="12"
                      y1={12 - r1}
                      x2="12"
                      y2={12 - r2}
                      stroke={isDark ? darkSunColor : sunColor}
                      strokeWidth={size === 'large' ? '1.9' : '2.1'}
                      strokeLinecap="round"
                      transform={`rotate(${deg} 12 12)`}
                    />
                  );
                })}
              </g>
            )}

            {/* Main Celestial Disc (Morphs Sun Core <-> Dark Eclipsed Disc <-> Crescent Moon) */}
            <g transform={`rotate(${visual.moonRotate} 12 12)`}>
              {/* Luminous Ring around eclipse silhouette */}
              {visual.corona > 0.02 && (
                <circle
                  cx="12"
                  cy="12"
                  r="6.2"
                  stroke={coronaColor}
                  strokeWidth={1.3 + visual.corona * 1.05}
                  opacity={visual.corona}
                  fill="none"
                />
              )}

              {/* Base core disc masked by moving lunar bite */}
              <circle
                cx="12"
                cy="12"
                r={5.1 + visual.moonAmount * 1.4 + visual.corona * 0.75}
                mask={visual.moonAmount > 0.02 ? `url(#${moonMaskId})` : undefined}
                fill={
                  visual.corona > 0.25
                    ? '#161912'
                    : visual.moonAmount > 0.35
                    ? moonColor
                    : sunColor
                }
              />

              {/* Smooth inner golden highlight during eclipse peak so dark disc looks dimensional */}
              {visual.discDarkness > 0.25 && visual.moonAmount < 0.2 && (
                <circle
                  cx="12"
                  cy="12"
                  r="5.6"
                  fill="#0D100B"
                  opacity={clamp01(visual.corona * 1.1)}
                />
              )}
            </g>
          </svg>
        </span>
      </button>
    </>
  );
}
