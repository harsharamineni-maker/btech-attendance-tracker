import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, BellRing, CheckCheck, ChevronDown, ChevronUp, X } from 'lucide-react';
import { formatPrettyDate } from '../../utils/dateUtils';
import StatusPillGroup from '../ui/StatusPill';

export default function AlertsBanner({
  riskAlerts = [],
  unmarkedClasses = [],
  onResolveUnmarked,
  onResolveAllUnmarkedPresent,
}) {
  const [dismissedRisks, setDismissedRisks] = useState(false);
  const [dismissedUnmarked, setDismissedUnmarked] = useState(false);
  const [expandedUnmarked, setExpandedUnmarked] = useState(false);

  const showRisks = !dismissedRisks && riskAlerts.length > 0;
  const showUnmarked = !dismissedUnmarked && unmarkedClasses.length > 0;

  if (!showRisks && !showUnmarked) return null;

  return (
    <div className="space-y-3">
      <AnimatePresence>
        {showRisks && (
          <motion.div
            key="proactive-risk-banner"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="glass-liquid-card rounded-2xl border border-[#B4452C]/35 p-4 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[#8E3B27] dark:text-[#E57A6E] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-medium text-[#8E3B27] dark:text-[#E57A6E]">
                  Tomorrow’s attendance risk
                </p>
                {riskAlerts.map((alert) => (
                  <p key={alert.id} className="text-sm text-[#1F2418] dark:text-[#F2ECE0] font-medium">
                    {alert.message}
                  </p>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDismissedRisks(true)}
              className="p-1 rounded-lg text-[#8E3B27]/70 hover:text-[#8E3B27] dark:text-[#E57A6E]/80 cursor-pointer shrink-0"
              aria-label="Dismiss risk alert"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </motion.div>
        )}

        {showUnmarked && (
          <motion.div
            key="unmarked-classes-banner"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="glass-liquid-card rounded-2xl border border-[#B6761B]/35 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <BellRing className="w-4 h-4 text-[#8A5A12] dark:text-[#E2A84B] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#1F2418] dark:text-[#F2ECE0] tabular-nums">
                    {unmarkedClasses.length} past scheduled{' '}
                    {unmarkedClasses.length === 1 ? 'class is' : 'classes are'} unmarked
                  </p>
                  <p className="text-xs text-[#5C6152] dark:text-[#A5AE98]">
                    Resolve missed logs so every subject’s 75% eligibility stays exact.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onResolveAllUnmarkedPresent}
                  className="glass-jewel-olive inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mark All Present</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedUnmarked((v) => !v)}
                  className="glass-liquid-pill inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-[#3A4620] dark:text-[#D5DFCA] cursor-pointer"
                >
                  <span>{expandedUnmarked ? 'Hide List' : 'Review Each'}</span>
                  {expandedUnmarked ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedUnmarked(true)}
                  className="p-1.5 rounded-lg text-[#5C6152] hover:text-[#1F2418] dark:text-[#A5AE98] cursor-pointer"
                  aria-label="Dismiss unmarked classes notice"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {expandedUnmarked && (
              <div className="pt-2 border-t border-[#C98A2E]/25 space-y-2 max-h-56 overflow-y-auto pr-1">
                {unmarkedClasses.map((item) => (
                  <div
                    key={item.key}
                    className="glass-liquid-inset flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#1F2418]">
                        {item.subject.name}{' '}
                        <span className="font-mono-num text-[#5C6152]">
                          ({item.subject.code} · {item.weight}h)
                        </span>
                      </p>
                      <p className="text-[11px] text-[#5C6152] font-mono-num">
                        {formatPrettyDate(item.date)}
                      </p>
                    </div>
                    <StatusPillGroup
                      compact
                      currentStatus={null}
                      onSelect={(status) => {
                        if (status) onResolveUnmarked(item, status);
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
