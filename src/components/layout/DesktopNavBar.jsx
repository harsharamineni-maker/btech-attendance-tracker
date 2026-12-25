import { useCallback, useEffect, useRef, useState } from 'react';
import { renderNavTabIcon } from './NavMicroIcons';

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Unified Desktop Sliding Liquid Glass Navigation Capsule.
 * Matches the mobile bottom dock with:
 *   - GPU-accelerated elastic translate3d indicator (rAF spring-damper)
 *   - Subtle prismatic rim shimmer while gliding between tabs
 *   - Shared 24x24 custom spring-animated accent micro-icons (#FF5A26)
 */
export default function DesktopNavBar({ tabs = [], activeTab, onSelectTab }) {
  const trackRef = useRef(null);
  const btnRefs = useRef([]);
  const lensRef = useRef(null);
  const prismRef = useRef(null);

  const [pulseKey, setPulseKey] = useState(0);
  const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === activeTab));

  const physRef = useRef({
    x: 0,
    w: 96,
    vx: 0,
    targetX: 0,
    targetW: 96,
    initialized: false,
    prismOpacity: 0,
    rafId: 0,
  });

  const paintLens = useCallback((x, w, stretchX, scaleY, prismOp) => {
    const lensEl = lensRef.current;
    const prismEl = prismRef.current;
    if (lensEl) {
      lensEl.style.width = `${Math.max(40, w).toFixed(2)}px`;
      lensEl.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) scaleX(${stretchX.toFixed(
        3
      )}) scaleY(${scaleY.toFixed(3)})`;
    }
    if (prismEl) {
      prismEl.style.opacity = prismOp.toFixed(3);
    }
  }, []);

  const runSpring = useCallback(() => {
    const p = physRef.current;
    if (p.rafId) return;

    const tick = () => {
      if (prefersReducedMotion()) {
        p.x = p.targetX;
        p.w = p.targetW;
        p.vx = 0;
        p.prismOpacity = 0;
        paintLens(p.x, p.w, 1, 1, 0);
        p.rafId = 0;
        return;
      }

      const dx = p.targetX - p.x;
      const dw = p.targetW - p.w;
      p.vx = p.vx * 0.72 + dx * 0.24;
      p.x += p.vx;
      p.w += dw * 0.28;

      const speed = Math.abs(p.vx);
      const stretch = Math.min(0.08, speed * 0.0045);
      const lift = Math.min(0.035, speed * 0.0022);
      const targetPrism = Math.min(0.85, speed * 0.06);
      p.prismOpacity += (targetPrism - p.prismOpacity) * 0.28;

      if (
        Math.abs(dx) < 0.2 &&
        Math.abs(dw) < 0.25 &&
        speed < 0.12 &&
        p.prismOpacity < 0.015
      ) {
        p.x = p.targetX;
        p.w = p.targetW;
        p.vx = 0;
        p.prismOpacity = 0;
        paintLens(p.x, p.w, 1, 1, 0);
        p.rafId = 0;
        return;
      }

      paintLens(p.x, p.w, 1 + stretch, 1 + lift, p.prismOpacity);
      p.rafId = requestAnimationFrame(tick);
    };

    p.rafId = requestAnimationFrame(tick);
  }, [paintLens]);

  const measureActive = useCallback(
    (snap = false) => {
      const btn = btnRefs.current[activeIdx];
      const track = trackRef.current;
      if (!btn || !track) return;
      const tRect = track.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      if (tRect.width <= 0 || bRect.width <= 0) return;

      const nextX = bRect.left - tRect.left - track.clientLeft;
      const nextW = bRect.width;
      const p = physRef.current;
      p.targetX = nextX;
      p.targetW = nextW;

      if (!p.initialized || snap) {
        p.x = nextX;
        p.w = nextW;
        p.vx = 0;
        p.prismOpacity = 0;
        p.initialized = true;
        paintLens(nextX, nextW, 1, 1, 0);
        return;
      }
      runSpring();
    },
    [activeIdx, paintLens, runSpring]
  );

  useEffect(() => {
    setPulseKey((k) => k + 1);
    measureActive(false);
  }, [activeIdx, tabs.length, measureActive]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => measureActive(true));
    ro.observe(track);
    return () => ro.disconnect();
  }, [measureActive]);

  useEffect(() => {
    const p = physRef.current;
    return () => {
      if (p.rafId) {
        cancelAnimationFrame(p.rafId);
        p.rafId = 0;
      }
    };
  }, []);

  return (
    <nav
      ref={trackRef}
      aria-label="Desktop Navigation"
      className="desktop-nav-track relative flex items-center gap-0.5 p-1 rounded-full shrink-0"
    >
      {/* Elastic sliding Liquid Glass capsule indicator */}
      <div
        ref={lensRef}
        aria-hidden="true"
        data-testid="desktop-nav-lens"
        className="dock-lens-indicator pointer-events-none absolute top-1 bottom-1 left-0 rounded-full will-change-transform"
      >
        <span
          ref={prismRef}
          style={{ opacity: 0 }}
          className="dock-lens-prism pointer-events-none absolute inset-0 rounded-full"
        />
      </div>

      {tabs.map((tab, idx) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            data-tour={tab.tourId || undefined}
            onClick={() => onSelectTab?.(tab.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`relative z-10 inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24]/55 dark:focus-visible:ring-[#8FB359]/60 ${
              isActive
                ? 'text-[#14190E] dark:text-[#F8F4EC] font-semibold'
                : 'text-[#3B4234] dark:text-[#C5CCC0] hover:text-[#14190E] dark:hover:text-[#F8F4EC] font-medium'
            }`}
          >
            <span className="inline-flex items-center justify-center shrink-0">
              {renderNavTabIcon(tab.id, isActive, pulseKey, 16)}
            </span>
            <span className="dock-tab-label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
