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
            className="rounded-2xl border border-[#B8543B]/35 bg-[#F8ECE7]/92 backdrop-blur-md p-4 flex items-start justify-between gap-3 shadow-xs"
          >
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[#B8543B]/15 text-[#8E3B27] shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#8E3B27]">
                  Proactive Tomorrow Risk Alert
                </p>
                {riskAlerts.map((alert) => (
                  <p key={alert.id} className="text-sm text-[#1F2418] font-medium">
                    {alert.message}
                  </p>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDismissedRisks(true)}
              className="p-1 rounded-lg text-[#8E3B27]/70 hover:text-[#8E3B27] cursor-pointer"
              title="Dismiss risk alert"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}

        {showUnmarked && (
          <motion.div
            key="unmarked-classes-banner"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="rounded-2xl border border-[#C98A2E]/35 bg-[#F9F2E4]/92 backdrop-blur-md p-4 space-y-3 shadow-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-[#C98A2E]/20 text-[#8A5A12] shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1F2418]">
                    {unmarkedClasses.length} past scheduled{' '}
                    {unmarkedClasses.length === 1 ? 'class is' : 'classes are'} unmarked
                  </p>
                  <p className="text-xs text-[#5C6152]">
                    Resolve missed logs so every subject’s 75% eligibility stays exact.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onResolveAllUnmarkedPresent}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark All Present</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedUnmarked((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#FAF7F0] border border-[#E4DAC7] text-xs font-medium text-[#3A4620] cursor-pointer"
                >
                  <span>{expandedUnmarked ? 'Hide List' : 'Review Each'}</span>
                  {expandedUnmarked ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedUnmarked(true)}
                  className="p-1.5 rounded-lg text-[#5C6152] hover:text-[#1F2418] cursor-pointer"
                  title="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {expandedUnmarked && (
              <div className="pt-2 border-t border-[#C98A2E]/25 space-y-2 max-h-56 overflow-y-auto pr-1">
                {unmarkedClasses.map((item) => (
                  <div
                    key={item.key}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF7F0]/90 border border-[#E4DAC7]"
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
