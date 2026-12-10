import { motion } from 'framer-motion';
import { Check, X, Ban, ShieldCheck } from 'lucide-react';

export const STATUS_OPTIONS = [
  {
    id: 'present',
    label: 'Present',
    short: 'P',
    icon: Check,
    activeClass: 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620] shadow-sm',
    idleClass: 'bg-[#F4EFE6]/80 text-[#4F5D2F] border-[#E4DAC7] hover:bg-[#4F5D2F]/12 hover:border-[#4F5D2F]/45',
  },
  {
    id: 'absent',
    label: 'Absent',
    short: 'A',
    icon: X,
    activeClass: 'bg-[#B8543B] text-[#FAF7F0] border-[#8E3B27] shadow-sm',
    idleClass: 'bg-[#F4EFE6]/80 text-[#B8543B] border-[#E4DAC7] hover:bg-[#B8543B]/12 hover:border-[#B8543B]/45',
  },
  {
    id: 'cancelled',
    label: 'Cancelled',
    short: 'C',
    icon: Ban,
    activeClass: 'bg-[#5C6152] text-[#FAF7F0] border-[#3E4237] shadow-sm',
    idleClass: 'bg-[#F4EFE6]/80 text-[#5C6152] border-[#E4DAC7] hover:bg-[#E4DAC7]/65',
  },
  {
    id: 'od',
    label: 'OD / Med',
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
    <div className="flex flex-wrap items-center gap-1.5">
      {STATUS_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const isActive = currentStatus === opt.id;
        return (
          <motion.button
            key={opt.id}
            type="button"
            whileTap={{ scale: 0.9 }}
            whileHover={{ y: -1.5, scale: 1.03 }}
            transition={{ type: 'spring', stiffness: 450, damping: 20 }}
            onClick={() => onSelect(isActive ? null : opt.id)}
            title={isActive ? `Clear ${opt.label}` : `Mark ${opt.label}`}
            className={`inline-flex items-center gap-1 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
              compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
            } ${isActive ? opt.activeClass : opt.idleClass}`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{compact ? opt.short : opt.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
