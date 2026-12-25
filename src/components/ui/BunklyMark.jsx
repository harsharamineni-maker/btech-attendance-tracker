/**
 * Bunkly's bespoke 75% Horological Ring emblem.
 * Deep forest moss rounded square, subtle orbit track, crisp 270° ivory arc,
 * soft sage 75% threshold tick and precision center point.
 */
export default function BunklyMark({ className = 'w-7 h-7', ...props }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      aria-hidden="true"
      {...props}
    >
      <rect width="64" height="64" rx="16" fill="#2E3B18" />
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="15.25"
        stroke="#FCF9F2"
        strokeOpacity="0.14"
        strokeWidth="1.5"
      />
      <circle cx="32" cy="32" r="18" stroke="#FCF9F2" strokeOpacity="0.2" strokeWidth="3.5" />
      <path
        d="M 32 14 A 18 18 0 1 1 14 32"
        stroke="#FCF9F2"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <line
        x1="9.5"
        y1="32"
        x2="17.5"
        y2="32"
        stroke="#A6C472"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="32" cy="32" r="3" fill="#A6C472" />
    </svg>
  );
}
