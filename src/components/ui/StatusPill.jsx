import { motion } from 'framer-motion';
import { Check, X, Ban, ShieldCheck } from 'lucide-react';

export const STATUS_OPTIONS = [
  {
    id: 'present',
    label: 'Present',
    mobileLabel: 'Present',
    short: 'P',
    icon: Check,
    activeClass: 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620] shadow-sm',
    idleClass: 'bg-[#F4EFE6]/80 text-[#4F5D2F] border-[#E4DAC7] hover:bg-[#4F5D2F]/12 hover:border-[#4F5D2F]/45',
  },
  {
    id: 'absent',
    label: 'Absent',
    mobileLabel: 'Absent',
    short: 'A',
    icon: X,
    activeClass: 'bg-[#B8543B] text-[#FAF7F0] border-[#8E3B27] shadow-sm',
    idleClass: 'bg-[#F4EFE6]/80 text-[#B8543B] border-[#E4DAC7] hover:bg-[#B8543B]/12 hover:border-[#B8543B]/45',
  },
  {
    id: 'cancelled',
    label: 'Cancelled',
    mobileLabel: 'Cancel',
    short: 'C',
    icon: Ban,
    activeClass: 'bg-[#5C6152] text-[#FAF7F0] border-[#3E4237] shadow-sm',
    idleClass: 'bg-[#F4EFE6]/80 text-[#5C6152] border-[#E4DAC7] hover:bg-[#E4DAC7]/65',
  },
  {
    id: 'od',
    label: 'OD / Med',
    mobileLabel: 'OD',
    short: 'OD',
    icon: ShieldCheck,
    activeClass: 'bg-[#C98A2E] text-[#FAF7F0] border-[#9C681B] shadow-sm',
    idleClass: 'bg-[#F4EFE6]/80 text-[#9C681B] border-[#E4DAC7] hover:bg-[#C98A2E]/14 hover:border-[#C98A2E]/45',
  },
];

export default function StatusPillGroup({
  currentStatus,
  onSelect,
  compact = false,
}) {
  return (
    <div
      className={
        compact
          ? 'grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto'
          : 'grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto'
      }
    >
      {STATUS_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const isActive = currentStatus === opt.id;
        return (
          <motion.button
            key={opt.id}
            type="button"
            whileTap={{ scale: 0.92 }}
            whileHover={{ y: -1.5, scale: 1.03 }}
            transition={{ type: 'spring', stiffness: 450, damping: 20 }}
            onClick={() => onSelect(isActive ? null : opt.id)}
            title={isActive ? `Clear ${opt.label}` : `Mark ${opt.label}`}
            className={`inline-flex items-center justify-center gap-1 rounded-xl sm:rounded-full border text-xs font-medium transition-colors cursor-pointer ${
              compact
                ? 'min-h-[38px] sm:min-h-0 px-2 sm:px-2.5 py-1'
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
