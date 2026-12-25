import { useRef } from 'react';

/**
 * Calm tactile matte card container with subtle desktop pointer-tracked specular rim.
 * Zero 3D wobble or glare flash — honors DESIGN.md and prefers-reduced-motion.
 */
export default function TiltCard({
  children,
  className = '',
  ...rest
}) {
  const cardRef = useRef(null);
  const rafRef = useRef(0);

  const handlePointerMove = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const el = cardRef.current;
    if (!el || rafRef.current) return;
    const { clientX, clientY } = e;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${(((clientX - rect.left) / Math.max(1, rect.width)) * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(((clientY - rect.top) / Math.max(1, rect.height)) * 100).toFixed(1)}%`);
      el.style.setProperty('--glow-o', '1');
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    cardRef.current?.style.setProperty('--glow-o', '0');
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      {...rest}
      className={`relative glass-liquid-card bunkly-card-glow rounded-[20px] ${className}`}
    >
      <div className="relative z-10">{children}</div>
    </div>
  );
}
