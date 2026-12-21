import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BellOff,
  BellRing,
  CalendarX2,
  Check,
  CheckCircle2,
  Loader2,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { buildNotificationPromptCopy } from '../../utils/notificationPrompt';
import { isIosNonStandalone } from '../../utils/pushNotifications';
import { getMascotSrc } from '../../data/mascotBondData';

export default function NotificationPromptModal({
  isOpen,
  state,
  subjectSummary,
  todayIso,
  onEnable,
  onDismiss,
}) {
  const [lockScreenStyle, setLockScreenStyle] = useState(
    state?.notifications?.lockScreenStyle === 'discreet' ? 'discreet' : 'companion'
  );
  const [frequency, setFrequency] = useState(
    state?.notifications?.frequency === '3x' ? '3x' : '2x'
  );
  const [status, setStatus] = useState('idle'); // 'idle' | 'subscribing' | 'success' | 'blocked'
  const [showIosSteps, setShowIosSteps] = useState(false);

  const iosNonStandalone = useMemo(() => isIosNonStandalone(), []);

  useEffect(() => {
    if (!isOpen) return;
    setStatus('idle');
    setShowIosSteps(false);
    setLockScreenStyle(
      state?.notifications?.lockScreenStyle === 'discreet' ? 'discreet' : 'companion'
    );
    setFrequency(state?.notifications?.frequency === '3x' ? '3x' : '2x');
  }, [isOpen, state?.notifications?.lockScreenStyle, state?.notifications?.frequency]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && status !== 'subscribing') {
        onDismiss?.();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, status, onDismiss]);

  const copy = useMemo(
    () =>
      buildNotificationPromptCopy({
        state,
        subjectSummary,
        lockScreenStyle,
        frequency,
        todayIso,
      }),
    [state, subjectSummary, lockScreenStyle, frequency, todayIso]
  );

  const handlePrimaryClick = async () => {
    if (iosNonStandalone) {
      setShowIosSteps((v) => !v);
      return;
    }
    if (status === 'subscribing' || status === 'success') return;

    setStatus('subscribing');
    try {
      const res = await onEnable?.({ lockScreenStyle, frequency });
      if (res?.ok) {
        setStatus('success');
        return;
      }
      if (res?.reason === 'permission_denied') {
        setStatus('blocked');
        window.setTimeout(() => {
          onDismiss?.({ skipSnoozeIncrement: false });
        }, 2200);
        return;
      }
      setStatus('idle');
    } catch {
      setStatus('idle');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notif-prompt-heading"
          data-testid="notification-prompt-modal"
        >
          {/* Scrim */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => {
              if (status !== 'subscribing') onDismiss?.();
            }}
            className="fixed inset-0 bg-[#14190E]/40 dark:bg-black/60 backdrop-blur-[4px]"
          />

          {/* Modal / Mobile Bottom Sheet */}
          <motion.div
            initial={{ opacity: 0, y: 36, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="relative z-10 w-full sm:max-w-[440px] max-h-[92dvh] overflow-y-auto glass-liquid-modal rounded-t-[28px] sm:rounded-[28px] p-5 sm:p-6 pb-[calc(20px+env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl border border-white/60 dark:border-white/15"
          >
            {/* Mobile Drag Handle */}
            <div className="sm:hidden flex justify-center -mt-1 mb-3">
              <div className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/25" />
            </div>

            {/* Close Button */}
            <button
              type="button"
              onClick={() => {
                if (status !== 'subscribing') onDismiss?.();
              }}
              aria-label="Close reminder prompt"
              className="absolute top-4 right-4 w-8 h-8 rounded-full glass-liquid-pill flex items-center justify-center text-[#4A5042] dark:text-[#C8D1B8] hover:text-[#161A11] dark:hover:text-[#F2ECE0] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Header */}
            <div className="pr-9 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#3F4F24] dark:text-[#9AC062]">
                <BellRing className="w-3.5 h-3.5" />
                <span>Smart Reminders</span>
              </div>
              <h2
                id="notif-prompt-heading"
                className="font-display font-medium text-[1.45rem] sm:text-[1.6rem] leading-tight tracking-[-0.02em] text-[#161A11] dark:text-[#F2ECE0]"
              >
                {copy.headline}
              </h2>
              <p className="text-[13px] leading-relaxed text-[#434A3C] dark:text-[#BCC5AE]">
                {copy.subline}
              </p>
            </div>

            {/* Hero: Interactive Live Lock-Screen Preview Card */}
            <div className="mt-5 rounded-[22px] p-3.5 bg-gradient-to-br from-[#232A1B]/[0.07] via-[#3F4F24]/[0.05] to-[#B5741A]/[0.07] dark:from-white/[0.06] dark:via-[#8FB359]/[0.06] dark:to-black/20 border border-black/[0.07] dark:border-white/[0.10]">
              <p className="text-[10px] font-mono-num uppercase tracking-[0.14em] text-[#5C6152] dark:text-[#A5AE98] mb-2 px-0.5 flex items-center justify-between gap-2">
                <span>Live Lock-Screen Preview</span>
                <span className="truncate">{copy.scheduleHint}</span>
              </p>

              <AnimatePresence mode="wait">
                <motion.div
                  key={`${copy.style}-${copy.frequency}`}
                  initial={{ opacity: 0, y: 6, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.985 }}
                  transition={{ duration: 0.18 }}
                  className="rounded-2xl bg-white/80 dark:bg-[#1B2016]/88 backdrop-blur-md border border-white/80 dark:border-white/15 shadow-[0_8px_24px_-8px_rgba(22,26,17,0.18)] px-3.5 py-3 flex items-start gap-3"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center overflow-hidden shrink-0 ring-1 ring-black/10 dark:ring-white/15 ${
                      copy.showCompanionAvatar
                        ? 'bg-[#EDE6D9] dark:bg-[#272E20]'
                        : 'bg-[#0B1020]'
                    }`}
                  >
                    {copy.showCompanionAvatar ? (
                      <img
                        src={getMascotSrc(copy.companionId, 'wink.png')}
                        alt=""
                        className="w-9 h-9 object-contain select-none"
                      />
                    ) : (
                      <img
                        src="/notif-icon.png"
                        alt="Bunkly"
                        className="w-full h-full object-cover select-none"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold text-[#161A11] dark:text-[#F2ECE0] truncate">
                        {copy.previewTitle}
                      </p>
                      <span className="text-[10px] font-mono-num text-[#68705C] dark:text-[#98A38B] shrink-0">
                        {copy.previewTime}
                      </span>
                    </div>
                    <p className="text-[12px] leading-snug text-[#3A4133] dark:text-[#D1D9C5] mt-0.5">
                      {copy.previewBody}
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>

              {/* Compact 2-Pill Toggles Right Below Preview */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C6152] dark:text-[#A5AE98] px-1">
                    Style
                  </span>
                  <div className="inline-flex w-full rounded-full bg-black/[0.05] dark:bg-white/[0.08] p-0.5">
                    {[
                      { id: 'companion', label: 'Companion' },
                      { id: 'discreet', label: 'Discreet' },
                    ].map((opt) => {
                      const active = lockScreenStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLockScreenStyle(opt.id)}
                          className={`flex-1 min-h-[30px] px-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                            active
                              ? 'glass-jewel-olive shadow-xs'
                              : 'text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C6152] dark:text-[#A5AE98] px-1">
                    Daily Limit
                  </span>
                  <div className="inline-flex w-full rounded-full bg-black/[0.05] dark:bg-white/[0.08] p-0.5">
                    {[
                      { id: '2x', label: '2x / day' },
                      { id: '3x', label: '3x / day' },
                    ].map((opt) => {
                      const active = frequency === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFrequency(opt.id)}
                          className={`flex-1 min-h-[30px] px-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                            active
                              ? 'glass-jewel-olive shadow-xs'
                              : 'text-[#4A5042] dark:text-[#A5AE98] hover:text-[#161A11] dark:hover:text-[#F2ECE0]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Zero-Spam Trust Strip */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-[11px] font-medium text-[#4A5042] dark:text-[#B4BDA6]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5 text-[#3F4F24] dark:text-[#9AC062]" />
                <span>Max 2–3/day</span>
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <CalendarX2 className="w-3.5 h-3.5 text-[#3F4F24] dark:text-[#9AC062]" />
                <span>Skips Sundays &amp; holidays</span>
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <BellOff className="w-3.5 h-3.5 text-[#3F4F24] dark:text-[#9AC062]" />
                <span>Silent once logged</span>
              </span>
            </div>

            {/* Optional iOS Safari 2-Step Guide */}
            <AnimatePresence>
              {iosNonStandalone && showIosSteps && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-3.5 rounded-2xl p-3 bg-[#B5741A]/10 dark:bg-[#E2A84B]/12 border border-[#B5741A]/25 text-xs text-[#6B430C] dark:text-[#F3CA7E] space-y-1.5">
                    <p className="font-semibold flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                      <span>Two quick steps on iPhone Safari:</span>
                    </p>
                    <p className="inline-flex items-center gap-1.5 leading-snug">
                      <span className="font-mono-num font-bold">1.</span>
                      <span>
                        Tap the <Share className="inline w-3.5 h-3.5 mx-0.5 -mt-0.5" /> Share icon at the bottom.
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5 leading-snug">
                      <span className="font-mono-num font-bold">2.</span>
                      <span>Scroll down and tap &ldquo;Add to Home Screen&rdquo;.</span>
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Blocked Feedback Note */}
            {status === 'blocked' && (
              <p className="mt-3 text-center text-xs text-[#872E1B] dark:text-[#F29C89] leading-snug">
                Notifications were blocked — you can re-enable them anytime in your browser site settings.
              </p>
            )}

            {/* Action Area */}
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={handlePrimaryClick}
                disabled={status === 'subscribing' || status === 'success'}
                className="w-full min-h-[48px] px-5 rounded-full glass-jewel-olive text-sm font-semibold flex items-center justify-center gap-2 shadow-[0_10px_24px_-10px_rgba(63,79,36,0.55)] cursor-pointer disabled:cursor-default active:scale-[0.99] transition-transform"
              >
                {status === 'subscribing' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Turning on…</span>
                  </>
                ) : status === 'success' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>You&apos;re all set!</span>
                  </>
                ) : iosNonStandalone ? (
                  <>
                    <Smartphone className="w-4 h-4" />
                    <span>How to Enable on iPhone (2 steps)</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Turn On Smart Reminders</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (status !== 'subscribing') onDismiss?.();
                }}
                className="w-full py-2 text-xs font-medium text-[#6B7260] dark:text-[#98A38B] hover:text-[#161A11] dark:hover:text-[#F2ECE0] transition-colors cursor-pointer"
              >
                Maybe later
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
