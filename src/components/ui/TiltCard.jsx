import { useEffect, useRef, useState } from 'react';

/**
 * Zero-Re-Render Physical 3D Liquid Glass Perspective Card.
 * - Desktop pointer devices: updates CSS variables (--rx, --ry, --mx, --my, --ty, --sc, --glare)
 *   directly on the DOM ref inside requestAnimationFrame (zero React re-renders).
 * - Touch devices: disables pointer listeners completely and uses crisp tactile tap feedback.
 */
export default function TiltCard({
  children,
  className = '',
  maxTilt = 5,
  ...rest
}) {
  const cardRef = useRef(null);
  const rafRef = useRef(0);
  const pendingRef = useRef(null);

  const [canHoverTilt, setCanHoverTilt] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setCanHoverTilt(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || !canHoverTilt) return undefined;

    const applyVars = (rx, ry, mx, my, ty, sc, glare) => {
      el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      el.style.setProperty('--mx', `${mx.toFixed(1)}%`);
      el.style.setProperty('--my', `${my.toFixed(1)}%`);
      el.style.setProperty('--gx', `${mx.toFixed(1)}%`);
      el.style.setProperty('--gy', `${my.toFixed(1)}%`);
      el.style.setProperty('--ty', `${ty}px`);
      el.style.setProperty('--sc', `${sc}`);
      el.style.setProperty('--glare', `${glare}`);
    };

    const flush = () => {
      rafRef.current = 0;
      const p = pendingRef.current;
      if (!p) return;
      applyVars(p.rx, p.ry, p.mx, p.my, p.ty, p.sc, p.glare);
    };

    const handlePointerMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / Math.max(1, rect.width);
      const py = (e.clientY - rect.top) / Math.max(1, rect.height);
      pendingRef.current = {
        rx: -(py - 0.5) * 2 * maxTilt,
        ry: (px - 0.5) * 2 * maxTilt,
        mx: px * 100,
        my: py * 100,
        ty: -3,
        sc: 1.012,
        glare: 1,
      };
      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(flush);
      }
    };

    const handlePointerLeave = () => {
      pendingRef.current = { rx: 0, ry: 0, mx: 50, my: 50, ty: 0, sc: 1, glare: 0 };
      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(flush);
      }
    };

    el.addEventListener('pointermove', handlePointerMove, { passive: true });
    el.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      el.removeEventListener('pointermove', handlePointerMove);
      el.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [canHoverTilt, maxTilt]);

  return (
    <div
      ref={cardRef}
      {...rest}
      style={
        canHoverTilt
          ? {
              transform:
                'perspective(1100px) translate3d(0, var(--ty, 0px), 0) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)) scale(var(--sc, 1))',
              transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 200ms ease',
            }
          : undefined
      }
      className={`relative glass-liquid-card rounded-[26px] ${
        !canHoverTilt ? 'active:scale-[0.985] transition-transform duration-150' : ''
      } ${className}`}
    >
      {canHoverTilt && (
        <>
          <div
            className="pointer-events-none z-0 absolute inset-0 rounded-[inherit] transition-opacity duration-200"
            style={{
              opacity: 'calc(var(--glare, 0) * 0.8)',
              background:
                'radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), rgba(255, 255, 255, 0.78), rgba(250, 244, 230, 0.24) 38%, transparent 68%)',
            }}
          />
          <div
            className="pointer-events-none z-0 absolute inset-0 rounded-[inherit] transition-opacity duration-200"
            style={{
              opacity: 'calc(var(--glare, 0) * 0.92)',
              padding: '1.5px',
              background:
                'radial-gradient(210px circle at var(--mx, 50%) var(--my, 50%), rgba(255, 255, 255, 1), rgba(63, 79, 36, 0.28) 46%, transparent 74%)',
              WebkitMask:
                'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
              WebkitMaskComposite: 'xor',
              maskComposite: 'exclude',
            }}
          />
        </>
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
