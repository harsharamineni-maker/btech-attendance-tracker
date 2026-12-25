import { useId, useMemo, useState } from 'react';
import { motion } from 'framer-motion';

const STATUS_BAR_FILL = {
  safe: {
    bar: '#3F5E24',
    barDark: '#8FB359',
    glow: 'rgba(143, 179, 89, 0.5)',
    label: 'Safe',
    textClass: 'text-[#A8D16D]',
  },
  borderline: {
    bar: '#C98A2E',
    barDark: '#E2A84B',
    glow: 'rgba(226, 168, 75, 0.5)',
    label: 'Borderline',
    textClass: 'text-[#F2C97D]',
  },
  danger: {
    bar: '#B84B32',
    barDark: '#E57A6E',
    glow: 'rgba(229, 122, 110, 0.55)',
    label: 'At Risk',
    textClass: 'text-[#F09A8C]',
  },
  unlogged: {
    bar: '#7E8574',
    barDark: '#69725F',
    glow: 'rgba(165, 174, 152, 0.35)',
    label: 'Unlogged',
    textClass: 'text-[#A9B49D]',
  },
};

function resolveFillColor(status, darkSurface) {
  const tone = STATUS_BAR_FILL[status] || STATUS_BAR_FILL.unlogged;
  return darkSurface ? tone.barDark : tone.bar;
}

const MAJOR_TICKS = new Set([0, 25, 50, 75, 100]);
const TICKS = Array.from({ length: 21 }, (_, i) => i * 5);

/**
 * Precision Swiss-Horological Vernier ruler gauge with 20 graduated micro-ticks,
 * glowing target threshold pin, and optional Ghost-Delta slice for What-If simulations.
 */
export function VernierGauge({
  value = null,
  projectedValue = null,
  targetPct = 75,
  status = 'unlogged',
  size = 'md',
  label = '',
  darkSurface = false,
  showTicks = true,
  className = '',
}) {
  const safeTarget = Math.min(99, Math.max(1, Number(targetPct) || 75));
  const hasCurrent = value !== null && value !== undefined && Number.isFinite(Number(value));
  const hasProjected =
    projectedValue !== null &&
    projectedValue !== undefined &&
    Number.isFinite(Number(projectedValue));

  const currentClamped = hasCurrent ? Math.min(100, Math.max(0, Number(value))) : 0;
  const projClamped = hasProjected ? Math.min(100, Math.max(0, Number(projectedValue))) : currentClamped;
  const hasDelta = hasCurrent && hasProjected && Math.abs(projClamped - currentClamped) > 0.05;
  const isDropping = hasDelta && projClamped < currentClamped;
  const isGaining = hasDelta && projClamped > currentClamped;

  const solidWidth = hasDelta ? (isDropping ? projClamped : currentClamped) : currentClamped;
  const deltaStart = Math.min(currentClamped, projClamped);
  const deltaWidth = Math.abs(projClamped - currentClamped);

  const trackHeight =
    size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-2.5' : 'h-2';
  const fillHex = resolveFillColor(status, darkSurface);

  return (
    <div
      className={`w-full select-none ${className}`}
      role="progressbar"
      aria-valuenow={Math.round(hasProjected ? projClamped : currentClamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={
        label ||
        `Attendance ${hasCurrent ? `${currentClamped.toFixed(1)}%` : 'unlogged'}, target ${safeTarget}%`
      }
      title={`Target threshold: ${safeTarget}%`}
    >
      {/* Main Precision Track */}
      <div className="relative flex items-center">
        <div
          className={`relative w-full ${trackHeight} rounded-full overflow-hidden ${
            darkSurface
              ? 'bg-white/[0.10] shadow-[inset_0_1px_1px_rgba(0,0,0,0.45)]'
              : 'bg-[#161A11]/[0.08] dark:bg-white/[0.10]'
          }`}
        >
          {/* Solid base fill (spring animated) */}
          <motion.div
            initial={false}
            animate={{ width: `${solidWidth}%` }}
            transition={{ type: 'spring', stiffness: 260, damping: 28, mass: 0.7 }}
            className="h-full rounded-full"
            style={{ backgroundColor: fillHex }}
          />

          {/* Ghost-Delta hatched zone for What-If simulations */}
          {hasDelta && (
            <motion.div
              initial={false}
              animate={{ left: `${deltaStart}%`, width: `${deltaWidth}%` }}
              transition={{ type: 'spring', stiffness: 260, damping: 28, mass: 0.7 }}
              className={`absolute top-0 bottom-0 ${
                isDropping ? 'vernier-hatch-danger' : 'vernier-hatch-safe'
              }`}
              aria-hidden="true"
            />
          )}

          {/* Subtle highlight on upper edge of bar */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/25"
          />
        </div>

        {/* Luminous Champagne-Gold 75% (dynamic targetPct) Threshold Pin */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 -bottom-1 flex flex-col items-center -translate-x-1/2 z-10"
          style={{ left: `${safeTarget}%` }}
        >
          <span
            className="w-[5.5px] h-[5.5px] rounded-full shrink-0"
            style={{
              backgroundColor:
                isDropping && projClamped < safeTarget && currentClamped >= safeTarget
                  ? '#E57A6E'
                  : isGaining && projClamped >= safeTarget && currentClamped < safeTarget
                  ? '#A8D16D'
                  : darkSurface
                  ? '#E3C896'
                  : '#C9A96E',
              boxShadow:
                isDropping && projClamped < safeTarget && currentClamped >= safeTarget
                  ? '0 0 8px rgba(229,122,110,0.85)'
                  : '0 0 7px rgba(201,169,110,0.72)',
            }}
          />
          <span
            className="w-[1.5px] flex-1"
            style={{
              background: darkSurface
                ? 'linear-gradient(180deg, #E3C896 0%, rgba(227,200,150,0.65) 100%)'
                : 'linear-gradient(180deg, #C9A96E 0%, rgba(201,169,110,0.75) 100%)',
            }}
          />
        </div>
      </div>

      {/* 20 Micro-Graduated Vernier Ticks (0% to 100% every 5%) */}
      {showTicks && (
        <div
          aria-hidden="true"
          className="relative flex items-start justify-between mt-[3px] px-[0.5px]"
        >
          {TICKS.map((tick) => {
            const isMajor = MAJOR_TICKS.has(tick);
            const isTarget = tick === Math.round(safeTarget / 5) * 5;
            return (
              <span
                key={tick}
                className={`block w-px rounded-full ${
                  isTarget
                    ? 'h-[6px] bg-[#C9A96E] dark:bg-[#E3C896]'
                    : isMajor
                    ? darkSurface
                      ? 'h-[5px] bg-white/40'
                      : 'h-[5px] bg-[#161A11]/30 dark:bg-white/35'
                    : darkSurface
                    ? 'h-[3px] bg-white/16'
                    : 'h-[3px] bg-[#161A11]/14 dark:bg-white/16'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * 12-Subject Horizon Equalizer telemetry panel for the Dashboard Cockpit.
 * Switches smoothly between active Attendance % mode (with glowing 75% laser datum)
 * and Pre-Semester Blueprint Mode (scaled by total semester sessions/hours, highlighting 2x labs in gold).
 */
export function AttendanceSkyline({
  subjects = [],
  subjectStatsMap = {},
  targetPct = 75,
  selectedSubjectId = null,
  onSelectSubject = null,
  preSemester = false,
  className = '',
}) {
  const [hoveredId, setHoveredId] = useState(null);
  const safeTarget = Math.min(98, Math.max(10, Number(targetPct) || 75));

  const items = useMemo(() => {
    const maxSessions = subjects.reduce((max, s) => {
      const st = subjectStatsMap[s.id];
      const hrs = Number(st?.totalSemesterHours) || Number(st?.totalSemesterSessions) || 0;
      return Math.max(max, hrs);
    }, 1);

    return subjects.map((sub) => {
      const st = subjectStatsMap[sub.id] || {};
      const isLab = String(sub.type || '').toLowerCase() === 'lab';
      const weight = Number(sub.weight) || 1;
      const hasLogs = Number(st.total) > 0 && st.percentage !== null && st.percentage !== undefined;
      const semHours = Number(st.totalSemesterHours) || Number(st.totalSemesterSessions) || 0;

      if (preSemester) {
        const barPct = semHours > 0 ? Math.max(18, Math.round((semHours / maxSessions) * 100)) : 14;
        return {
          sub,
          st,
          isLab,
          weight,
          hasLogs: false,
          barPct,
          color: isLab && weight > 1 ? '#E2A84B' : isLab ? '#D9B66C' : '#8FB359',
          dimmed: false,
          statusLabel: isLab && weight > 1 ? `${weight}× Lab` : sub.type || 'Lecture',
          metricText: `${st.totalSemesterSessions || 0} cls · ${semHours}h`,
        };
      }

      const pct = hasLogs ? Math.min(100, Math.max(0, Number(st.percentage))) : 0;
      const tone = STATUS_BAR_FILL[st.status] || STATUS_BAR_FILL.unlogged;
      return {
        sub,
        st,
        isLab,
        weight,
        hasLogs,
        barPct: hasLogs ? Math.max(8, pct) : 6,
        color: tone.barDark,
        dimmed: !hasLogs,
        statusLabel: tone.label,
        metricText: hasLogs ? `${pct.toFixed(1)}%` : '—',
      };
    });
  }, [subjects, subjectStatsMap, preSemester]);

  const activeItem =
    items.find((i) => i.sub.id === hoveredId) ||
    items.find((i) => i.sub.id === selectedSubjectId) ||
    null;

  if (items.length === 0) return null;

  return (
    <div
      className={`rounded-2xl bg-[#0F140C] border border-white/[0.10] p-3.5 text-[#FAF7F0] flex flex-col gap-2.5 ${className}`}
      onMouseLeave={() => setHoveredId(null)}
    >
      {/* Header + Inline Readout */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[10.5px] font-medium text-[#A9B49D] truncate">
          {preSemester ? 'Semester risk skyline' : 'Subject horizon'}
        </span>
        <span
          className="text-[11px] font-medium tabular-nums truncate text-right"
          aria-live="polite"
        >
          {activeItem ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono-num text-[#FAF7F0]">{activeItem.sub.code}</span>
              <span className="text-white/35">·</span>
              <span style={{ color: activeItem.color }}>{activeItem.metricText}</span>
              <span className="text-white/35 hidden sm:inline">·</span>
              <span className="text-[#A9B49D] hidden sm:inline">{activeItem.statusLabel}</span>
            </span>
          ) : preSemester ? (
            <span className="text-[#E2A84B]">Gold = 2× weight labs</span>
          ) : (
            <span className="text-[#A9B49D]">Tap bar to inspect</span>
          )}
        </span>
      </div>

      {/* Bar Field with Glowing 75% Laser Datum */}
      <div className="relative h-[86px] flex items-end gap-[4px] pt-2 pb-0.5 px-1">
        {/* Horizontal hairlines at 50% and 100% */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-2 h-px bg-white/[0.06]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-[50%] h-px bg-white/[0.05]"
        />

        {/* Glowing 75% laser datum line (active attendance mode) */}
        {!preSemester && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
            style={{ bottom: `calc(${safeTarget}% * 0.88 + 2px)` }}
          >
            <div className="w-full border-t border-dashed border-[#A8D16D]/65 shadow-[0_0_8px_rgba(168,209,109,0.55)]" />
            <span className="ml-1 px-1 py-[1px] rounded bg-[#141B10] border border-[#A8D16D]/40 font-mono-num text-[9px] font-semibold text-[#C8E89A] leading-none shrink-0">
              {safeTarget}%
            </span>
          </div>
        )}

        {/* Subject Vertical Columns */}
        {items.map((item) => {
          const isSelected = selectedSubjectId === item.sub.id;
          const isHovered = hoveredId === item.sub.id;
          const colHeightPct = Math.min(100, item.barPct);
          return (
            <button
              key={item.sub.id}
              type="button"
              onMouseEnter={() => setHoveredId(item.sub.id)}
              onFocus={() => setHoveredId(item.sub.id)}
              onClick={() => onSelectSubject?.(isSelected ? null : item.sub.id)}
              aria-label={`${item.sub.code} ${item.metricText} ${item.statusLabel}`}
              title={`${item.sub.code} · ${item.metricText} · ${item.statusLabel}`}
              className="group relative flex-1 h-full flex items-end justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#A8D16D] rounded-sm"
            >
              <motion.span
                initial={false}
                animate={{
                  height: `${colHeightPct}%`,
                  opacity:
                    hoveredId && !isHovered && !isSelected
                      ? 0.45
                      : item.dimmed
                      ? 0.35
                      : 1,
                }}
                transition={{ type: 'spring', stiffness: 280, damping: 26 }}
                className="block w-full max-w-[16px] rounded-t-[4px] relative"
                style={{
                  backgroundColor: item.color,
                  boxShadow:
                    isSelected || isHovered
                      ? `0 0 12px ${item.color}88`
                      : item.sub.type === 'Lab' && preSemester
                      ? '0 0 8px rgba(226,168,75,0.28)'
                      : 'none',
                }}
              >
                {/* Cap pip on active selected column */}
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#FAF7F0] shadow-[0_0_6px_#FAF7F0]"
                  />
                )}
              </motion.span>
            </button>
          );
        })}
      </div>

      {/* Bottom tiny baseline ticks */}
      <div className="flex items-center justify-between text-[9.5px] font-mono-num text-[#87927B] pt-0.5 border-t border-white/[0.08]">
        <span>{items.length} courses</span>
        <span>
          {preSemester ? 'Scaled by semester hrs' : 'Live telemetry'}
        </span>
      </div>
    </div>
  );
}

/**
 * Machined tactile segmented toggle rail with shared layoutId slide and optional haptic tick.
 */
export function HardwareSwitchGroup({
  options = [],
  value,
  onChange,
  layoutId = null,
  size = 'sm',
  dark = false,
  className = '',
  ariaLabel = 'Toggle option',
}) {
  const autoId = useId();
  const activeLayoutId = layoutId || `hw-switch-${autoId}`;

  const handleSelect = (nextValue) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(6);
      } catch {
        // ignore unsupported vibration API
      }
    }
    onChange?.(nextValue);
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-0.5 p-[3px] rounded-full border ${
        dark
          ? 'bg-white/[0.07] border-white/[0.12] shadow-[inset_0_1px_2px_rgba(0,0,0,0.35)]'
          : 'bg-black/[0.05] dark:bg-white/[0.07] border-black/[0.06] dark:border-white/[0.12] shadow-[inset_0_1px_2px_rgba(20,25,14,0.08)]'
      } ${className}`}
    >
      {options.map((opt) => {
        const Icon = opt.icon || null;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => handleSelect(opt.value)}
            className={`relative shrink-0 inline-flex items-center justify-center gap-1 rounded-full font-medium tabular-nums cursor-pointer transition-colors duration-150 active:scale-[0.97] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24] dark:focus-visible:ring-[#A8D16D] ${
              size === 'xs'
                ? 'min-h-[28px] px-2.5 py-0.5 text-[10.5px]'
                : size === 'md'
                ? 'min-h-[36px] px-3.5 py-1.5 text-xs'
                : 'min-h-[32px] px-3 py-1 text-[11px]'
            } ${
              active
                ? dark
                  ? 'text-[#FAF7F0] font-semibold'
                  : 'text-[#14190E] dark:text-[#F8F4EC] font-semibold'
                : dark
                ? 'text-[#A9B49D] hover:text-[#FAF7F0]'
                : 'text-[#4A5042] dark:text-[#B5BEB0] hover:text-[#14190E] dark:hover:text-[#F8F4EC]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={activeLayoutId}
                transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }}
                className={`absolute inset-0 rounded-full ${
                  dark
                    ? 'bg-white/[0.16] border border-white/[0.20] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'bg-white dark:bg-[#232B1E] border border-black/[0.06] dark:border-white/[0.16] shadow-[0_1px_3px_rgba(20,25,14,0.12)]'
                }`}
              />
            )}
            {Icon && <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
