import { useEffect, useRef } from 'react';

/**
 * Antigravity-style cursor-following organic dot constellation in Olive Green,
 * Muted Sage, and Warm Ochre over the Warm Beige Sign-In canvas.
 */
export default function AntigravityDotsCanvas({ className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = canvas.parentElement?.clientWidth || window.innerWidth;
    let height = canvas.parentElement?.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = canvas.parentElement?.clientWidth || window.innerWidth;
      height = canvas.parentElement?.clientHeight || window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const colors = ['#4F5D2F', '#8E9B6E', '#C98A2E', '#3A4620'];
    const isNarrowMobile = width < 640;
    // Lighter grid spacing (~44–48px equivalent) on mobile for smooth 60fps battery-friendly motion
    const spacing = isNarrowMobile ? 46 : 40;
    const dotCount = isNarrowMobile
      ? Math.min(36, Math.max(20, Math.floor((width * height) / (spacing * spacing * 3))))
      : Math.min(90, Math.max(48, Math.floor((width * height) / 15000)));
    const dots = Array.from({ length: dotCount }, (_, i) => {
      const bx = Math.random() * width;
      const by = Math.random() * height;
      return {
        x: bx,
        y: by,
        bx,
        by,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        r: 1.6 + (i % 4) * 0.65,
        color: colors[i % colors.length],
        phase: Math.random() * Math.PI * 2,
      };
    });

    const pointer = { x: width / 2, y: height / 2, active: false };
    const onPointerMove = (e) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    const resizeObserver = new ResizeObserver(resize);
    if (canvas.parentElement) resizeObserver.observe(canvas.parentElement);

    let rafId = 0;
    let tick = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      tick += 0.016;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < dots.length; i += 1) {
        const d = dots[i];
        d.bx += d.vx;
        d.by += d.vy;
        if (d.bx < 0 || d.bx > width) d.vx *= -1;
        if (d.by < 0 || d.by > height) d.vy *= -1;

        const driftX = d.bx + Math.sin(tick + d.phase) * 8;
        const driftY = d.by + Math.cos(tick * 0.8 + d.phase) * 8;

        let targetX = driftX;
        let targetY = driftY;

        if (pointer.active) {
          const dx = pointer.x - driftX;
          const dy = pointer.y - driftY;
          const dist = Math.hypot(dx, dy);
          if (dist < 170 && dist > 1) {
            const pull = (1 - dist / 170) * 28;
            targetX += (dx / dist) * pull;
            targetY += (dy / dist) * pull;
          }
        }

        d.x += (targetX - d.x) * 0.08;
        d.y += (targetY - d.y) * 0.08;

        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = d.color;
        ctx.globalAlpha = 0.48;
        ctx.fill();

        if (pointer.active) {
          const cdist = Math.hypot(pointer.x - d.x, pointer.y - d.y);
          if (cdist < 145) {
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = '#4F5D2F';
            ctx.globalAlpha = (1 - cdist / 145) * 0.22;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      resizeObserver.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none block w-full h-full ${className}`}
      aria-hidden="true"
    />
  );
}
