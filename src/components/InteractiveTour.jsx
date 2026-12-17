import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import { useMascot } from '../context/MascotContext';
import { getAllMascotStickers, getMascotSrc } from '../data/mascotBondData';
import { BLUSH_HALO_STICKERS, getTourSteps } from '../data/tourSteps';

const TOUR_FINISH_HEARTS = [
  { left: '12%', top: '34%', hx: '-10px', hx2: '-16px', delay: '0ms', size: 11, color: '#D96B84' },
  { left: '78%', top: '28%', hx: '10px', hx2: '16px', delay: '120ms', size: 12, color: '#E8859A' },
  { left: '22%', top: '18%', hx: '-6px', hx2: '-12px', delay: '220ms', size: 10, color: '#C76B7E' },
  { left: '84%', top: '54%', hx: '8px', hx2: '14px', delay: '280ms', size: 11, color: '#D96B84' },
  { left: '52%', top: '12%', hx: '4px', hx2: '8px', delay: '180ms', size: 12, color: '#D99B26' },
];

const RESOLVE_DEADLINE_MS = 2000;
const RESOLVE_POLL_MS = 100;
const SAFETY_CONTINUE_MS = 6000;

const toSelectorList = (selectorInput) =>
  Array.isArray(selectorInput)
    ? selectorInput.filter(Boolean)
    : selectorInput
    ? [selectorInput]
    : [];

function normalizeMascotPath(mascot, companionId = 'girl') {
  return getMascotSrc(companionId, mascot || 'wave.png');
}

function triggerHapticTick() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  } catch {
    // Ignore unsupported platforms
  }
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

/**
 * Checks layout visibility only (never rejects below-the-fold elements where rect.top > vh).
 */
function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') {
    return false;
  }
  if (
    el.offsetParent === null &&
    style.position !== 'fixed' &&
    !isFixedPositionContext(el)
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function findVisibleTarget(selectors) {
  const list = toSelectorList(selectors);
  for (const selector of list) {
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

function findMatchingContextElement(selectors, targetEl) {
  const list = toSelectorList(selectors);
  for (const selector of list) {
    try {
      const matches = document.querySelectorAll(selector);
      for (const node of matches) {
        if (isElementVisible(node) && targetEl && node.contains(targetEl)) {
          return node;
        }
      }
    } catch {
      // Ignore malformed selector
    }
  }
  return null;
}

function clampPaddedRect(rect, pad, vw, vh) {
  const left = Math.max(0, rect.left - pad);
  const top = Math.max(0, rect.top - pad);
  const right = Math.min(vw, rect.right + pad);
  const bottom = Math.min(vh, rect.bottom + pad);
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function computeDesktopCardPosition(focusRect, holeRect, vw, vh) {
  const cardW = Math.min(385, vw - 32);
  const estH = 196;
  const margin = 16;
  const gap = 16;
  const anchor = focusRect || holeRect;

  if (!anchor) {
    return {
      left: Math.round((vw - cardW) / 2),
      top: Math.round((vh - estH) / 2),
      width: cardW,
    };
  }

  const refForSide = holeRect && holeRect.height > vh * 0.55 ? holeRect : anchor;
  const spaceLeft = refForSide.left - margin - gap;
  const spaceRight = vw - refForSide.right - margin - gap;
  const spaceBelow = vh - anchor.bottom - margin - gap;
  const spaceAbove = anchor.top - margin - gap;

  let left = anchor.left + anchor.width / 2 - cardW / 2;
  let top = anchor.bottom + gap;

  if (holeRect && holeRect.right > vw * 0.58 && holeRect.bottom > vh * 0.5 && spaceLeft >= cardW) {
    left = holeRect.left - cardW - gap;
    top = Math.min(Math.max(margin, holeRect.bottom - estH), vh - estH - margin);
  } else if (holeRect && holeRect.height > vh * 0.55 && spaceLeft >= cardW) {
    left = holeRect.left - cardW - gap;
    top = Math.min(Math.max(margin, holeRect.top + 32), vh - estH - margin);
  } else if (spaceBelow >= estH) {
    top = anchor.bottom + gap;
  } else if (spaceAbove >= estH) {
    top = anchor.top - estH - gap;
  } else if (spaceLeft >= cardW) {
    left = refForSide.left - cardW - gap;
    top = anchor.top + anchor.height / 2 - estH / 2;
  } else if (spaceRight >= cardW) {
    left = refForSide.right + gap;
    top = anchor.top + anchor.height / 2 - estH / 2;
  } else {
    top = anchor.top + anchor.height / 2 > vh * 0.5 ? margin + 68 : vh - estH - margin;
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
  const maskId = `tour-mask-${useId().replace(/:/g, '')}`;
  const mascotCtx = useMascot();
  const companionId = mascotCtx?.companionId || 'girl';
  const activeSteps = useMemo(() => getTourSteps(companionId), [companionId]);
  const activeStepsRef = useRef(activeSteps);
  activeStepsRef.current = activeSteps;

  const [stepIndex, setStepIndex] = useState(0);
  const [phase, setPhase] = useState('prompt'); // 'prompt' | 'reacted'
  const [status, setStatus] = useState('resolving'); // 'resolving' | 'ready' | 'fallback'
  const [showSafetyContinue, setShowSafetyContinue] = useState(false);
  const [isMobileView, setIsMobileView] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [mobilePlaceTop, setMobilePlaceTop] = useState(false);
  const [compactMobile, setCompactMobile] = useState(false);

  // Latest callbacks & state mirrors in refs so effects never re-run on parent/context object churn
  const callbacksRef = useRef({});
  callbacksRef.current = {
    onStartTour,
    onSkipTour,
    onCompleteTour,
    onCloseNotices,
    onRevertTourAttendance,
    onStepChange,
    setTourRevealCompanion: mascotCtx?.setTourRevealCompanion,
    setHubOpen: mascotCtx?.setHubOpen,
  };

  const stepIndexRef = useRef(0);
  stepIndexRef.current = stepIndex;
  const phaseRef = useRef('prompt');
  phaseRef.current = phase;
  const statusRef = useRef('resolving');
  statusRef.current = status;

  // DOM & geometry refs (mutated directly in RAF during scroll/resize — zero re-renders)
  const targetElRef = useRef(null);
  const contextElRef = useRef(null);
  const revealElRef = useRef(null);

  const svgCutoutRef = useRef(null);
  const ringRef = useRef(null);
  const tapHereRef = useRef(null);
  const tapChevUpRef = useRef(null);
  const tapChevDownRef = useRef(null);
  const stripTopRef = useRef(null);
  const stripBottomRef = useRef(null);
  const stripLeftRef = useRef(null);
  const stripRightRef = useRef(null);
  const cardRef = useRef(null);

  const geomRef = useRef({ hole: null, ring: null });
  const rafGeomRef = useRef(0);
  const morphEnabledRef = useRef(true);
  const lastMobileTopRef = useRef(null);
  const didMarkAttendanceRef = useRef(false);
  const advancingRef = useRef(false);
  const scrolledKeyRef = useRef('');
  const wasOpenRef = useRef(false);
  const lastEnteredStepRef = useRef(-1);
  const deadlineRef = useRef(0);

  const advanceTimerRef = useRef(null);
  const pollTimerRef = useRef(null);
  const mutationObserverRef = useRef(null);
  const safetyTimerRef = useRef(null);

  const currentStep = isOpen ? activeSteps[stepIndex] || null : null;
  const isClickStep =
    Boolean(currentStep) &&
    (currentStep.action === 'click' || currentStep.advanceOn === 'click');

  const clearResolutionTimers = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (mutationObserverRef.current) {
      mutationObserverRef.current.disconnect();
      mutationObserverRef.current = null;
    }
  }, []);

  const clearAllTourTimers = useCallback(() => {
    clearResolutionTimers();
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, [clearResolutionTimers]);

  // Direct DOM painter (runs inside RAF with zero React re-renders)
  const applyGeomToDom = useCallback((allowMorph) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw < 768;
    const morphVal = allowMorph ? 'true' : 'false';

    const hole = geomRef.current.hole;
    const ring = geomRef.current.ring;
    const currentStatus = statusRef.current;
    const step = activeStepsRef.current[stepIndexRef.current] || null;
    const curPhase = phaseRef.current;
    const isStepClick =
      Boolean(step) && (step.action === 'click' || step.advanceOn === 'click');
    const isReadyWithHole = currentStatus === 'ready' && Boolean(hole);

    const svgRect = svgCutoutRef.current;
    if (svgRect) {
      svgRect.setAttribute('data-tour-morph', morphVal);
      if (isReadyWithHole) {
        svgRect.setAttribute('x', String(hole.left));
        svgRect.setAttribute('y', String(hole.top));
        svgRect.setAttribute('width', String(hole.width));
        svgRect.setAttribute('height', String(hole.height));
      } else {
        svgRect.setAttribute('width', '0');
        svgRect.setAttribute('height', '0');
      }
    }

    const ringEl = ringRef.current;
    if (ringEl) {
      ringEl.setAttribute('data-tour-morph', morphVal);
      if (currentStatus === 'ready' && ring) {
        ringEl.style.opacity = '1';
        ringEl.style.top = `${ring.top}px`;
        ringEl.style.left = `${ring.left}px`;
        ringEl.style.width = `${ring.width}px`;
        ringEl.style.height = `${ring.height}px`;
      } else {
        ringEl.style.opacity = '0';
      }
    }

    const tapEl = tapHereRef.current;
    if (tapEl) {
      const showTap =
        currentStatus === 'ready' &&
        Boolean(ring) &&
        curPhase === 'prompt' &&
        isStepClick;
      if (showTap) {
        const placeAbove = ring.top > 38;
        const top = placeAbove ? ring.top - 28 : Math.min(vh - 30, ring.bottom + 6);
        const left = Math.min(Math.max(12, ring.left + ring.width / 2 - 42), vw - 104);
        tapEl.style.opacity = '1';
        tapEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(Math.max(8, top))}px, 0)`;
        if (tapChevUpRef.current && tapChevDownRef.current) {
          tapChevUpRef.current.style.display = placeAbove ? 'none' : 'inline-block';
          tapChevDownRef.current.style.display = placeAbove ? 'inline-block' : 'none';
        }
      } else {
        tapEl.style.opacity = '0';
      }
    }

    // 4 transparent click-blocker strips strictly outside cutout (disabled in fallback mode)
    const sTop = stripTopRef.current;
    const sBot = stripBottomRef.current;
    const sLeft = stripLeftRef.current;
    const sRight = stripRightRef.current;
    if (sTop && sBot && sLeft && sRight) {
      if (isReadyWithHole) {
        sTop.style.cssText = `top:0;left:0;right:0;height:${hole.top}px;`;
        sBot.style.cssText = `top:${hole.bottom}px;left:0;right:0;bottom:0;`;
        sLeft.style.cssText = `top:${hole.top}px;left:0;width:${hole.left}px;height:${hole.height}px;`;
        sRight.style.cssText = `top:${hole.top}px;left:${hole.right}px;right:0;height:${hole.height}px;`;
      } else if (currentStatus === 'resolving') {
        sTop.style.cssText = 'inset:0;';
        sBot.style.cssText = 'width:0;height:0;';
        sLeft.style.cssText = 'width:0;height:0;';
        sRight.style.cssText = 'width:0;height:0;';
      } else {
        // Fallback mode: do not block page or card interaction
        sTop.style.cssText = 'width:0;height:0;pointer-events:none;';
        sBot.style.cssText = 'width:0;height:0;pointer-events:none;';
        sLeft.style.cssText = 'width:0;height:0;pointer-events:none;';
        sRight.style.cssText = 'width:0;height:0;pointer-events:none;';
      }
    }

    // Desktop floating popover glide transform
    const cardEl = cardRef.current;
    if (cardEl) {
      if (!mobile) {
        const pos =
          currentStatus === 'fallback'
            ? computeDesktopCardPosition(null, null, vw, vh)
            : computeDesktopCardPosition(ring, hole, vw, vh);
        cardEl.style.width = `${pos.width}px`;
        cardEl.style.transform = `translate3d(${pos.left}px, ${pos.top}px, 0)`;
      } else {
        cardEl.style.width = '';
        cardEl.style.transform = '';
      }
    }
  }, []);

  const measureGeometry = useCallback(
    (allowMorph) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nextMobile = vw < 768;
      setIsMobileView((prev) => (prev === nextMobile ? prev : nextMobile));

      const currentStatus = statusRef.current;
      if (currentStatus !== 'ready') {
        geomRef.current = { hole: null, ring: null };
        applyGeomToDom(false);
        return;
      }

      if (phaseRef.current === 'reacted') {
        const rEl = revealElRef.current;
        if (rEl && rEl.isConnected) {
          const rev = clampPaddedRect(rEl.getBoundingClientRect(), 8, vw, vh);
          geomRef.current = { hole: rev, ring: rev };
        }
        applyGeomToDom(allowMorph);
        return;
      }

      const tEl = targetElRef.current;
      const cEl = contextElRef.current;
      if (!tEl || !tEl.isConnected) return;
      const tPadded = clampPaddedRect(tEl.getBoundingClientRect(), 8, vw, vh);
      let hole = tPadded;
      if (cEl && cEl.isConnected && cEl.contains(tEl)) {
        const cPadded = clampPaddedRect(cEl.getBoundingClientRect(), 10, vw, vh);
        hole = cPadded;
      }
      geomRef.current = { hole, ring: tPadded };
      applyGeomToDom(allowMorph);
    },
    [applyGeomToDom]
  );

  const scheduleGeomSync = useCallback(
    (allowMorph) => {
      morphEnabledRef.current = allowMorph;
      if (rafGeomRef.current) return;
      rafGeomRef.current = requestAnimationFrame(() => {
        rafGeomRef.current = 0;
        measureGeometry(morphEnabledRef.current);
      });
    },
    [measureGeometry]
  );

  const scrollAndPredictDock = useCallback((scrollEl, contextOrRevealEl, step) => {
    if (!scrollEl || !scrollEl.isConnected) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw < 768;
    const isShortMobile = mobile && vh <= 700;

    const topMargin = 96;
    const bottomMargin = mobile ? (isShortMobile ? 132 : 148) : 136;
    const rect = scrollEl.getBoundingClientRect();
    const isFixed = isFixedPositionContext(scrollEl);

    let deltaY = 0;
    if (!isFixed && (rect.top < topMargin || rect.bottom > vh - bottomMargin)) {
      const safeHeight = Math.max(80, vh - topMargin - bottomMargin);
      const desiredDeltaY =
        rect.height > safeHeight
          ? rect.top - (topMargin + 10)
          : rect.top + rect.height / 2 - (topMargin + safeHeight / 2);

      const maxScrollY = Math.max(0, document.documentElement.scrollHeight - vh);
      const clampedScrollY = Math.max(
        0,
        Math.min(maxScrollY, window.scrollY + desiredDeltaY)
      );
      deltaY = clampedScrollY - window.scrollY;
      if (Math.abs(deltaY) > 2) {
        window.scrollTo({ top: clampedScrollY, behavior: 'smooth' });
      }
    }

    if (rect.left < 16 || rect.right > vw - 16) {
      scrollEl.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }

    if (mobile) {
      if (step?.dockPosition === 'top') {
        lastMobileTopRef.current = true;
        setMobilePlaceTop(true);
        setCompactMobile(false);
        return;
      }
      const predTargetTop = rect.top - deltaY;
      const predTargetBottom = rect.bottom - deltaY;
      const spaceTop = predTargetTop;
      const spaceBottom = vh - predTargetBottom;

      // 40px deadzone hysteresis prevents top <-> bottom bouncing mid-scroll
      let nextTop = lastMobileTopRef.current;
      if (spaceTop > spaceBottom + 40) {
        nextTop = true;
      } else if (spaceBottom > spaceTop + 40) {
        nextTop = false;
      } else if (nextTop === null) {
        nextTop = predTargetTop + rect.height / 2 > vh * 0.5;
      }
      lastMobileTopRef.current = nextTop;
      setMobilePlaceTop(Boolean(nextTop));

      if (isShortMobile) {
        const checkEl = contextOrRevealEl || scrollEl;
        const cRect = checkEl.getBoundingClientRect();
        const predTop = cRect.top - deltaY;
        const predBottom = cRect.bottom - deltaY;
        const dockBandTop = nextTop ? 12 : vh - 138;
        const dockBandBottom = nextTop ? 138 : vh - 12;
        const overlaps =
          Math.min(predBottom, dockBandBottom) - Math.max(predTop, dockBandTop) > 6;
        setCompactMobile(overlaps);
      } else {
        setCompactMobile(false);
      }
    } else {
      setCompactMobile(false);
    }
  }, []);

  const enterStepSideEffects = useCallback((index) => {
    if (lastEnteredStepRef.current === index) return;
    lastEnteredStepRef.current = index;
    const step = activeStepsRef.current[index];
    if (!step) return;
    step?.onEnter?.();
    callbacksRef.current.setTourRevealCompanion?.(Boolean(step.revealCompanion));
    if (step.closeHubOnEnter) {
      callbacksRef.current.setHubOpen?.(false);
    }
  }, []);

  const goToStep = useCallback(
    (nextIndex) => {
      clearAllTourTimers();

      const stepsList = activeStepsRef.current;
      const prevStep = stepsList[stepIndexRef.current];
      if (prevStep?.closeNoticesOnExit && nextIndex > stepIndexRef.current) {
        callbacksRef.current.onCloseNotices?.();
      }

      if (nextIndex >= stepsList.length) {
        lastEnteredStepRef.current = -1;
        callbacksRef.current.setTourRevealCompanion?.(false);
        callbacksRef.current.setHubOpen?.(false);
        callbacksRef.current.onCompleteTour?.();
        return;
      }

      advancingRef.current = false;
      scrolledKeyRef.current = '';
      targetElRef.current = null;
      contextElRef.current = null;
      revealElRef.current = null;
      geomRef.current = { hole: null, ring: null };
      lastMobileTopRef.current = null;

      phaseRef.current = 'prompt';
      statusRef.current = 'resolving';
      stepIndexRef.current = nextIndex;

      setShowSafetyContinue(false);
      setPhase('prompt');
      setStatus('resolving');
      setStepIndex(nextIndex);
      applyGeomToDom(false);

      enterStepSideEffects(nextIndex);
    },
    [clearAllTourTimers, applyGeomToDom, enterStepSideEffects]
  );

  const handleSkipOrEscape = useCallback(() => {
    clearAllTourTimers();
    triggerHapticTick();
    lastEnteredStepRef.current = -1;
    callbacksRef.current.onCloseNotices?.();
    callbacksRef.current.setTourRevealCompanion?.(false);
    callbacksRef.current.setHubOpen?.(false);
    if (didMarkAttendanceRef.current) {
      didMarkAttendanceRef.current = false;
      callbacksRef.current.onRevertTourAttendance?.();
    }
    callbacksRef.current.onSkipTour?.();
  }, [clearAllTourTimers]);

  // Ref mirrors for helper functions so step-resolution effect depends ONLY on [isOpen, stepIndex, phase]
  const goToStepRef = useRef(goToStep);
  goToStepRef.current = goToStep;
  const scrollAndPredictDockRef = useRef(scrollAndPredictDock);
  scrollAndPredictDockRef.current = scrollAndPredictDock;
  const scheduleGeomSyncRef = useRef(scheduleGeomSync);
  scheduleGeomSyncRef.current = scheduleGeomSync;
  const applyGeomToDomRef = useRef(applyGeomToDom);
  applyGeomToDomRef.current = applyGeomToDom;
  const handleSkipRef = useRef(handleSkipOrEscape);
  handleSkipRef.current = handleSkipOrEscape;

  // Report current step ID upstream without causing parent/context churn resets
  useEffect(() => {
    callbacksRef.current.onStepChange?.(
      isOpen ? activeStepsRef.current[stepIndex]?.id || null : null
    );
  }, [isOpen, stepIndex]);

  // Preload all 18 active mascot sprites for instant frame-0 swaps
  useEffect(() => {
    if (!showWelcome && !isOpen) return;
    getAllMascotStickers(companionId).forEach((src) => {
      const img = new Image();
      img.src = src;
      img.decode?.().catch(() => {});
    });
  }, [showWelcome, isOpen, companionId]);

  // Cleanup only on component unmount
  useEffect(() => {
    return () => {
      clearAllTourTimers();
      if (rafGeomRef.current) {
        cancelAnimationFrame(rafGeomRef.current);
        rafGeomRef.current = 0;
      }
      callbacksRef.current.setTourRevealCompanion?.(false);
      callbacksRef.current.setHubOpen?.(false);
    };
  }, [clearAllTourTimers]);

  // Reset cleanly ONLY when `isOpen` flips false <-> true
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      lastEnteredStepRef.current = -1;
      didMarkAttendanceRef.current = false;
      goToStepRef.current(0);
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      lastEnteredStepRef.current = -1;
      clearAllTourTimers();
      advancingRef.current = false;
      scrolledKeyRef.current = '';
      targetElRef.current = null;
      contextElRef.current = null;
      revealElRef.current = null;
      geomRef.current = { hole: null, ring: null };
      lastMobileTopRef.current = null;
      statusRef.current = 'resolving';
      setStatus('resolving');
      setShowSafetyContinue(false);
      callbacksRef.current.setTourRevealCompanion?.(false);
      callbacksRef.current.setHubOpen?.(false);
    }
  }, [isOpen, clearAllTourTimers]);

  // Escape key cancels safely & reverts Step 2 test mark if still pending
  useEffect(() => {
    if (!isOpen && !showWelcome) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSkipRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showWelcome]);

  // Core Target / Reveal DOM Resolver — strictly keyed by [isOpen, stepIndex, phase]
  useEffect(() => {
    if (!isOpen) return undefined;
    const step = activeStepsRef.current[stepIndex];
    if (!step) return undefined;

    clearResolutionTimers();
    let cancelled = false;
    let settled = false;
    deadlineRef.current = Date.now() + RESOLVE_DEADLINE_MS;

    if (phase === 'prompt') {
      advancingRef.current = false;
      if (step.requiresDidMarkAttendance && !didMarkAttendanceRef.current) {
        goToStepRef.current(stepIndex + 1);
        return undefined;
      }

      statusRef.current = 'resolving';
      setStatus('resolving');

      const tryResolvePrompt = () => {
        if (cancelled || settled) return true;
        const tEl = findVisibleTarget(step.targetSelector || step.selectors);
        if (!tEl) return false;

        settled = true;
        const cEl = step.contextSelector
          ? findMatchingContextElement(step.contextSelector, tEl)
          : null;
        targetElRef.current = tEl;
        contextElRef.current = cEl;
        statusRef.current = 'ready';
        setStatus('ready');

        const key = `${stepIndex}_${step.id}_prompt`;
        if (scrolledKeyRef.current !== key) {
          scrolledKeyRef.current = key;
          scrollAndPredictDockRef.current(tEl, cEl || tEl, step);
        }
        scheduleGeomSyncRef.current(true);
        return true;
      };

      // Synchronous immediate attempt first before starting polling / observer
      if (tryResolvePrompt()) {
        return () => {
          cancelled = true;
        };
      }

      const observer = new MutationObserver(() => {
        if (tryResolvePrompt()) {
          clearResolutionTimers();
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
      });

      const pollId = window.setInterval(() => {
        if (cancelled || settled) {
          clearResolutionTimers();
          return;
        }
        if (tryResolvePrompt()) {
          clearResolutionTimers();
          return;
        }
        if (Date.now() >= deadlineRef.current) {
          settled = true;
          clearResolutionTimers();
          if (step.optional) {
            goToStepRef.current(stepIndex + 1);
          } else {
            statusRef.current = 'fallback';
            setStatus('fallback');
            geomRef.current = { hole: null, ring: null };
            applyGeomToDomRef.current(false);
          }
        }
      }, RESOLVE_POLL_MS);

      mutationObserverRef.current = observer;
      pollTimerRef.current = pollId;

      return () => {
        cancelled = true;
        clearResolutionTimers();
      };
    }

    // phase === 'reacted'
    const tryResolveReveal = () => {
      if (cancelled || settled) return true;
      const rEl =
        findVisibleTarget(step.reaction?.revealSelector) ||
        findVisibleTarget(step.contextSelector) ||
        findVisibleTarget(step.targetSelector);
      if (!rEl) return false;

      settled = true;
      revealElRef.current = rEl;
      statusRef.current = 'ready';
      setStatus('ready');

      const key = `${stepIndex}_${step.id}_reacted`;
      if (scrolledKeyRef.current !== key) {
        scrolledKeyRef.current = key;
        scrollAndPredictDockRef.current(rEl, rEl, step);
      }
      scheduleGeomSyncRef.current(true);
      return true;
    };

    if (tryResolveReveal()) {
      return () => {
        cancelled = true;
      };
    }

    const observer = new MutationObserver(() => {
      if (tryResolveReveal()) {
        clearResolutionTimers();
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    });

    const pollId = window.setInterval(() => {
      if (cancelled || settled) {
        clearResolutionTimers();
        return;
      }
      if (tryResolveReveal()) {
        clearResolutionTimers();
        return;
      }
      if (Date.now() >= deadlineRef.current) {
        settled = true;
        clearResolutionTimers();
        statusRef.current = 'fallback';
        setStatus('fallback');
        geomRef.current = { hole: null, ring: null };
        applyGeomToDomRef.current(false);
      }
    }, RESOLVE_POLL_MS);

    mutationObserverRef.current = observer;
    pollTimerRef.current = pollId;

    return () => {
      cancelled = true;
      clearResolutionTimers();
    };
  }, [isOpen, stepIndex, phase, clearResolutionTimers]);

  // Re-sync geometry whenever status flips cleanly (e.g. ready / fallback)
  useEffect(() => {
    if (!isOpen) return;
    scheduleGeomSyncRef.current(status === 'ready');
  }, [isOpen, status]);

  // 6-second gentle manual "Continue →" safety link on click steps
  useEffect(() => {
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (!isOpen || status !== 'ready' || phase !== 'prompt' || !isClickStep) {
      setShowSafetyContinue(false);
      return undefined;
    }
    setShowSafetyContinue(false);
    const id = window.setTimeout(() => {
      setShowSafetyContinue(true);
    }, SAFETY_CONTINUE_MS);
    safetyTimerRef.current = id;
    return () => {
      clearTimeout(id);
      if (safetyTimerRef.current === id) safetyTimerRef.current = null;
    };
  }, [isOpen, status, phase, isClickStep, stepIndex]);

  // Zero-lag scroll/resize/ResizeObserver tracking (locks transition during scroll!)
  useEffect(() => {
    if (!isOpen) return undefined;

    const onScrollOrResize = () => {
      svgCutoutRef.current?.setAttribute('data-tour-morph', 'false');
      ringRef.current?.setAttribute('data-tour-morph', 'false');
      scheduleGeomSyncRef.current(false);
    };

    const resizeObserver = new ResizeObserver(() => {
      scheduleGeomSyncRef.current(false);
    });
    resizeObserver.observe(document.body);

    window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('orientationchange', onScrollOrResize, { passive: true });

    return () => {
      if (rafGeomRef.current) {
        cancelAnimationFrame(rafGeomRef.current);
        rafGeomRef.current = 0;
      }
      resizeObserver.disconnect();
      window.removeEventListener('scroll', onScrollOrResize, { capture: true });
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('orientationchange', onScrollOrResize);
    };
  }, [isOpen]);

  // Document-level capture-phase click detection (handles re-rendered/multiple matching pills)
  useEffect(() => {
    if (!isOpen || status !== 'ready' || phase !== 'prompt' || !currentStep || !isClickStep) {
      return undefined;
    }

    const selectors = toSelectorList(
      currentStep.targetSelector || currentStep.selectors
    );
    if (selectors.length === 0) return undefined;

    const onCaptureClick = (e) => {
      if (advancingRef.current) return;
      const clickTarget = e.target;
      if (!(clickTarget instanceof Element)) return;
      if (clickTarget.closest('[data-tour-ui="true"]')) return;

      const matched = selectors.some((sel) => {
        try {
          return Boolean(clickTarget.closest(sel));
        } catch {
          return false;
        }
      });
      if (!matched) return;

      advancingRef.current = true;
      triggerHapticTick();
      if (tapHereRef.current) tapHereRef.current.style.opacity = '0';

      if (currentStep.marksAttendance) {
        didMarkAttendanceRef.current = true;
      }
      if (currentStep.clearsMarkedAttendance) {
        didMarkAttendanceRef.current = false;
      }

      if (currentStep.reaction) {
        advanceTimerRef.current = window.setTimeout(() => {
          statusRef.current = 'resolving';
          phaseRef.current = 'reacted';
          setStatus('resolving');
          setPhase('reacted');
        }, 180);
      } else {
        advanceTimerRef.current = window.setTimeout(() => {
          goToStepRef.current(stepIndex + 1);
        }, 280);
      }
    };

    document.addEventListener('click', onCaptureClick, true);
    return () => document.removeEventListener('click', onCaptureClick, true);
  }, [isOpen, status, phase, stepIndex, currentStep, isClickStep]);

  if (typeof document === 'undefined') return null;

  const welcomeFirstName =
    mascotCtx?.firstName && mascotCtx.firstName !== 'cutie' ? mascotCtx.firstName : '';
  const isReacted = phase === 'reacted' && Boolean(currentStep?.reaction);
  const activeMascot = currentStep
    ? normalizeMascotPath(isReacted ? currentStep.reaction.mascot : currentStep.mascot, companionId)
    : getMascotSrc(companionId, 'wave.png');
  const rawTitle = currentStep
    ? isReacted
      ? currentStep.reaction.title
      : currentStep.title
    : '';
  const rawCopy = currentStep
    ? isReacted
      ? currentStep.reaction.copy
      : currentStep.copy
    : '';
  const activeTitle = rawTitle.replace(/\{name\}/g, welcomeFirstName || 'cutie');
  const activeCopy = rawCopy.replace(/\{name\}/g, welcomeFirstName || 'cutie');

  // In fallback mode on click steps, expose a Next button so the user is never blocked
  const rawAction = currentStep ? (isReacted ? 'next' : currentStep.action) : 'next';
  const activeAction =
    status === 'fallback' && rawAction === 'click' ? 'next' : rawAction;

  const progressPct = currentStep
    ? Math.round(((stepIndex + 1) / activeSteps.length) * 100)
    : 0;
  const canonicalActiveMascot = getMascotSrc('girl', activeMascot);
  const showBlushHalo = BLUSH_HALO_STICKERS.has(canonicalActiveMascot);
  const showFinishSparkles = currentStep?.action === 'finish' && !isReacted;

  return createPortal(
    <AnimatePresence>
      {/* 1. Flirty Brand-New User Welcome Card */}
      {showWelcome && !isOpen && (
        <motion.div
          key="tour_welcome_modal"
          role="dialog"
          aria-modal="true"
          aria-label="Interactive tour welcome"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 glass-modal-scrim"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 14, rotate: -1.5 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ type: 'spring', stiffness: 320, damping: 22 }}
            className="w-full max-w-md glass-liquid-modal rounded-[28px] p-5 flex items-center gap-4"
          >
            <div className="relative shrink-0 flex items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-20 h-20 rounded-full bg-rose-300/25 blur-md"
              />
              <img
                src={getMascotSrc(companionId, 'wave.png')}
                alt="Anime guide waving"
                className="tour-mascot-pop tour-mascot-float relative w-24 h-28 object-contain select-none"
                style={{
                  filter:
                    'drop-shadow(0 2px 0 rgba(255,253,248,0.95)) drop-shadow(0 8px 16px rgba(28,34,20,0.16))',
                }}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div>
                <h2 className="font-display font-medium text-lg leading-snug text-[#161A11]">
                  {companionId === 'boy'
                    ? welcomeFirstName
                      ? `Saved a seat right here, ${welcomeFirstName}~`
                      : 'Saved a seat right here~'
                    : welcomeFirstName
                    ? `Well, well, ${welcomeFirstName}... look who finally came to see me~`
                    : 'Well, well... look who finally came to see me~'}
                </h2>
                <p className="text-xs text-[#434A3C] mt-1 leading-relaxed">
                  {companionId === 'boy'
                    ? 'Give me 60 seconds to show you around. I’ll guard your 75%... and keep every boring lecture entertaining.'
                    : 'Give me 60 seconds alone with you. I’ll guard your 75%... and make it dangerously hard to stop thinking about me.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    triggerHapticTick();
                    callbacksRef.current.onStartTour?.();
                  }}
                  className="glass-jewel-olive min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 active:scale-[0.97] transition-transform"
                >
                  <span>I’m All Yours</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHapticTick();
                    callbacksRef.current.onSkipTour?.();
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-full text-xs font-medium text-[#5C6152] hover:text-[#161A11] cursor-pointer active:scale-[0.97] transition-transform"
                >
                  Playing Hard to Get
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* 2. 60fps Hybrid SVG Mask Spotlight & Persistent Visual-Novel Speech Card */}
      {isOpen && currentStep && (
        <motion.div
          key="tour_active_overlay"
          initial={{ opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="fixed inset-0 z-[115] pointer-events-none"
          role="dialog"
          aria-live="polite"
          aria-label={`Tour step: ${activeTitle}`}
        >
          {/* 4 Lightweight Click-Blocker Strips Strictly Outside Cutout */}
          <div
            ref={stripTopRef}
            aria-hidden="true"
            className="fixed z-[115] pointer-events-auto bg-transparent"
          />
          <div
            ref={stripBottomRef}
            aria-hidden="true"
            className="fixed z-[115] pointer-events-auto bg-transparent"
          />
          <div
            ref={stripLeftRef}
            aria-hidden="true"
            className="fixed z-[115] pointer-events-auto bg-transparent"
          />
          <div
            ref={stripRightRef}
            aria-hidden="true"
            className="fixed z-[115] pointer-events-auto bg-transparent"
          />

          {/* Single Fullscreen SVG <mask> Visual Dimmer (always pointer-events-none) */}
          <svg
            aria-hidden="true"
            className="fixed inset-0 z-[116] w-full h-full pointer-events-none"
          >
            <defs>
              <mask id={maskId}>
                <rect x="0" y="0" width="100%" height="100%" fill="white" />
                <rect
                  ref={svgCutoutRef}
                  data-tour-morph="true"
                  x="0"
                  y="0"
                  width="0"
                  height="0"
                  rx="16"
                  ry="16"
                  fill="black"
                />
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              mask={`url(#${maskId})`}
              fill={
                isReacted || status !== 'ready'
                  ? 'rgba(20, 25, 14, 0.14)'
                  : 'rgba(20, 25, 14, 0.36)'
              }
              style={{ transition: 'fill 280ms ease' }}
            />
          </svg>

          {/* Morphing Focus / Reaction Ring */}
          <div
            ref={ringRef}
            data-tour-morph="true"
            aria-hidden="true"
            style={{ opacity: 0 }}
            className={
              isReacted
                ? 'fixed z-[117] pointer-events-none rounded-2xl ring-2 ring-[#B5741A]/75 shadow-[0_0_24px_rgba(181,116,26,0.22)]'
                : 'fixed z-[117] pointer-events-none rounded-2xl ring-2 ring-[#3F4F24] shadow-[0_0_0_4px_rgba(237,230,217,0.85)]'
            }
          />

          {/* Smart "Tap here" Micro-Pointer Pill */}
          <div
            ref={tapHereRef}
            aria-hidden="true"
            style={{ opacity: 0, top: 0, left: 0 }}
            className="fixed z-[117] pointer-events-none transition-opacity duration-150"
          >
            <span className="tour-tap-bob inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#3F4F24] text-[#FCF9F2] text-[10px] font-semibold tracking-wide shadow-md whitespace-nowrap">
              <span>Tap here</span>
              <ChevronUp ref={tapChevUpRef} style={{ display: 'none' }} className="w-3 h-3" />
              <ChevronDown ref={tapChevDownRef} className="w-3 h-3" />
            </span>
          </div>

          {/* Continuously Mounted Liquid Glass Speech Card (always top z-[125] with data-tour-ui) */}
          <div
            ref={cardRef}
            data-tour-ui="true"
            className={`pointer-events-auto z-[125] glass-liquid-modal rounded-[24px] overflow-visible tour-card-glide ${
              isMobileView
                ? `fixed inset-x-3 max-w-md mx-auto ${
                    compactMobile ? 'p-2.5 pt-3' : 'p-3.5 pt-4'
                  } ${
                    status === 'fallback'
                      ? 'top-1/2 -translate-y-1/2'
                      : mobilePlaceTop
                      ? 'top-[max(0.75rem,env(safe-area-inset-top))]'
                      : 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
                  }`
                : 'fixed top-0 left-0 p-4 pt-5'
            }`}
          >
            {/* Smooth Animated Top Step Progress Strip */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[3px] rounded-t-[24px] overflow-hidden bg-[#3F4F24]/12"
            >
              <div
                style={{ width: `${progressPct}%` }}
                className="h-full bg-[#3F4F24] rounded-r-full transition-[width] duration-350 ease-out"
              />
            </div>

            <div className="flex items-center gap-3 sm:gap-3.5">
              {/* Pre-Decoded Mascot Sprite + Expression Pop + Idle Float */}
              <div className="relative shrink-0 flex items-center justify-center">
                {showBlushHalo && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute rounded-full bg-rose-300/35 blur-md ${
                      isMobileView ? 'w-16 h-16 -mt-3' : 'w-24 h-24'
                    }`}
                  />
                )}
                {showFinishSparkles && (
                  <>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 120 120"
                      className="tour-sparkle-burst pointer-events-none absolute -inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)]"
                    >
                      <path d="M18 22 L21 14 L24 22 L32 25 L24 28 L21 36 L18 28 L10 25 Z" fill="#D99B26" />
                      <path d="M98 18 L100 12 L102 18 L108 20 L102 22 L100 28 L98 22 L92 20 Z" fill="#E8A935" />
                      <path d="M104 82 L106 76 L108 82 L114 84 L108 86 L106 92 L104 86 L98 84 Z" fill="#D99B26" />
                      <circle cx="14" cy="78" r="3" fill="#E5989B" />
                    </svg>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-visible"
                    >
                      {TOUR_FINISH_HEARTS.map((h, idx) => (
                        <svg
                          key={idx}
                          viewBox="0 0 24 24"
                          width={h.size}
                          height={h.size}
                          fill={h.color}
                          style={{
                            position: 'absolute',
                            left: h.left,
                            top: h.top,
                            animationDelay: h.delay,
                            '--hx': h.hx,
                            '--hx2': h.hx2,
                          }}
                          className="tour-heart-particle"
                        >
                          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                        </svg>
                      ))}
                    </div>
                  </>
                )}

                <div
                  key={`${currentStep.id}_${phase}_${activeMascot}`}
                  className="tour-mascot-pop"
                >
                  <img
                    src={activeMascot}
                    alt={activeTitle}
                    className={`tour-mascot-float relative shrink-0 object-contain select-none ${
                      isMobileView
                        ? compactMobile
                          ? 'w-[66px] h-[66px] -mt-3'
                          : 'w-[76px] h-[76px] -mt-4'
                        : 'w-[108px] h-[108px]'
                    }`}
                    style={{
                      filter:
                        'drop-shadow(0 2px 0 rgba(255,253,248,0.95)) drop-shadow(0 8px 16px rgba(28,34,20,0.16))',
                    }}
                  />
                </div>
              </div>

              {/* Inner Text Content Swap (card frame stays stably mounted) */}
              <div className="min-w-0 flex-1">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`${currentStep.id}_${phase}`}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#3F4F24]/12 text-[#3F4F24]">
                        Step {currentStep.stepLabel}
                      </span>
                      <button
                        type="button"
                        onClick={handleSkipOrEscape}
                        className="min-h-[40px] sm:min-h-[32px] inline-flex items-center text-[11px] font-medium text-[#5C6152] hover:text-[#161A11] cursor-pointer px-2 active:scale-[0.97] transition-transform"
                      >
                        Skip
                      </button>
                    </div>

                    <h3 className="font-display font-medium text-sm sm:text-base text-[#161A11] leading-snug">
                      {activeTitle}
                    </h3>

                    <p className="text-xs text-[#434A3C] leading-snug">
                      {activeCopy}
                    </p>

                    <div className="pt-1 flex items-center justify-end gap-2.5 flex-wrap">
                      {activeAction === 'click' ? (
                        <>
                          {showSafetyContinue && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHapticTick();
                                goToStep(stepIndex + 1);
                              }}
                              className="text-[11px] font-medium text-[#5C6152] hover:text-[#161A11] underline underline-offset-2 cursor-pointer transition-opacity duration-300"
                            >
                              Continue →
                            </button>
                          )}
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#3F4F24]/12 border border-[#3F4F24]/30 text-[11px] font-semibold text-[#3F4F24]">
                            <span>
                              {status === 'resolving'
                                ? 'Loading view…'
                                : 'Tap the highlighted spot'}
                            </span>
                          </span>
                        </>
                      ) : activeAction === 'finish' ? (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHapticTick();
                            goToStep(stepIndex + 1);
                          }}
                          className="glass-jewel-olive min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition-transform"
                        >
                          <span>{currentStep.finishLabel || 'See You Soon ✨'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHapticTick();
                            goToStep(stepIndex + 1);
                          }}
                          className="glass-jewel-olive min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition-transform"
                        >
                          <span>Next</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
