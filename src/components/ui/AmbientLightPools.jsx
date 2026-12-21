/**
 * Living Ambient Mesh Backdrop behind the Liquid Glass layers.
 * Uses strictly GPU-composited transform drift animations (18-26s infinite ease-in-out)
 * so Tier 1/2 optical glass always has luminous color harmony to refract without hurting FPS.
 */
export default function AmbientLightPools() {
  return (
    <div
      className="ambient-mesh-root pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Orb 1 — Top-left warm pearl / deep indigo-moss glow */}
      <div className="ambient-pool-a ambient-orb ambient-orb-1" />

      {/* Orb 2 — Top-right sunlit sage / forest-teal glow */}
      <div className="ambient-pool-b ambient-orb ambient-orb-2" />

      {/* Orb 3 — Mid-lower airy sky-sage / cobalt-olive glow */}
      <div className="ambient-pool-c ambient-orb ambient-orb-3" />

      {/* Orb 4 — Bottom-right champagne-pearl / warm amber-rose glow */}
      <div className="ambient-pool-d ambient-orb ambient-orb-4" />
    </div>
  );
}
