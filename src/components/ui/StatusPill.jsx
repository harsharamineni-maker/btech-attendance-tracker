import { useId } from 'react';
import { motion } from 'framer-motion';
import { Check, X, Ban, ShieldCheck } from 'lucide-react';

export const STATUS_OPTIONS = [
  {
    id: 'present',
    label: 'Present',
    mobileLabel: 'Present',
    short: 'P',
    icon: Check,
    activeClass: 'glass-jewel-olive',
    idleText: 'text-[#3F4F24] dark:text-[#A8D16D]',
  },
  {
    id: 'absent',
    label: 'Absent',
    mobileLabel: 'Absent',
    short: 'A',
    icon: X,
    activeClass: 'glass-jewel-danger',
    idleText: 'text-[#AE422B] dark:text-[#F09A8C]',
  },
  {
    id: 'cancelled',
    label: 'Cancelled',
    mobileLabel: 'Cancel',
    short: 'C',
    icon: Ban,
    activeClass:
      'bg-gradient-to-b from-[#6F7665] to-[#434A3C] text-[#FCF9F2] border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_4px_12px_-4px_rgba(67,74,60,0.4)]',
    idleText: 'text-[#4A5042] dark:text-[#A5AE98]',
  },
  {
    id: 'od',
    label: 'OD / Med',
    mobileLabel: 'OD',
    short: 'OD',
    icon: ShieldCheck,
    activeClass: 'glass-jewel-ochre',
    idleText: 'text-[#8E5B12] dark:text-[#F2C97D]',
  },
];

export default function StatusPillGroup({
  currentStatus,
  onSelect,
  compact = false,
  tourPresentTarget = false,
  onHoverOption = null,
}) {
  const railId = useId();

  const handleClick = (optId, isActive) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(6);
      } catch {
        // ignore unsupported vibration API
      }
    }
    onSelect(isActive ? null : optId);
  };

  return (
    <div className="grid grid-cols-4 sm:inline-flex items-center gap-0.5 w-full sm:w-auto p-[3px] rounded-xl sm:rounded-full bg-black/[0.045] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.10] shadow-[inset_0_1px_2px_rgba(20,25,14,0.06)]">
      {STATUS_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const isActive = currentStatus === opt.id;
        return (
          <motion.button
            key={opt.id}
            type="button"
            data-tour={tourPresentTarget && opt.id === 'present' ? 'today-present-btn' : undefined}
            whileTap={{ scale: 0.96 }}
            transition={{ duration: 0.12 }}
            onClick={() => handleClick(opt.id, isActive)}
            onMouseEnter={onHoverOption ? () => onHoverOption(opt.id) : undefined}
            onMouseLeave={onHoverOption ? () => onHoverOption(null) : undefined}
            title={isActive ? `Clear ${opt.label}` : `Mark ${opt.label}`}
            className={`relative inline-flex items-center justify-center gap-1 rounded-[9px] sm:rounded-full text-xs font-semibold tabular-nums transition-[color,opacity,transform] duration-150 cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3F4F24] dark:focus-visible:ring-[#A8D16D] ${
              compact
                ? 'min-h-[38px] sm:min-h-[30px] px-2 sm:px-2.5 py-1'
                : 'min-h-[40px] sm:min-h-[32px] px-1.5 sm:px-3 py-1'
            } ${
              isActive
                ? 'text-[#FCF9F2]'
                : `${opt.idleText} hover:bg-white/60 dark:hover:bg-white/[0.08]`
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={`status-rail-${railId}`}
                transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }}
                className={`absolute inset-0 rounded-[9px] sm:rounded-full border ${opt.activeClass}`}
                aria-hidden="true"
              />
            )}
            <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {compact ? (
              <span className="relative z-10">{opt.short}</span>
            ) : (
              <>
                <span className="relative z-10 sm:hidden text-[11px] font-semibold truncate">
                  {opt.mobileLabel}
                </span>
                <span className="relative z-10 hidden sm:inline">{opt.label}</span>
              </>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}
