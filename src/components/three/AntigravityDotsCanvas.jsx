import { useEffect, useRef } from 'react';
import { useTheme } from '../../context/ThemeContext';

/**
 * Antigravity-style interactive radial dot-to-dash particle field.
 * - Organic jittered grid (~36px desktop, ~46px <640px mobile)
 * - Smooth spring-lerped pointer focal point (figure-8 idle drift in lower-right quadrant)
 * - Faint micro-dots outside radius R; crisp radial dashes inside R with clean focal pocket
 */
export default function AntigravityDotsCanvas({ className = '' }) {
  const { isDark } = useTheme();
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let particles = [];
    const activeColors = isDark
      ? ['#8FB359', '#9AC062', '#66823A', '#E2A84B']
      : ['#4F5D2F', '#3A4620', '#8E9B6E', '#C98A2E'];

    const buildGrid = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, width < 768 ? 1.5 : 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const spacing = width < 640 ? 46 : 36;
      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;
      const next = [];

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const jitterX = (Math.random() - 0.5) * spacing * 0.48;
          const jitterY = (Math.random() - 0.5) * spacing * 0.48;
          const bx = c * spacing + jitterX;
          const by = r * spacing + jitterY;
          next.push({
            bx,
            by,
            phase: Math.random() * Math.PI * 2,
            color: activeColors[(r * cols + c) % activeColors.length],
          });
        }
      }
      particles = next;
    };

    buildGrid();

    const pointer = {
      active: false,
      targetX: width * 0.72,
      targetY: height * 0.68,
      focusX: width * 0.72,
      focusY: height * 0.68,
      lastMoveAt: 0,
    };

    const onPointerMove = (e) => {
      pointer.active = true;
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.lastMoveAt = performance.now();
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };
    const onTouchMove = (e) => {
      if (e.touches?.[0]) {
        pointer.active = true;
        pointer.targetX = e.touches[0].clientX;
        pointer.targetY = e.touches[0].clientY;
        pointer.lastMoveAt = performance.now();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });

    const resizeObserver = new ResizeObserver(buildGrid);
    resizeObserver.observe(document.documentElement);

    let rafId = 0;
    let isDisposed = false;
    let isTabActive = typeof document !== 'undefined' ? !document.hidden : true;
    const startTime = performance.now();

    const animate = () => {
      if (isDisposed || !isTabActive) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);

      const now = performance.now();
      const t = (now - startTime) * 0.001;

      // Idle figure-8 drift along lower-right quadrant on load or after inactivity
      const idleTimeout = now - pointer.lastMoveAt > 4500;
      if (!pointer.active || idleTimeout) {
        pointer.targetX = width * 0.72 + Math.sin(t * 0.42) * Math.min(130, width * 0.16);
        pointer.targetY = height * 0.66 + Math.sin(t * 0.84) * Math.min(75, height * 0.1);
      }

      pointer.focusX += (pointer.targetX - pointer.focusX) * 0.1;
      pointer.focusY += (pointer.targetY - pointer.focusY) * 0.1;

      ctx.clearRect(0, 0, width, height);

      const influenceR = width < 640 ? 200 : 320;
      const pocketR = width < 640 ? 52 : 70;
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const driftX = reducedMotion ? 0 : Math.sin(t * 0.55 + p.phase) * 2.5;
        const driftY = reducedMotion ? 0 : Math.cos(t * 0.48 + p.phase) * 2.5;
        const px = p.bx + driftX;
        const py = p.by + driftY;

        const dx = px - pointer.focusX;
        const dy = py - pointer.focusY;
        const dist = Math.hypot(dx, dy);

        if (dist >= influenceR || dist < 0.001) {
          // Outside R: faint micro-dots (softened ~55% for crisp hero typography contrast)
          ctx.beginPath();
          ctx.arc(px, py, 1.05, 0, Math.PI * 2);
          ctx.fillStyle = isDarkRef.current ? '#A5AE98' : '#5C6152';
          ctx.globalAlpha = isDarkRef.current ? 0.11 : 0.07;
          ctx.fill();
          continue;
        }

        const norm = 1 - dist / influenceR; // 0 at outer edge -> 1 at center
        // Repel gently outward from immediate center (d < pocketR)
        const repel = dist < pocketR ? ((pocketR - dist) / pocketR) * 24 : 0;
        const angle = Math.atan2(dy, dx);
        const rx = px + Math.cos(angle) * repel;
        const ry = py + Math.sin(angle) * repel;

        // Bell-curve dash length peaking 8-12px in the active ring, tapering to dots at edges
        const ringProfile = Math.sin(norm * Math.PI);
        const maxDashLen = width < 640 ? 9.5 : 12;
        const dashLen = 1.6 + ringProfile * maxDashLen;

        if (dashLen < 2.2) {
          ctx.beginPath();
          ctx.arc(rx, ry, 1.15, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = 0.1 + norm * 0.12;
          ctx.fill();
        } else {
          const half = dashLen * 0.5;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          ctx.beginPath();
          ctx.moveTo(rx - cos * half, ry - sin * half);
          ctx.lineTo(rx + cos * half, ry + sin * half);
          ctx.strokeStyle = p.color;
          ctx.lineCap = 'round';
          ctx.lineWidth = 1.4 + ringProfile * 0.85;
          ctx.globalAlpha = 0.11 + ringProfile * 0.25;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };

    const handleVisibility = () => {
      isTabActive = !document.hidden;
      if (isTabActive && !rafId && !isDisposed) animate();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    animate();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('touchmove', onTouchMove);
      resizeObserver.disconnect();
    };
  }, [isDark]);

  return (
    <canvas
      ref={canvasRef}
      className={`fixed inset-0 pointer-events-none z-0 block w-full h-full ${className}`}
      aria-hidden="true"
    />
  );
}
