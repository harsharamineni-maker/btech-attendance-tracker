/**
 * Drifting sunlit ambient light pools behind the Liquid Glass layers,
 * giving Tier 1/2 optical glass real warm champagne, sage, olive, and gold color to refract.
 */
export default function AmbientLightPools() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden dark:opacity-25 transition-opacity duration-300"
      aria-hidden="true"
    >
      {/* Top-left warm champagne sunlight pool */}
      <div
        className="ambient-pool-a absolute -top-24 -left-24 w-[420px] sm:w-[620px] h-[420px] sm:h-[620px] rounded-full opacity-75 blur-[72px]"
        style={{
          background:
            'radial-gradient(circle, rgba(250, 244, 230, 0.95) 0%, rgba(232, 214, 179, 0.42) 55%, rgba(232, 214, 179, 0) 75%)',
        }}
      />

      {/* Top-right soft sage pool */}
      <div
        className="ambient-pool-b absolute -top-16 -right-24 w-[380px] sm:w-[560px] h-[380px] sm:h-[560px] rounded-full opacity-65 blur-[76px]"
        style={{
          background:
            'radial-gradient(circle, rgba(201, 211, 178, 0.72) 0%, rgba(154, 168, 123, 0.25) 55%, rgba(154, 168, 123, 0) 76%)',
        }}
      />

      {/* Mid-lower warm olive tint pool */}
      <div
        className="ambient-pool-a absolute top-[46%] -left-20 w-[340px] sm:w-[500px] h-[340px] sm:h-[500px] rounded-full opacity-45 blur-[84px]"
        style={{
          background:
            'radial-gradient(circle, rgba(154, 168, 123, 0.48) 0%, rgba(201, 211, 178, 0.18) 55%, rgba(154, 168, 123, 0) 78%)',
        }}
      />

      {/* Bottom-right faint sunlit gold pool */}
      <div
        className="ambient-pool-b absolute -bottom-24 right-[-10%] w-[360px] sm:w-[540px] h-[360px] sm:h-[540px] rounded-full opacity-60 blur-[80px]"
        style={{
          background:
            'radial-gradient(circle, rgba(232, 214, 179, 0.72) 0%, rgba(250, 244, 230, 0.28) 55%, rgba(232, 214, 179, 0) 78%)',
        }}
      />
    </div>
  );
}
