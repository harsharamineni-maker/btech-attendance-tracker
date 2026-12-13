import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

/**
 * Physical 3D Liquid Glass Perspective Card.
 * - Desktop pointer devices: smooth 3D perspective (rotateX/Y ±5deg, hover lift -3px),
 *   cursor-tracking liquid specular glare + nearest-edge rim refraction.
 * - Touch devices: disables hover tilt and applies tactile press compression.
 * - Interactive buttons stay flat on the card surface for deterministic click hit-testing.
 */
export default function TiltCard({
  children,
  className = '',
  maxTilt = 5,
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
              transformPerspective: 1100,
              transformStyle: 'preserve-3d',
            }
          : undefined
      }
      animate={
        canHoverTilt
          ? {
              rotateX: tilt.rotateX,
              rotateY: tilt.rotateY,
              y: tilt.active ? -3 : 0,
              scale: tilt.active ? 1.012 : 1,
            }
          : undefined
      }
      transition={{ type: 'spring', stiffness: 280, damping: 24, mass: 0.6 }}
      className={`relative glass-liquid-card rounded-2xl transition-shadow duration-200 ${
        !canHoverTilt ? 'active:scale-[0.985]' : ''
      } ${
        tilt.active
          ? 'shadow-[0_28px_56px_-16px_rgba(28,34,20,0.22),0_6px_14px_rgba(28,34,20,0.08),inset_0_2px_1px_rgba(255,255,255,0.96)]'
          : ''
      } ${className}`}
    >
      {/* Live cursor-tracking liquid specular pool + dynamic nearest-edge rim refraction */}
      {canHoverTilt && (
        <>
          <div
            className="pointer-events-none z-0 absolute inset-0 rounded-[inherit] transition-opacity duration-300"
            style={{
              opacity: tilt.active ? 0.82 : 0,
              background: `radial-gradient(240px circle at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(255, 255, 255, 0.78), rgba(250, 244, 230, 0.24) 38%, transparent 68%)`,
            }}
          />
          <div
            className="pointer-events-none z-0 absolute inset-0 rounded-[inherit] transition-opacity duration-300"
            style={{
              opacity: tilt.active ? 0.95 : 0,
              padding: '1.5px',
              background: `radial-gradient(210px circle at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(255, 255, 255, 1), rgba(63, 79, 36, 0.28) 46%, transparent 74%)`,
              WebkitMask:
                'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
              WebkitMaskComposite: 'xor',
              maskComposite: 'exclude',
            }}
          />
        </>
      )}
      <div className="relative z-10">{children}</div>
    </motion.div>
  );
}
