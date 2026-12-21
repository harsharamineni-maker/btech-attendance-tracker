/**
 * Lightweight hidden SVG optical filter definitions for selective desktop Chromium
 * Liquid Glass edge refraction. Bypassed automatically on mobile, Safari, Firefox,
 * and under reduced-motion / reduced-transparency / reduced-glass preferences.
 */
export default function LiquidGlassDefs() {
  return (
    <svg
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
        <filter
          id="liquid-glass-refract"
          x="-8%"
          y="-8%"
          width="116%"
          height="116%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.018"
            numOctaves="2"
            seed="7"
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="2.5" result="smoothNoise" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="smoothNoise"
            scale="5"
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
          <feSpecularLighting
            in="smoothNoise"
            surfaceScale="1.6"
            specularConstant="0.55"
            specularExponent="24"
            lightingColor="#ffffff"
            result="spec"
          >
            <fePointLight x="-120" y="-140" z="220" />
          </feSpecularLighting>
          <feComposite in="spec" in2="SourceAlpha" operator="in" result="specClipped" />
          <feBlend in="refracted" in2="specClipped" mode="screen" />
        </filter>
      </defs>
    </svg>
  );
}
