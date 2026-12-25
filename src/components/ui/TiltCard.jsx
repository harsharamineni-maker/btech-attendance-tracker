/**
 * Calm tactile matte card container (replaces tilt/glare gimmicks on static info cards).
 */
export default function TiltCard({
  children,
  className = '',
  ...rest
}) {
  return (
    <div
      {...rest}
      className={`relative glass-liquid-card rounded-[20px] ${className}`}
    >
      <div className="relative z-10">{children}</div>
    </div>
  );
}
