import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { detectChromiumRefract, generateRoundedRectBezelMap } from '../ui/LiquidGlassSurface';
import { renderNavTabIcon } from './NavMicroIcons';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * iOS 26 Liquid Glass Sliding Bottom Tab Bar.
 * Features:
 *   - Clear high-gloss capsule dock floating above the safe-area inset
 *   - Single elastic liquid-glass lens indicator with rAF spring-damper physics
 *   - Live thumb-scrub pointer drag gesture with velocity stretch & chromatic edge dispersion
 *   - Custom 24x24 inline SVG micro-icons with vibrant accent activation animation
 */
export default function BottomNavDock({ tabs = [], activeTab, onSelectTab }) {
  const dockRef = useRef(null);
  const trackRef = useRef(null);
  const lensRef = useRef(null);
  const prismRef = useRef(null);
  const iconRefs = useRef([]);
  const labelRefs = useRef([]);

  const rawId = useId();
  const safeId = useMemo(() => rawId.replace(/[^a-zA-Z0-9_-]/g, ''), [rawId]);
  const dockFilterId = `lg-dock-bezel-${safeId}`;
  const lensFilterId = `lg-lens-disp-${safeId}`;

  const [isChromium] = useState(() => detectChromiumRefract());
  const [dockMapUrl, setDockMapUrl] = useState('');
  const [lensMapUrl, setLensMapUrl] = useState('');
  const [pulseKey, setPulseKey] = useState(0);
  const [previewIdx, setPreviewIdx] = useState(() =>
    Math.max(0, tabs.findIndex((t) => t.id === activeTab))
  );

  const count = Math.max(1, tabs.length);
  const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === activeTab));

  // Physics state stored strictly in refs for locked 60fps direct DOM updates
  const physRef = useRef({
    x: 0,
    vx: 0,
    targetX: 0,
    slotW: 72,
    dragging: false,
    pointerId: null,
    startClientX: 0,
    lastClientX: 0,
    lastTime: 0,
    dragVelocity: 0,
    moved: false,
    initialized: false,
    hoverIdx: activeIdx,
    lensScale: 1,
    prismOpacity: 0,
    rafId: 0,
  });

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;
  const onSelectTabRef = useRef(onSelectTab);
  onSelectTabRef.current = onSelectTab;

  const paintFrame = useCallback(
    (x, stretchX, scaleY, prismOp, activeCenterIdx) => {
      const lensEl = lensRef.current;
      const prismEl = prismRef.current;
      const p = physRef.current;

      if (lensEl) {
        lensEl.style.width = `${p.slotW}px`;
        lensEl.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) scaleX(${stretchX.toFixed(
          3
        )}) scaleY(${scaleY.toFixed(3)})`;
      }
      if (prismEl) {
        prismEl.style.opacity = prismOp.toFixed(3);
      }

      // Gently magnify icons directly under the liquid-glass lens while dragging/sliding
      const lensCenter = x + p.slotW / 2;
      for (let i = 0; i < tabsRef.current.length; i += 1) {
        const iconEl = iconRefs.current[i];
        const labelEl = labelRefs.current[i];
        const slotCenter = (i + 0.5) * p.slotW;
        const distRatio = clamp(Math.abs(lensCenter - slotCenter) / Math.max(1, p.slotW), 0, 1);
        const proximity = 1 - distRatio;
        const mag = p.dragging ? 1 + proximity * 0.14 : i === activeCenterIdx ? 1.03 : 1;
        if (iconEl) {
          iconEl.style.transform = `scale(${mag.toFixed(3)})`;
        }
        if (labelEl) {
          labelEl.style.transform = p.dragging
            ? `translateY(${(-proximity * 1).toFixed(2)}px)`
            : 'translateY(0px)';
        }
      }
    },
    []
  );

  const runSpring = useCallback(() => {
    const p = physRef.current;
    if (p.rafId) return;

    const tick = () => {
      const reduce = prefersReducedMotion();
      const stiffness = 0.22;
      const damping = 0.72;

      if (p.dragging) {
        // Elastic velocity stretch while thumb-scrubbing
        const rawStretch = clamp(Math.abs(p.dragVelocity) * 0.00024, 0, 0.14);
        const targetPrism = clamp(0.48 + Math.abs(p.dragVelocity) * 0.0005, 0.45, 0.96);
        p.dragVelocity *= 0.78;
        p.prismOpacity += (targetPrism - p.prismOpacity) * 0.28;
        p.lensScale += (1.06 - p.lensScale) * 0.25;
        paintFrame(
          p.x,
          p.lensScale + rawStretch,
          p.lensScale - rawStretch * 0.25,
          p.prismOpacity,
          p.hoverIdx
        );
        p.rafId = requestAnimationFrame(tick);
        return;
      }

      if (reduce) {
        p.x = p.targetX;
        p.vx = 0;
        p.prismOpacity = 0;
        p.lensScale = 1;
        paintFrame(p.x, 1, 1, 0, activeIdxRef.current);
        p.rafId = 0;
        return;
      }

      // Spring-damper toward target tab slot
      const dx = p.targetX - p.x;
      p.vx = p.vx * damping + dx * stiffness;
      p.x += p.vx;

      const speed = Math.abs(p.vx);
      const stretch = clamp(speed * 0.0085, 0, 0.13);
      const lift = clamp(speed * 0.0045, 0, 0.055);
      const targetPrism = clamp(speed * 0.085, 0, 0.95);
      p.prismOpacity += (targetPrism - p.prismOpacity) * 0.26;

      if (Math.abs(dx) < 0.22 && speed < 0.12 && p.prismOpacity < 0.015) {
        p.x = p.targetX;
        p.vx = 0;
        p.prismOpacity = 0;
        p.lensScale = 1;
        paintFrame(p.x, 1, 1, 0, activeIdxRef.current);
        p.rafId = 0;
        return;
      }

      paintFrame(p.x, 1 + stretch, 1 + lift, p.prismOpacity, activeIdxRef.current);
      p.rafId = requestAnimationFrame(tick);
    };

    p.rafId = requestAnimationFrame(tick);
  }, [paintFrame]);

  // Measure track slot width & rebuild per-element Chromium SDF bezel maps on resize
  useEffect(() => {
    const trackEl = trackRef.current;
    const dockEl = dockRef.current;
    if (!trackEl || !dockEl) return undefined;

    let mapTimer = null;
    let lastDockSig = '';
    let lastLensSig = '';

    const measure = () => {
      const rect = trackEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const slotW = rect.width / Math.max(1, tabsRef.current.length);
      const p = physRef.current;
      p.slotW = slotW;
      p.targetX = activeIdxRef.current * slotW;
      if (!p.initialized) {
        p.x = p.targetX;
        p.initialized = true;
      } else if (!p.dragging && !p.rafId) {
        p.x = p.targetX;
      }
      if (!p.dragging) {
        paintFrame(p.x, 1, 1, p.prismOpacity, activeIdxRef.current);
      }

      if (isChromium) {
        const dRect = dockEl.getBoundingClientRect();
        const dw = Math.round(dRect.width);
        const dh = Math.round(dRect.height);
        const dSig = `${dw}x${dh}`;
        if (dw > 20 && dh > 20 && dSig !== lastDockSig) {
          lastDockSig = dSig;
          const url = generateRoundedRectBezelMap(dw, dh, dh / 2, 18);
          if (url) setDockMapUrl(url);
        }
        const lw = Math.round(slotW);
        const lh = Math.round(rect.height);
        const lSig = `${lw}x${lh}`;
        if (lw > 20 && lh > 20 && lSig !== lastLensSig) {
          lastLensSig = lSig;
          const url = generateRoundedRectBezelMap(lw, lh, lh / 2, 16);
          if (url) setLensMapUrl(url);
        }
      }
    };

    measure();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (mapTimer) clearTimeout(mapTimer);
            mapTimer = setTimeout(measure, 60);
          })
        : null;
    ro?.observe(dockEl);

    return () => {
      if (mapTimer) clearTimeout(mapTimer);
      ro?.disconnect();
    };
  }, [isChromium, count, paintFrame]);

  // Animate spring whenever activeTab changes from outside or tap
  useEffect(() => {
    const p = physRef.current;
    p.targetX = activeIdx * p.slotW;
    p.hoverIdx = activeIdx;
    setPreviewIdx(activeIdx);
    setPulseKey((k) => k + 1);
    if (!p.dragging) {
      runSpring();
    }
  }, [activeIdx, count, runSpring]);

  useEffect(() => {
    const p = physRef.current;
    return () => {
      if (p.rafId) {
        cancelAnimationFrame(p.rafId);
        p.rafId = 0;
      }
    };
  }, []);

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const trackEl = trackRef.current;
    if (!trackEl) return;
    const p = physRef.current;
    p.dragging = true;
    p.pointerId = e.pointerId;
    p.startClientX = e.clientX;
    p.lastClientX = e.clientX;
    p.lastTime = performance.now();
    p.dragVelocity = 0;
    p.moved = false;

    try {
      trackEl.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }
    runSpring();
  };

  const handlePointerMove = (e) => {
    const p = physRef.current;
    if (!p.dragging || p.pointerId !== e.pointerId) return;
    const trackEl = trackRef.current;
    if (!trackEl) return;

    const deltaFromStart = Math.abs(e.clientX - p.startClientX);
    if (deltaFromStart > 5) {
      p.moved = true;
    }

    if (!p.moved) return;

    const rect = trackEl.getBoundingClientRect();
    const maxOffset = Math.max(0, rect.width - p.slotW);
    const localX = e.clientX - rect.left - p.slotW / 2;
    // Slight rubber-band overscroll at both dock edges
    const clampedX =
      localX < 0
        ? localX * 0.22
        : localX > maxOffset
        ? maxOffset + (localX - maxOffset) * 0.22
        : localX;

    const now = performance.now();
    const dt = Math.max(8, now - p.lastTime);
    p.dragVelocity = ((e.clientX - p.lastClientX) / dt) * 1000;
    p.lastClientX = e.clientX;
    p.lastTime = now;
    p.x = clampedX;

    const centerX = clamp(clampedX + p.slotW / 2, 0, rect.width - 1);
    const nextHover = clamp(Math.floor(centerX / p.slotW), 0, tabsRef.current.length - 1);
    if (nextHover !== p.hoverIdx) {
      p.hoverIdx = nextHover;
      setPreviewIdx(nextHover);
    }
  };

  const finishDrag = (e, cancelled = false) => {
    const p = physRef.current;
    if (!p.dragging || (e && p.pointerId !== null && p.pointerId !== e.pointerId)) return;

    const trackEl = trackRef.current;
    if (trackEl && p.pointerId !== null) {
      try {
        trackEl.releasePointerCapture?.(p.pointerId);
      } catch {
        // Ignore if already released
      }
    }

    const wasMoved = p.moved;
    let chosenIdx = activeIdxRef.current;

    if (!cancelled && trackEl) {
      const rect = trackEl.getBoundingClientRect();
      if (wasMoved) {
        const centerX = clamp(p.x + p.slotW / 2, 0, rect.width - 1);
        chosenIdx = clamp(Math.floor(centerX / p.slotW), 0, tabsRef.current.length - 1);
      } else if (e) {
        const relX = clamp(e.clientX - rect.left, 0, rect.width - 1);
        chosenIdx = clamp(Math.floor(relX / p.slotW), 0, tabsRef.current.length - 1);
      }
    }

    p.dragging = false;
    p.pointerId = null;
    p.moved = false;
    p.dragVelocity = 0;
    p.targetX = chosenIdx * p.slotW;
    p.hoverIdx = chosenIdx;
    setPreviewIdx(chosenIdx);

    const targetTab = tabsRef.current[chosenIdx];
    if (targetTab && !cancelled && targetTab.id !== activeTab) {
      onSelectTabRef.current?.(targetTab.id);
    }
    runSpring();
  };

  if (typeof document === 'undefined') return null;

  const useDockSvg = isChromium && Boolean(dockMapUrl);
  const useLensSvg = isChromium && Boolean(lensMapUrl);

  return createPortal(
    <>
      {(useDockSvg || useLensSvg) && (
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
            {useDockSvg && (
              <filter
                id={dockFilterId}
                colorInterpolationFilters="sRGB"
                x="0%"
                y="0%"
                width="100%"
                height="100%"
              >
                <feImage
                  href={dockMapUrl}
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="none"
                  result="dMap"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="dMap"
                  scale="26"
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            )}
            {useLensSvg && (
              <filter
                id={lensFilterId}
                colorInterpolationFilters="sRGB"
                x="0%"
                y="0%"
                width="100%"
                height="100%"
              >
                <feImage
                  href={lensMapUrl}
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="none"
                  result="lMap"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="lMap"
                  scale="22"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="gDisp"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="lMap"
                  scale="25"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="rDisp"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="lMap"
                  scale="19"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="bDisp"
                />
                <feColorMatrix
                  in="rDisp"
                  type="matrix"
                  values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="rC"
                />
                <feColorMatrix
                  in="gDisp"
                  type="matrix"
                  values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="gC"
                />
                <feColorMatrix
                  in="bDisp"
                  type="matrix"
                  values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                  result="bC"
                />
                <feBlend in="rC" in2="gC" mode="screen" result="rgC" />
                <feBlend in="rgC" in2="bC" mode="screen" />
              </filter>
            )}
          </defs>
        </svg>
      )}

      <nav
        ref={dockRef}
        aria-label="Mobile Navigation"
        style={{
          position: 'fixed',
          left: 12,
          right: 12,
          bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
          zIndex: 60,
          ...(useDockSvg
            ? {
                backdropFilter: `url(#${dockFilterId}) blur(8px) saturate(200%) brightness(1.04)`,
              }
            : {}),
        }}
        className="dock-ios26-shell lg-lens md:hidden mx-auto max-w-md rounded-full p-1.5 select-none touch-none"
      >
        <div
          ref={trackRef}
          role="tablist"
          aria-label="App Tabs"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
          className="relative grid items-center"
          style={{
            gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
          }}
        >
          {/* Single Floating Elastic Liquid-Glass Lens Indicator */}
          <div
            ref={lensRef}
            aria-hidden="true"
            data-testid="dock-lens-indicator"
            style={{
              width: `${100 / count}%`,
              ...(useLensSvg
                ? {
                    backdropFilter: `url(#${lensFilterId}) blur(2.5px) saturate(215%) brightness(1.08)`,
                  }
                : {}),
            }}
            className="dock-lens-indicator pointer-events-none absolute top-0 bottom-0 left-0 rounded-full will-change-transform"
          >
            {/* Prismatic cyan/amber edge dispersion overlay (intensifies while sliding/scrubbing) */}
            <span
              ref={prismRef}
              style={{ opacity: 0 }}
              className="dock-lens-prism pointer-events-none absolute inset-0 rounded-full"
            />
          </div>

          {tabs.map((tab, idx) => {
            const isActive = tab.id === activeTab;
            const isHighlighted = idx === previewIdx;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-tour={tab.tourId || undefined}
                onClick={(e) => {
                  // Prevent double-firing when pointerUp already handled the tap; keep keyboard Enter/Space working
                  if (e.detail === 0) {
                    onSelectTab?.(tab.id);
                  }
                }}
                className={`relative z-10 min-h-[52px] flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A26]/60 ${
                  isHighlighted
                    ? 'text-[#14190E] dark:text-[#F8F4EC] font-semibold'
                    : 'text-[#3D4336] dark:text-[#C5CCC0] font-medium'
                }`}
              >
                <span
                  ref={(el) => {
                    iconRefs.current[idx] = el;
                  }}
                  className="inline-flex items-center justify-center will-change-transform transition-transform duration-150"
                >
                  {renderNavTabIcon(tab.id, isActive, pulseKey, 22)}
                </span>
                <span
                  ref={(el) => {
                    labelRefs.current[idx] = el;
                  }}
                  className="dock-tab-label text-[11px] leading-tight tracking-[-0.01em] truncate max-w-full"
                >
                  {tab.mobileLabel || tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>,
    document.body
  );
}
