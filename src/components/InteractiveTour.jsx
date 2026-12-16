import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, MousePointerClick } from 'lucide-react';
import { BLUSH_HALO_STICKERS, MASCOT_STICKERS, TOUR_STEPS } from '../data/tourSteps';

function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    Number(style.opacity) === 0
  ) {
    return false;
  }
  if (el.getClientRects().length === 0) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function resolveFirstVisibleElement(selectors) {
  if (!Array.isArray(selectors)) return null;
  for (const selector of selectors) {
    try {
      const matches = document.querySelectorAll(selector);
      for (const node of matches) {
        if (isElementVisible(node)) return node;
      }
    } catch {
      // Ignore malformed selector
    }
  }
  return null;
}

function isFixedPositionContext(el) {
  let curr = el;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    const pos = window.getComputedStyle(curr).position;
    if (pos === 'fixed' || pos === 'sticky') return true;
    curr = curr.parentElement;
  }
  return false;
}

function computeDesktopCardPosition(cutout, vw, vh) {
  const cardW = Math.min(385, vw - 32);
  const estH = 186;
  const margin = 16;
  const gap = 16;

  if (!cutout) {
    return {
      left: Math.round((vw - cardW) / 2),
      top: Math.round((vh - estH) / 2),
      width: cardW,
    };
  }

  const spaceLeft = cutout.left - margin - gap;
  const spaceRight = vw - cutout.right - margin - gap;
  const spaceBelow = vh - cutout.bottom - margin - gap;
  const spaceAbove = cutout.top - margin - gap;

  let left = cutout.left + cutout.width / 2 - cardW / 2;
  let top = cutout.bottom + gap;

  if (cutout.height > vh * 0.55 && spaceLeft >= cardW) {
    left = cutout.left - cardW - gap;
    top = Math.min(Math.max(margin, cutout.top + 32), vh - estH - margin);
  } else if (spaceBelow >= estH) {
    top = cutout.bottom + gap;
  } else if (spaceAbove >= estH) {
    top = cutout.top - estH - gap;
  } else if (spaceLeft >= cardW) {
    left = cutout.left - cardW - gap;
    top = cutout.top + cutout.height / 2 - estH / 2;
  } else if (spaceRight >= cardW) {
    left = cutout.right + gap;
    top = cutout.top + cutout.height / 2 - estH / 2;
  } else {
    top = cutout.top > vh * 0.45 ? margin + 64 : vh - estH - margin;
  }

  return {
    left: Math.round(Math.min(Math.max(margin, left), vw - cardW - margin)),
    top: Math.round(Math.min(Math.max(margin, top), vh - estH - margin)),
    width: cardW,
  };
}

export default function InteractiveTour({
  showWelcome = false,
  isOpen = false,
  onStartTour,
  onSkipTour,
  onCompleteTour,
  onCloseNotices,
  onRevertTourAttendance,
  onStepChange,
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetEl, setTargetEl] = useState(null);
  const [cutout, setCutout] = useState(null);
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1024,
    vh: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  const didMarkAttendanceRef = useRef(false);
  const advancingRef = useRef(false);
  const scrolledStepRef = useRef('');
  const advanceTimerRef = useRef(null);

  const currentStep = isOpen ? TOUR_STEPS[stepIndex] || null : null;

  useEffect(() => {
    onStepChange?.(isOpen ? currentStep?.id || null : null);
  }, [isOpen, currentStep?.id, onStepChange]);

  // Background-preload all 10 mascot stickers on mount
  useEffect(() => {
    if (!showWelcome && !isOpen) return;
    MASCOT_STICKERS.forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, [showWelcome, isOpen]);

  // Reset internal tour state cleanly on open/close
  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      setTargetEl(null);
      setCutout(null);
      didMarkAttendanceRef.current = false;
      advancingRef.current = false;
      scrolledStepRef.current = '';
    } else if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, [isOpen]);

  const handleSkipOrEscape = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    onCloseNotices?.();
    if (didMarkAttendanceRef.current) {
      didMarkAttendanceRef.current = false;
      onRevertTourAttendance?.();
    }
    onSkipTour?.();
  }, [onCloseNotices, onRevertTourAttendance, onSkipTour]);

  const advanceStep = useCallback(
    (fromIndex) => {
      const step = TOUR_STEPS[fromIndex];
      if (step?.closeNoticesOnExit) {
        onCloseNotices?.();
      }
      if (fromIndex >= TOUR_STEPS.length - 1) {
        onCompleteTour?.();
        return;
      }
      setTargetEl(null);
      setCutout(null);
      setStepIndex(fromIndex + 1);
    },
    [onCloseNotices, onCompleteTour]
  );

  // Escape key cancels safely & reverts Step 2 test mark if still pending
  useEffect(() => {
    if (!isOpen && !showWelcome) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSkipOrEscape();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showWelcome, handleSkipOrEscape]);

  // Visible-element resolver + async 2500ms wait + optional auto-skip
  useEffect(() => {
    if (!isOpen || !currentStep) return undefined;
    advancingRef.current = false;

    if (currentStep.requiresDidMarkAttendance && !didMarkAttendanceRef.current) {
      advanceStep(stepIndex);
      return undefined;
    }

    let cancelled = false;
    let found = false;

    const tryResolve = () => {
      if (cancelled || found) return;
      const el = resolveFirstVisibleElement(currentStep.selectors);
      if (el) {
        found = true;
        setTargetEl(el);
      }
    };

    tryResolve();

    const observer = new MutationObserver(() => tryResolve());
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    });

    const pollId = window.setInterval(tryResolve, 90);
    const timeoutId = window.setTimeout(() => {
      if (cancelled || found) return;
      if (currentStep.optional) {
        advanceStep(stepIndex);
      } else {
        setTargetEl(null);
        setCutout(null);
      }
    }, 2500);

    return () => {
      cancelled = true;
      observer.disconnect();
      clearInterval(pollId);
      clearTimeout(timeoutId);
    };
  }, [isOpen, stepIndex, currentStep, advanceStep]);

  // Auto-scroll non-fixed targets into the safe middle viewport zone + live cutout tracker
  useEffect(() => {
    if (!isOpen || !currentStep || !targetEl) {
      setCutout(null);
      return undefined;
    }

    const stepKey = `${stepIndex}_${currentStep.id}`;
    if (scrolledStepRef.current !== stepKey) {
      scrolledStepRef.current = stepKey;
      const rect = targetEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isFixed = isFixedPositionContext(targetEl);

      if (!isFixed && (rect.top < 88 || rect.bottom > vh - 130)) {
        targetEl.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'center',
        });
      } else if (rect.left < 16 || rect.right > vw - 16) {
        targetEl.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'center',
        });
      }
    }

    let rafId = 0;
    const measure = () => {
      if (!targetEl.isConnected) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const r = targetEl.getBoundingClientRect();
      const pad = 8;

      const left = Math.max(0, r.left - pad);
      const top = Math.max(0, r.top - pad);
      const right = Math.min(vw, r.right + pad);
      const bottom = Math.min(vh, r.bottom + pad);
      const width = Math.max(0, right - left);
      const height = Math.max(0, bottom - top);

      setViewport((prev) =>
        prev.vw === vw && prev.vh === vh ? prev : { vw, vh }
      );
      setCutout((prev) => {
        if (
          prev &&
          Math.abs(prev.left - left) < 0.5 &&
          Math.abs(prev.top - top) < 0.5 &&
          Math.abs(prev.width - width) < 0.5 &&
          Math.abs(prev.height - height) < 0.5
        ) {
          return prev;
        }
        return { left, top, right, bottom, width, height };
      });
    };

    measure();

    const burstEnd = performance.now() + 620;
    const tick = () => {
      measure();
      if (performance.now() < burstEnd) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(targetEl);
    resizeObserver.observe(document.body);

    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [isOpen, stepIndex, currentStep, targetEl]);

  // Capture-phase click listener for interactive click-to-advance steps
  useEffect(() => {
    if (!isOpen || !currentStep || currentStep.action !== 'click' || !targetEl) {
      return undefined;
    }

    const onCaptureClick = (e) => {
      if (advancingRef.current) return;
      if (!targetEl.contains(e.target)) return;

      advancingRef.current = true;
      if (currentStep.marksAttendance) {
        didMarkAttendanceRef.current = true;
      }
      if (currentStep.clearsMarkedAttendance) {
        didMarkAttendanceRef.current = false;
      }

      advanceTimerRef.current = window.setTimeout(() => {
        advanceStep(stepIndex);
      }, 280);
    };

    document.addEventListener('click', onCaptureClick, true);
    return () => document.removeEventListener('click', onCaptureClick, true);
  }, [isOpen, stepIndex, currentStep, targetEl, advanceStep]);

  if (typeof document === 'undefined') return null;

  // -------------------------------------------------------------------------
  // 1. Flirty Brand-New User Welcome Card
  // -------------------------------------------------------------------------
  if (showWelcome && !isOpen) {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Interactive tour welcome"
        className="fixed inset-0 z-[120] flex items-center justify-center p-4 glass-modal-scrim"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 14, rotate: -1.5 }}
          animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 22 }}
          className="w-full max-w-md glass-liquid-modal rounded-[28px] p-5 flex items-center gap-4"
        >
          <div className="relative shrink-0 flex items-center justify-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute w-20 h-20 rounded-full bg-rose-300/25 blur-md"
            />
            <motion.img
              src="/mascot/wave.png"
              alt="Anime guide waving"
              initial={{ y: 8, rotate: -4 }}
              animate={{ y: 0, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 280, damping: 17 }}
              className="relative w-24 h-28 object-contain drop-shadow-[0_10px_16px_rgba(31,36,24,0.18)] select-none"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <h2 className="font-display font-medium text-lg leading-snug text-[#161A11]">
                Oh, you finally came~ ✨
              </h2>
              <p className="text-xs text-[#434A3C] mt-1 leading-relaxed">
                Give me one minute? I’ll guard your 75%... and maybe steal a little space in your head.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={onStartTour}
                className="glass-jewel-olive px-4 py-2 rounded-full text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <span>I’m All Yours</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onSkipTour}
                className="px-2.5 py-2 rounded-full text-xs font-medium text-[#5C6152] hover:text-[#161A11] cursor-pointer"
              >
                Playing Hard to Get
              </button>
            </div>
          </div>
        </motion.div>
      </div>,
      document.body
    );
  }

  if (!isOpen || !currentStep) return null;

  // -------------------------------------------------------------------------
  // 2. Active Spotlight + Visual-Novel Speech Card
  // -------------------------------------------------------------------------
  const isMobile = viewport.vw < 768;
  const cutCenterY = cutout ? cutout.top + cutout.height / 2 : viewport.vh * 0.4;
  const mobilePlaceTop = isMobile && cutCenterY > viewport.vh * 0.5;
  const desktopPos = !isMobile
    ? computeDesktopCardPosition(cutout, viewport.vw, viewport.vh)
    : null;
  const progressPct = Math.round(((stepIndex + 1) / TOUR_STEPS.length) * 100);
  const showBlushHalo = BLUSH_HALO_STICKERS.has(currentStep.mascot);

  return createPortal(
    <div
      className="fixed inset-0 z-[120] pointer-events-none"
      role="dialog"
      aria-live="polite"
      aria-label={`Tour step: ${currentStep.title}`}
    >
      {/* 4-Strip Click-Through Spotlight Backdrop */}
      {cutout ? (
        <>
          <div
            aria-hidden="true"
            style={{ top: 0, left: 0, right: 0, height: `${cutout.top}px` }}
            className="fixed pointer-events-auto bg-[#14190E]/55 backdrop-blur-[2px]"
          />
          <div
            aria-hidden="true"
            style={{ top: `${cutout.bottom}px`, left: 0, right: 0, bottom: 0 }}
            className="fixed pointer-events-auto bg-[#14190E]/55 backdrop-blur-[2px]"
          />
          <div
            aria-hidden="true"
            style={{
              top: `${cutout.top}px`,
              left: 0,
              width: `${cutout.left}px`,
              height: `${cutout.height}px`,
            }}
            className="fixed pointer-events-auto bg-[#14190E]/55 backdrop-blur-[2px]"
          />
          <div
            aria-hidden="true"
            style={{
              top: `${cutout.top}px`,
              left: `${cutout.right}px`,
              right: 0,
              height: `${cutout.height}px`,
            }}
            className="fixed pointer-events-auto bg-[#14190E]/55 backdrop-blur-[2px]"
          />

          {/* Pulsing Rich Olive Spotlight Ring */}
          <div
            aria-hidden="true"
            style={{
              top: `${cutout.top}px`,
              left: `${cutout.left}px`,
              width: `${cutout.width}px`,
              height: `${cutout.height}px`,
            }}
            className="fixed pointer-events-none rounded-2xl ring-2 ring-[#3F4F24] shadow-[0_0_0_4px_rgba(237,230,217,0.85)] animate-pulse transition-all duration-150"
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-auto bg-[#14190E]/45 backdrop-blur-[2px]"
        />
      )}

      {/* Expressive Visual-Novel Mascot Speech Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${currentStep.id}_${currentStep.mascot}`}
          initial={{ opacity: 0, scale: 0.9, y: mobilePlaceTop ? -10 : 12, rotate: -2 }}
          animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: mobilePlaceTop ? -6 : 6 }}
          transition={{ type: 'spring', stiffness: 360, damping: 22 }}
          style={
            isMobile
              ? undefined
              : {
                  left: `${desktopPos.left}px`,
                  top: `${desktopPos.top}px`,
                  width: `${desktopPos.width}px`,
                }
          }
          className={`pointer-events-auto glass-liquid-modal rounded-[24px] overflow-visible ${
            isMobile
              ? `fixed inset-x-3 max-w-md mx-auto p-3.5 pt-4 ${
                  mobilePlaceTop
                    ? 'top-[max(0.75rem,env(safe-area-inset-top))]'
                    : 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
                }`
              : 'fixed p-4 pt-5'
          }`}
        >
          {/* Top-Edge Animated Progress Strip */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[3px] rounded-t-[24px] overflow-hidden bg-[#3F4F24]/12"
          >
            <motion.div
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}
              className="h-full bg-[#3F4F24] rounded-r-full"
            />
          </div>

          <div className="flex items-center gap-3 sm:gap-3.5">
            {/* Perched Mascot Sticker + Optional Soft Rose-Blush Halo */}
            <div className="relative shrink-0 flex items-center justify-center">
              {showBlushHalo && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute rounded-full bg-rose-300/35 blur-md ${
                    isMobile ? 'w-16 h-16 -mt-3' : 'w-24 h-24'
                  }`}
                />
              )}
              <motion.img
                src={currentStep.mascot}
                alt={currentStep.title}
                initial={{ scale: 0.84, y: 8, rotate: -4 }}
                animate={{ scale: 1, y: 0, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 340, damping: 18 }}
                className={`relative shrink-0 object-contain select-none drop-shadow-[0_8px_14px_rgba(31,36,24,0.18)] ${
                  isMobile ? 'w-[76px] h-[76px] -mt-4' : 'w-[108px] h-[108px]'
                }`}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-num text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#3F4F24]/12 text-[#3F4F24]">
                  Step {currentStep.stepLabel}
                </span>
                <button
                  type="button"
                  onClick={handleSkipOrEscape}
                  className="text-[11px] font-medium text-[#5C6152] hover:text-[#161A11] cursor-pointer px-1.5 py-0.5"
                >
                  Skip
                </button>
              </div>

              <h3 className="font-display font-medium text-sm sm:text-base text-[#161A11] leading-snug">
                {currentStep.title}
              </h3>

              <p className="text-xs text-[#434A3C] leading-snug">
                {currentStep.copy}
              </p>

              <div className="pt-1 flex items-center justify-end">
                {currentStep.action === 'click' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#3F4F24]/12 border border-[#3F4F24]/30 text-[11px] font-semibold text-[#3F4F24] animate-pulse">
                    <MousePointerClick className="w-3 h-3" />
                    <span>Tap the highlighted spot</span>
                  </span>
                ) : currentStep.action === 'finish' ? (
                  <button
                    type="button"
                    onClick={() => advanceStep(stepIndex)}
                    className="glass-jewel-olive px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Deal! ✨</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => advanceStep(stepIndex)}
                    className="glass-jewel-olive px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>,
    document.body
  );
}
