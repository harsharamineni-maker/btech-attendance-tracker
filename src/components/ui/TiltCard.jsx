import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

/**
 * Tactile 3D perspective tilt card with layered Z-depth and warm sunlit specular sheen.
 * Automatically disables pointer-tilt on touch devices for crisp mobile taps.
 */
export default function TiltCard({
  children,
  className = '',
  maxTilt = 5.5,
  pulseKey = null,
}) {
  const cardRef = useRef(null);
  const [canHoverTilt, setCanHoverTilt] = useState(true);
  const [tilt, setTilt] = useState({
    rotateX: 0,
    rotateY: 0,
    sheenX: 50,
    sheenY: 50,
    active: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setCanHoverTilt(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const handleMouseMove = (e) => {
    if (!canHoverTilt) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    const rotateY = (px - 0.5) * 2 * maxTilt;
    const rotateX = -(py - 0.5) * 2 * maxTilt;
    setTilt({
      rotateX,
      rotateY,
      sheenX: px * 100,
      sheenY: py * 100,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    if (!canHoverTilt) return;
    setTilt({ rotateX: 0, rotateY: 0, sheenX: 50, sheenY: 50, active: false });
  };

  return (
    <motion.div
      ref={cardRef}
      key={pulseKey}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={
        canHoverTilt
          ? {
              transformPerspective: 1000,
              transformStyle: 'preserve-3d',
            }
          : undefined
      }
      animate={
        canHoverTilt
          ? {
              rotateX: tilt.rotateX,
              rotateY: tilt.rotateY,
              scale: tilt.active ? 1.016 : 1,
            }
          : undefined
      }
      transition={{ type: 'spring', stiffness: 300, damping: 22, mass: 0.55 }}
      className={`relative editorial-card rounded-2xl transition-all duration-200 ${
        !canHoverTilt ? 'active:scale-[0.99]' : ''
      } ${
        tilt.active
          ? 'shadow-[0_26px_52px_-16px_rgba(58,70,32,0.22),0_4px_14px_-2px_rgba(58,70,32,0.08)] border-[#CFC2AA]'
          : ''
      } ${className}`}
    >
      {/* Warm sunlit radial glare tracking the cursor on desktop */}
      {canHoverTilt && (
        <div
          className="pointer-events-none absolute inset-0 rounded-2xl transition-opacity duration-300"
          style={{
            opacity: tilt.active ? 0.65 : 0,
            background: `radial-gradient(circle at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(255, 253, 246, 0.85), rgba(228, 218, 199, 0.2) 38%, transparent 65%)`,
          }}
        />
      )}
      <div
        className="relative z-10 transition-transform duration-200"
        style={
          canHoverTilt
            ? {
                transform: tilt.active ? 'translateZ(14px)' : 'translateZ(0px)',
                transformStyle: 'preserve-3d',
              }
            : undefined
        }
      >
        {children}
      </div>
    </motion.div>
  );
}
