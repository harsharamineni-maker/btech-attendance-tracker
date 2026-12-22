const ACCENT = '#FF5A26';

export function BentoHomeIcon({ active, pulseKey, size = 22 }) {
  return (
    <svg
      key={active ? `home-${pulseKey}` : 'home-idle'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={active ? 'dock-icon-home-active' : 'dock-icon-idle'}
      aria-hidden="true"
    >
      <rect
        x="3.5"
        y="3.5"
        width="7.2"
        height="7.2"
        rx="2.2"
        fill={active ? ACCENT : 'currentColor'}
        fillOpacity={active ? 1 : 0.85}
        className={active ? 'dock-home-tile-accent' : ''}
      />
      <rect
        x="13.3"
        y="3.5"
        width="7.2"
        height="7.2"
        rx="2.2"
        fill="currentColor"
        fillOpacity={active ? 0.92 : 0.6}
      />
      <rect
        x="3.5"
        y="13.3"
        width="7.2"
        height="7.2"
        rx="2.2"
        fill="currentColor"
        fillOpacity={active ? 0.92 : 0.6}
      />
      <rect
        x="13.3"
        y="13.3"
        width="7.2"
        height="7.2"
        rx="2.2"
        fill="currentColor"
        fillOpacity={active ? 0.78 : 0.44}
      />
    </svg>
  );
}

export function SweepGaugeIcon({ active, pulseKey, size = 22 }) {
  return (
    <svg
      key={active ? `whatif-${pulseKey}` : 'whatif-idle'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="8.3"
        stroke="currentColor"
        strokeOpacity={active ? 0.28 : 0.65}
        strokeWidth="2.1"
      />
      <circle
        cx="12"
        cy="12"
        r="8.3"
        stroke={active ? ACCENT : 'currentColor'}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray="52.15"
        strokeDashoffset={active ? '14' : '52.15'}
        transform="rotate(-90 12 12)"
        className={active ? 'dock-gauge-arc-active' : 'dock-gauge-arc-idle'}
      />
      <g className={active ? 'dock-gauge-needle-active' : 'dock-gauge-needle-idle'}>
        <line
          x1="12"
          y1="12"
          x2="15.8"
          y2="8.1"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
      <circle cx="12" cy="12" r="1.9" fill={active ? ACCENT : 'currentColor'} />
    </svg>
  );
}

export function LiveCalendarIcon({ active, pulseKey, size = 22 }) {
  return (
    <svg
      key={active ? `cal-${pulseKey}` : 'cal-idle'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="3.5"
        y="5.4"
        width="17"
        height="15.1"
        rx="3.4"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeOpacity={active ? 0.96 : 0.8}
      />
      <g className={active ? 'dock-cal-top-active' : ''}>
        <line
          x1="4.4"
          y1="9.7"
          x2="19.6"
          y2="9.7"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeOpacity="0.45"
        />
        <line
          x1="8.2"
          y1="3.3"
          x2="8.2"
          y2="6.9"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="15.8"
          y1="3.3"
          x2="15.8"
          y2="6.9"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
      <circle cx="8.2" cy="13.4" r="1.15" fill="currentColor" fillOpacity="0.45" />
      <circle cx="12" cy="13.4" r="1.15" fill="currentColor" fillOpacity="0.45" />
      <circle cx="8.2" cy="16.9" r="1.15" fill="currentColor" fillOpacity="0.32" />
      <circle
        cx="15.7"
        cy="15.4"
        r={active ? 2.4 : 1.35}
        fill={active ? ACCENT : 'currentColor'}
        fillOpacity={active ? 1 : 0.55}
        className={active ? 'dock-cal-dot-active' : ''}
      />
    </svg>
  );
}

const GEAR_PATH = (() => {
  const cx = 12;
  const cy = 12;
  const teeth = 10;
  const outer = 9.3;
  const inner = 7.35;
  const steps = teeth * 4;
  let d = '';
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
    const phase = i % 4;
    const r = phase === 1 || phase === 2 ? outer : inner;
    const x = (cx + Math.cos(angle) * r).toFixed(2);
    const y = (cy + Math.sin(angle) * r).toFixed(2);
    d += i === 0 ? `M${x} ${y}` : `L${x} ${y}`;
  }
  return `${d}Z`;
})();

export function ScallopedGearIcon({ active, pulseKey, size = 22 }) {
  return (
    <svg
      key={active ? `settings-${pulseKey}` : 'settings-idle'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={active ? 'dock-gear-spin-active' : 'dock-gear-spin-idle'}
      aria-hidden="true"
    >
      <path d={GEAR_PATH} fill="currentColor" fillOpacity={active ? 0.94 : 0.78} />
      <circle cx="12" cy="12" r="3.45" className="fill-white/90 dark:fill-[#1A1F15]" />
      <rect
        x="11.05"
        y="4.4"
        width="1.9"
        height="4.4"
        rx="0.95"
        fill={active ? ACCENT : 'currentColor'}
        fillOpacity={active ? 1 : 0.25}
        className={active ? 'dock-gear-notch-active' : ''}
      />
    </svg>
  );
}

export function AdminShieldIcon({ active, pulseKey, size = 22 }) {
  return (
    <svg
      key={active ? `admin-${pulseKey}` : 'admin-idle'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={active ? 'dock-icon-home-active' : ''}
      aria-hidden="true"
    >
      <path
        d="M12 3.2L19 6.1v5.2c0 4.5-2.9 8.2-7 9.5-4.1-1.3-7-5-7-9.5V6.1L12 3.2Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
        strokeOpacity={active ? 0.96 : 0.8}
      />
      <path
        d="M8.9 12.1l2.2 2.2 4.1-4.3"
        stroke={active ? ACCENT : 'currentColor'}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={active ? 'dock-admin-check-active' : ''}
      />
    </svg>
  );
}

export function renderNavTabIcon(tabId, active, pulseKey, size = 22) {
  switch (tabId) {
    case 'dashboard':
      return <BentoHomeIcon active={active} pulseKey={pulseKey} size={size} />;
    case 'simulator':
      return <SweepGaugeIcon active={active} pulseKey={pulseKey} size={size} />;
    case 'calendar':
      return <LiveCalendarIcon active={active} pulseKey={pulseKey} size={size} />;
    case 'settings':
      return <ScallopedGearIcon active={active} pulseKey={pulseKey} size={size} />;
    case 'admin':
      return <AdminShieldIcon active={active} pulseKey={pulseKey} size={size} />;
    default:
      return <BentoHomeIcon active={active} pulseKey={pulseKey} size={size} />;
  }
}
