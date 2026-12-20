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
    idleClass:
      'glass-liquid-pill text-[#3F4F24] hover:border-[#3F4F24]/55',
  },
  {
    id: 'absent',
    label: 'Absent',
    mobileLabel: 'Absent',
    short: 'A',
    icon: X,
    activeClass: 'glass-jewel-danger',
    idleClass:
      'glass-liquid-pill text-[#AE422B] hover:border-[#AE422B]/55',
  },
  {
    id: 'cancelled',
    label: 'Cancelled',
    mobileLabel: 'Cancel',
    short: 'C',
    icon: Ban,
    activeClass:
      'bg-gradient-to-b from-[#6F7665] to-[#434A3C] text-[#FCF9F2] border border-white/30 shadow-[inset_0_2px_1px_rgba(255,255,255,0.4),inset_0_-2px_4px_rgba(20,25,14,0.28),0_8px_18px_-6px_rgba(67,74,60,0.4)]',
    idleClass:
      'glass-liquid-pill text-[#434A3C] hover:border-[#6F7566]/60',
  },
  {
    id: 'od',
    label: 'OD / Med',
    mobileLabel: 'OD',
    short: 'OD',
    icon: ShieldCheck,
    activeClass: 'glass-jewel-ochre',
    idleClass:
      'glass-liquid-pill text-[#8E5B12] hover:border-[#B5741A]/55',
  },
];

export default function StatusPillGroup({
  currentStatus,
  onSelect,
  compact = false,
  tourPresentTarget = false,
  onHoverOption = null,
}) {
  return (
    <div className="grid grid-cols-4 sm:inline-flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto sm:p-1 sm:rounded-full sm:glass-liquid-inset">
      {STATUS_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const isActive = currentStatus === opt.id;
        return (
          <motion.button
            key={opt.id}
            type="button"
            data-tour={tourPresentTarget && opt.id === 'present' ? 'today-present-btn' : undefined}
            whileTap={{ scale: 0.95 }}
            whileHover={{ y: -1, scale: 1.02 }}
            transition={{ type: 'spring', stiffness: 450, damping: 20 }}
            onClick={() => onSelect(isActive ? null : opt.id)}
            onMouseEnter={onHoverOption ? () => onHoverOption(opt.id) : undefined}
            onMouseLeave={onHoverOption ? () => onHoverOption(null) : undefined}
            title={isActive ? `Clear ${opt.label}` : `Mark ${opt.label}`}
            className={`inline-flex items-center justify-center gap-1 rounded-xl sm:rounded-full border text-xs font-semibold transition-all cursor-pointer active:scale-95 ${
              compact
                ? 'min-h-[40px] sm:min-h-0 px-2 sm:px-2.5 py-1'
                : 'min-h-[42px] sm:min-h-0 px-1.5 sm:px-3 py-1.5'
            } ${isActive ? opt.activeClass : opt.idleClass}`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            {compact ? (
              <span>{opt.short}</span>
            ) : (
              <>
                <span className="sm:hidden text-[11px] font-semibold truncate">
                  {opt.mobileLabel}
                </span>
                <span className="hidden sm:inline">{opt.label}</span>
              </>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}
