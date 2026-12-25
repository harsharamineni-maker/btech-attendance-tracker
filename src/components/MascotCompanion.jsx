import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BookHeart,
  CheckCircle2,
  Flame,
  Gift,
  Heart,
  Lock,
  MessageCircleHeart,
  Send,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { useMascot } from '../context/MascotContext';
import { getAllMascotStickers, getMascotSrc, interpolateMascotText } from '../data/mascotBondData';
import { QUICK_CHAT_STARTERS } from '../utils/quickChat';

const HEART_VFX_SEEDS = [
  { left: '16%', top: '38%', hx: '-10px', hx2: '-18px', delay: '0ms', size: 12, color: '#D96B84' },
  { left: '42%', top: '24%', hx: '6px', hx2: '12px', delay: '90ms', size: 14, color: '#E8859A' },
  { left: '68%', top: '34%', hx: '12px', hx2: '20px', delay: '150ms', size: 11, color: '#C76B7E' },
  { left: '28%', top: '54%', hx: '-6px', hx2: '-12px', delay: '210ms', size: 10, color: '#E89EB0' },
  { left: '58%', top: '50%', hx: '8px', hx2: '15px', delay: '260ms', size: 13, color: '#D96B84' },
  { left: '48%', top: '16%', hx: '-4px', hx2: '4px', delay: '310ms', size: 11, color: '#D99B26' },
];

function HeartBurstOverlay({ burstKey }) {
  if (!burstKey) return null;
  return (
    <div
      key={burstKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-visible"
    >
      {HEART_VFX_SEEDS.map((h, idx) => (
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
  );
}

const ORB_POS_KEY = 'bunkly_companion_orb_pos_v1';

function readStoredOrbPos() {
  try {
    const raw = localStorage.getItem(ORB_POS_KEY);
    if (!raw) return { side: 'right', topPct: 72 };
    const parsed = JSON.parse(raw);
    const side = parsed?.side === 'left' ? 'left' : 'right';
    const topPct = Number.isFinite(parsed?.topPct)
      ? Math.max(12, Math.min(86, parsed.topPct))
      : 72;
    return { side, topPct };
  } catch {
    return { side: 'right', topPct: 72 };
  }
}

function clampOrbTopPx(topPx, vh, isMobile) {
  const minTop = isMobile ? 76 : 82;
  const maxTop = Math.max(minTop + 40, vh - (isMobile ? 148 : 88));
  return Math.max(minTop, Math.min(maxTop, topPx));
}

export default function MascotCompanion() {
  const mascotCtx = useMascot();
  const activeCompanionId = mascotCtx?.companionId || 'girl';
  const [hubTab, setHubTab] = useState('chat'); // 'chat' | 'moments'
  const [activeEpisodeId, setActiveEpisodeId] = useState(null);
  const [episodeTurnIdx, setEpisodeTurnIdx] = useState(0);
  const [episodeReaction, setEpisodeReaction] = useState(null);
  const [episodeCompletedNow, setEpisodeCompletedNow] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );

  // Upfront preload & decode all 18 active mascot sprites so swaps are instantaneous
  useEffect(() => {
    getAllMascotStickers(activeCompanionId).forEach((src) => {
      const img = new Image();
      img.src = src;
      img.decode?.().catch(() => {});
    });
  }, [activeCompanionId]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (typeof document === 'undefined' || !mascotCtx) return null;

  const {
    companionId,
    switchCompanion,
    winBackPhrase,
    talkToLabel,
    bondInfo,
    firstName,
    mood,
    companionMood,
    rememberedFacts = [],
    deleteFact,
    dailyBet,
    suggestedChatChips = [],
    streak,
    todayProgress,
    secretClaimedToday,
    secretReadyToClaim,
    activeBubble,
    hubOpen,
    setHubOpen,
    currentMessage,
    repliesExpanded,
    heartBurstKey,
    ambientPose,
    hoverWhisper,
    unreadAlertDot,
    missedSummary,
    episodes = [],
    completedEpisodeIds = [],
    completeEpisode,
    dailyDare,
    chatQuotaRemaining = 6,
    isChatSending = false,
    sendQuickChat,
    isVisible,
    revealReplies,
    startNextBanter,
    selectReplyChoice,
    selectBanterChoice,
    selectQuickReply,
    triggerHeadpat,
    claimDailySecret,
    dismissBubble,
    pokeMascot,
    setBubbleHovered,
    jumpToYesterday,
  } = mascotCtx;

  const activeEpisode = activeEpisodeId
    ? episodes.find((ep) => ep.id === activeEpisodeId) || null
    : null;
  const completedEpSet = new Set(completedEpisodeIds || []);

  const handleOpenEpisode = (ep) => {
    if (!ep || bondInfo.level < ep.unlockLevel) return;
    setActiveEpisodeId(ep.id);
    setEpisodeTurnIdx(0);
    setEpisodeReaction(null);
    setEpisodeCompletedNow(null);
  };

  const handleEpisodeChoice = (choice) => {
    if (!activeEpisode || !choice) return;
    const interpVars = { name: firstName, streak, level: bondInfo.level };
    setEpisodeReaction({
      sprite: choice.sprite,
      text: interpolateMascotText(choice.reply, interpVars),
    });
  };

  const handleAdvanceEpisode = () => {
    if (!activeEpisode) return;
    if (episodeTurnIdx + 1 < activeEpisode.turns.length) {
      setEpisodeTurnIdx((idx) => idx + 1);
      setEpisodeReaction(null);
      return;
    }
    const rewardRes = completeEpisode?.(activeEpisode);
    setEpisodeCompletedNow(rewardRes || { xpAwarded: 0 });
  };

  const handleQuickChatSubmit = async (rawText) => {
    const trimmed = String(rawText ?? chatInput).trim();
    if (!trimmed || isChatSending) return;
    setChatInput('');
    await sendQuickChat?.(trimmed);
  };

  const medallionSprite =
    (hubOpen && currentMessage?.mascot) ||
    activeBubble?.mascot ||
    ambientPose ||
    getMascotSrc(companionId, 'smirk.png');

  const ringColor = bondInfo.level >= 3 ? '#C76B7E' : '#3F4F24';
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0.06, bondInfo.progressPct / 100));

  const hubSprite =
    currentMessage?.mascot || ambientPose || getMascotSrc(companionId, 'smile.png');
  const hubTitle = currentMessage?.title || 'Hey there~';
  const hubCopy =
    currentMessage?.text || 'Ready to check today’s classes or sneak in a little chat?';
  const hubXpBadge = currentMessage?.xpBadge || null;

  // Magnetic edge-docked & vertically draggable orb state (iOS AssistiveTouch style)
  const [orbPos, setOrbPos] = useState(readStoredOrbPos);
  const [dragState, setDragState] = useState(null); // null | { x, y }
  const [orbHovered, setOrbHovered] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const orbDragRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    moved: false,
    curX: 0,
    curY: 0,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isMobileVp = viewport.w < 768;
  const orbSize = isMobileVp ? 56 : 64;
  const edgeMargin = isMobileVp ? 4 : 8;
  const restingTopPx = clampOrbTopPx(
    (orbPos.topPct / 100) * viewport.h - orbSize / 2,
    viewport.h,
    isMobileVp
  );
  const isTucked = !dragState && !orbHovered && !activeBubble && !hubOpen;

  const handleOrbPointerDown = useCallback((e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const d = orbDragRef.current;
    d.active = true;
    d.pointerId = e.pointerId;
    d.startX = e.clientX;
    d.startY = e.clientY;
    d.curX = e.clientX;
    d.curY = e.clientY;
    d.moved = false;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  }, []);

  const handleOrbPointerMove = useCallback(
    (e) => {
      const d = orbDragRef.current;
      if (!d.active || d.pointerId !== e.pointerId) return;
      const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      if (dist >= 6) d.moved = true;
      if (!d.moved) return;
      d.curX = e.clientX;
      d.curY = e.clientY;
      const clampedY = clampOrbTopPx(e.clientY - orbSize / 2, viewport.h, isMobileVp);
      const clampedX = Math.max(8, Math.min(viewport.w - orbSize - 8, e.clientX - orbSize / 2));
      setDragState({ x: clampedX, y: clampedY });
    },
    [orbSize, viewport.h, viewport.w, isMobileVp]
  );

  const handleOrbPointerUp = useCallback(
    (e) => {
      const d = orbDragRef.current;
      if (!d.active || (e && d.pointerId !== null && d.pointerId !== e.pointerId)) return;
      try {
        e?.currentTarget?.releasePointerCapture?.(d.pointerId);
      } catch {
        // Ignore
      }
      const wasMoved = d.moved;
      d.active = false;
      d.pointerId = null;
      d.moved = false;

      if (wasMoved) {
        const nextSide = d.curX < viewport.w / 2 ? 'left' : 'right';
        const clampedTop = clampOrbTopPx(d.curY - orbSize / 2, viewport.h, isMobileVp);
        const nextTopPct = Math.max(
          10,
          Math.min(88, ((clampedTop + orbSize / 2) / Math.max(1, viewport.h)) * 100)
        );
        const nextPos = { side: nextSide, topPct: Number(nextTopPct.toFixed(1)) };
        setOrbPos(nextPos);
        setDragState(null);
        try {
          localStorage.setItem(ORB_POS_KEY, JSON.stringify(nextPos));
        } catch {
          // Ignore storage failure
        }
      } else {
        setDragState(null);
        pokeMascot();
      }
    },
    [viewport.w, viewport.h, orbSize, isMobileVp, pokeMascot]
  );
  const replyChoices = Array.isArray(currentMessage?.replyChoices)
    ? currentMessage.replyChoices
    : [];
  const hasReplies = replyChoices.length > 0;
  const showExpandedReplies = hasReplies && repliesExpanded;
  const hasMessage = Boolean(currentMessage?.text);

  return createPortal(
    <div
      className={`fixed inset-0 z-[75] pointer-events-none transition-[opacity,transform] duration-200 ${
        isVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
      }`}
      aria-hidden={!isVisible}
    >
      {/* Fullscreen subtle scrim behind open Companion Sheet so underlying cards recede cleanly */}
      <AnimatePresence>
        {isVisible && hubOpen && !mascotCtx.tourRevealCompanion && (
          <motion.div
            key="mascot_companion_scrim"
            data-testid="companion-sheet-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setHubOpen(false)}
            className="pointer-events-auto fixed inset-0 bg-black/[0.14] dark:bg-black/[0.26]"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* 1. Expandable Two-Way Companion Hub Card */}
      <AnimatePresence>
        {isVisible && hubOpen && (
          <motion.div
            key="mascot_companion_hub"
            data-tour="mascot-hub"
            role="dialog"
            aria-label="Anime Mascot Companion Hub"
            initial={{ opacity: 0, y: 14, scale: 0.93 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="pointer-events-auto fixed right-3 md:right-6 bottom-[calc(9.6rem+env(safe-area-inset-bottom,0px))] md:bottom-[6.25rem] w-[min(350px,calc(100vw-24px))] max-h-[70dvh] overflow-y-auto overflow-x-hidden glass-slim-scroll lg-sheet liquid-glass-sheet rounded-[24px] p-3.5 shadow-2xl space-y-3"
          >
            {/* Header Strip: Bond Level, Animated XP Bar, Streak Flame, Close */}
            <div data-tour="mascot-bond-header" className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide truncate ${
                      bondInfo.level >= 3
                        ? 'bg-[#C76B7E]/15 text-[#9A4256] border border-[#C76B7E]/30'
                        : 'bg-[#3F4F24]/12 text-[#3F4F24] border border-[#3F4F24]/25'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">
                      Lvl {bondInfo.level} · {bondInfo.title}
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#B5741A]/12 text-[#8E5B12] font-mono-num text-[10px] font-semibold shrink-0">
                    <Flame className="w-2.5 h-2.5" />
                    <span>{streak}d</span>
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      switchCompanion(companionId === 'boy' ? 'girl' : 'boy', {
                        markSeen: true,
                        welcomeBubble: false,
                        showInHub: true,
                      })
                    }
                    title="Switch Companion"
                    aria-label="Switch Companion"
                    className="p-1.5 rounded-full text-[#5C6152] hover:text-[#161A11] hover:bg-[#3F4F24]/10 cursor-pointer shrink-0 transition-colors"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setHubOpen(false)}
                    aria-label="Close Companion Hub"
                    className="p-1 rounded-full text-[#5C6152] hover:text-[#161A11] cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-[#161A11]/8 overflow-hidden">
                  <div
                    style={{
                      width: `${bondInfo.progressPct}%`,
                      backgroundColor: ringColor,
                    }}
                    className="h-full rounded-full transition-[width] duration-500 ease-out"
                  />
                </div>
                <span className="font-mono-num text-[9px] text-[#5C6152] shrink-0">
                  {bondInfo.nextTitle ? `${bondInfo.xp}/${bondInfo.nextThreshold} XP` : `${bondInfo.xp} XP · MAX`}
                </span>
              </div>
            </div>

            {/* Interactive Mascot Stage + Speech + Gliding Segmented Chat / Moments Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-full glass-liquid-inset">
              <button
                type="button"
                onClick={() => {
                  setHubTab('chat');
                  setActiveEpisodeId(null);
                }}
                className={`relative flex-1 py-1 px-2.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer active:scale-[0.96] ${
                  hubTab === 'chat'
                    ? 'text-[#FCF9F2]'
                    : 'text-[#434A3C] hover:text-[#161A11]'
                }`}
              >
                {hubTab === 'chat' && (
                  <motion.span
                    layoutId="mascot-hub-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.85 }}
                    className="glass-jewel-olive absolute inset-0 rounded-full"
                  />
                )}
                <span className="relative z-10">Chat &amp; Check-In</span>
              </button>
              <button
                type="button"
                onClick={() => setHubTab('moments')}
                className={`relative flex-1 py-1 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-[0.96] ${
                  hubTab === 'moments'
                    ? 'text-[#FCF9F2]'
                    : 'text-[#434A3C] hover:text-[#161A11]'
                }`}
              >
                {hubTab === 'moments' && (
                  <motion.span
                    layoutId="mascot-hub-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.85 }}
                    className="glass-jewel-olive absolute inset-0 rounded-full"
                  />
                )}
                <BookHeart className="relative z-10 w-3 h-3" />
                <span className="relative z-10">Moments</span>
                <span className="relative z-10 font-mono-num text-[9px] opacity-80">
                  {completedEpisodeIds.length}/{episodes.length}
                </span>
              </button>
            </div>

            {hubTab === 'moments' ? (
              <div className="space-y-2.5">
                {activeEpisode ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveEpisodeId(null);
                          setEpisodeReaction(null);
                          setEpisodeCompletedNow(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3F4F24] hover:underline cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>All Moments</span>
                      </button>
                      <span className="font-mono-num text-[10px] font-semibold text-[#5C6152]">
                        {episodeCompletedNow
                          ? 'Complete'
                          : `Turn ${episodeTurnIdx + 1} / ${activeEpisode.turns.length}`}
                      </span>
                    </div>

                    {episodeCompletedNow ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-3">
                          <img
                            src={getMascotSrc(companionId, activeEpisode.closingSprite)}
                            alt={activeEpisode.title}
                            className="animate-mascot-breathe mascot-sprite-fade w-[80px] h-[86px] object-contain shrink-0 select-none"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-display font-medium text-sm text-[#161A11]">
                                {activeEpisode.title}
                              </p>
                              {episodeCompletedNow.xpAwarded > 0 && (
                                <span className="font-mono-num text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-[#3F4F24]/15 text-[#3F4F24]">
                                  +{episodeCompletedNow.xpAwarded} XP
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#434A3C] leading-snug">
                              {interpolateMascotText(activeEpisode.closingLine, {
                                name: firstName,
                                streak,
                                level: bondInfo.level,
                              })}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveEpisodeId(null)}
                          className="w-full glass-jewel-olive min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          Back to Moments
                        </button>
                      </div>
                    ) : (
                      (() => {
                        const turn = activeEpisode.turns[episodeTurnIdx];
                        const spriteKey = episodeReaction?.sprite || turn.sprite;
                        const textCopy =
                          episodeReaction?.text ||
                          interpolateMascotText(turn.line, {
                            name: firstName,
                            streak,
                            level: bondInfo.level,
                          });
                        return (
                          <div className="space-y-2.5">
                            <div className="flex items-center gap-3">
                              <div className="relative shrink-0">
                                <HeartBurstOverlay burstKey={heartBurstKey} />
                                <img
                                  key={`ep_${spriteKey}`}
                                  src={getMascotSrc(companionId, spriteKey)}
                                  alt={activeEpisode.title}
                                  className="animate-mascot-breathe mascot-sprite-fade w-[82px] h-[88px] object-contain select-none"
                                />
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="font-display font-medium text-xs text-[#3F4F24]">
                                  {activeEpisode.title}
                                </p>
                                <p className="text-xs text-[#161A11] leading-snug">{textCopy}</p>
                              </div>
                            </div>

                            {episodeReaction ? (
                              <button
                                type="button"
                                onClick={handleAdvanceEpisode}
                                className="w-full glass-jewel-olive min-h-[38px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <span>
                                  {episodeTurnIdx + 1 < activeEpisode.turns.length
                                    ? 'Continue'
                                    : 'Finish Moment (+25 XP)'}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <div className="flex flex-col gap-1.5">
                                {turn.choices.map((ch) => (
                                  <button
                                    key={ch.label}
                                    type="button"
                                    onClick={() => handleEpisodeChoice(ch)}
                                    className="w-full min-h-[36px] glass-liquid-pill px-3 py-1.5 rounded-xl text-left text-xs font-semibold text-[#161A11] hover:border-[#3F4F24]/55 cursor-pointer"
                                  >
                                    {ch.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[42dvh] overflow-y-auto overflow-x-hidden glass-slim-scroll pr-0.5">
                    {episodes.map((ep) => {
                      const isUnlocked = bondInfo.level >= ep.unlockLevel;
                      const isCompleted = completedEpSet.has(ep.id);
                      return (
                        <button
                          key={ep.id}
                          type="button"
                          disabled={!isUnlocked}
                          onClick={() => handleOpenEpisode(ep)}
                          className={`w-full text-left p-2.5 rounded-2xl border flex items-center gap-2.5 transition-all ${
                            isUnlocked
                              ? 'glass-liquid-pill border-[#3F4F24]/25 hover:border-[#3F4F24]/55 cursor-pointer'
                              : 'bg-[#161A11]/5 border-[#161A11]/10 opacity-75 cursor-not-allowed'
                          }`}
                        >
                          <img
                            src={getMascotSrc(companionId, ep.coverSprite)}
                            alt={ep.title}
                            className={`w-11 h-11 object-contain shrink-0 select-none ${
                              !isUnlocked ? 'blur-[2.5px] opacity-60' : ''
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <p
                                className={`font-display text-xs font-medium truncate ${
                                  isUnlocked ? 'text-[#161A11]' : 'text-[#5C6152]'
                                }`}
                              >
                                {isUnlocked ? ep.title : `Locked Moment · Lv.${ep.unlockLevel}`}
                              </p>
                              {isUnlocked ? (
                                isCompleted ? (
                                  <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-[#3F4F24] shrink-0">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Replay</span>
                                  </span>
                                ) : (
                                  <span className="font-mono-num text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-[#3F4F24]/15 text-[#3F4F24] shrink-0">
                                    +{ep.xpReward} XP
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-[#5C6152] shrink-0">
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>Unlock at Bond Lv. {ep.unlockLevel}</span>
                                </span>
                              )}
                            </div>
                            <p
                              className={`text-[11px] leading-snug line-clamp-2 ${
                                !isUnlocked ? 'blur-[2px] select-none text-[#5C6152]' : 'text-[#434A3C]'
                              }`}
                            >
                              {ep.teaser}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
            {/* Interactive Mascot Stage + Speech */}
            <div className="flex items-center gap-3">
              <div className="relative shrink-0 flex items-center justify-center">
                <HeartBurstOverlay burstKey={heartBurstKey} />
                <div
                  key={`hub_${hubSprite}_${hubTitle}`}
                  className="tour-mascot-pop"
                >
                  <img
                    src={hubSprite}
                    alt={hubTitle}
                    className="animate-mascot-breathe mascot-sprite-fade w-[88px] h-[94px] object-contain select-none"
                    style={{
                      filter:
                        'drop-shadow(0 2px 0 rgba(255,253,248,0.95)) drop-shadow(0 8px 14px rgba(28,34,20,0.16))',
                    }}
                  />
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-display font-medium text-sm text-[#161A11] leading-snug">
                    {hubTitle}
                  </p>
                  {hubXpBadge && (
                    <span className="font-mono-num text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-[#3F4F24]/15 text-[#3F4F24]">
                      {hubXpBadge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#434A3C] leading-snug">{hubCopy}</p>
              </div>
            </div>

            {dailyDare && !showExpandedReplies && (
              <div className="px-2.5 py-2 rounded-xl bg-[#3F4F24]/8 border border-[#3F4F24]/18 text-[11px] text-[#2F3A1C] leading-snug">
                <span className="font-semibold uppercase tracking-wider text-[9px] text-[#3F4F24] mr-1.5">
                  Today&apos;s Dare:
                </span>
                <span>{dailyDare.text}</span>
              </div>
            )}

            {dailyBet && !showExpandedReplies && (
              <div className="px-2.5 py-1.5 rounded-xl bg-[#B5741A]/10 dark:bg-[#E2A84B]/12 border border-[#B5741A]/25 text-[11px] text-[#6B430C] dark:text-[#F3CA7E] flex items-center justify-between gap-2">
                <span className="truncate">
                  <strong>Bet:</strong> {dailyBet.subjectName}
                  {dailyBet.slotTime ? ` · ${dailyBet.slotTime}` : ''}
                </span>
                <span className="font-mono-num text-[10px] font-semibold uppercase shrink-0">
                  {dailyBet.status === 'won'
                    ? 'Won ✓'
                    : dailyBet.status === 'lost'
                    ? 'Owe One'
                    : 'Pending'}
                </span>
              </div>
            )}

            {Array.isArray(rememberedFacts) && rememberedFacts.length > 0 && !showExpandedReplies && (
              <div className="space-y-1">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-[#5C6152] px-0.5">
                  What {companionId === 'boy' ? 'He' : 'She'} Remembers
                </p>
                <div className="flex flex-wrap gap-1">
                  {rememberedFacts.map((fact) => (
                    <span
                      key={fact.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-black/[0.045] dark:bg-white/[0.08] text-[#3E4537] dark:text-[#D5D8CC]"
                    >
                      <span className="truncate max-w-[160px]">{fact.text}</span>
                      <button
                        type="button"
                        onClick={() => deleteFact?.(fact.id)}
                        aria-label={`Forget ${fact.text}`}
                        className="opacity-60 hover:opacity-100 hover:text-[#AE422B] cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Sulking Recovery CTA when yesterday has missed logs */}
            {mood === 'sulking' && missedSummary.missedYesterdayCount > 0 && (
              <button
                type="button"
                onClick={jumpToYesterday}
                className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-[#B5741A]/15 border border-[#B5741A]/40 text-xs font-semibold text-[#7A4C0C] hover:bg-[#B5741A]/22 flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <span>
                  {winBackPhrase} (Log Yesterday · {missedSummary.missedYesterdayCount}) →
                </span>
              </button>
            )}

            {/* Thread-Continuous Contextual Reply Choices OR Action Pills */}
            {showExpandedReplies ? (
              <motion.div
                key={`replies_${currentMessage?.id || 'thread'}_${currentMessage?.threadDepth || 0}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="flex flex-col gap-1.5 pt-0.5"
              >
                {replyChoices.map((ch) => (
                  <button
                    key={ch.label}
                    type="button"
                    onClick={() => selectReplyChoice(ch)}
                    className="w-full min-h-[38px] glass-liquid-pill px-3 py-2 rounded-xl text-left text-xs font-semibold text-[#161A11] hover:border-[#3F4F24]/55 flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] transition-transform"
                  >
                    <span className="leading-snug">{ch.label}</span>
                    {ch.xp > 0 && (
                      <span className="font-mono-num text-[10px] text-[#3F4F24] shrink-0">
                        +{ch.xp} XP
                      </span>
                    )}
                  </button>
                ))}
              </motion.div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {hasReplies ? (
                  <button
                    type="button"
                    onClick={revealReplies}
                    className="flex-1 min-w-fit glass-liquid-pill min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-[#161A11] hover:border-[#3F4F24]/50 inline-flex items-center justify-center gap-1 cursor-pointer active:scale-[0.96] transition-transform whitespace-nowrap"
                  >
                    <MessageCircleHeart className="w-3.5 h-3.5 text-[#3F4F24] shrink-0" />
                    <span>Reply</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startNextBanter({ inBubble: false })}
                    className="flex-1 min-w-fit glass-jewel-olive min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer active:scale-[0.96] transition-transform whitespace-nowrap"
                  >
                    {hasMessage ? (
                      <>
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>New Topic</span>
                      </>
                    ) : (
                      <>
                        <MessageCircleHeart className="w-3.5 h-3.5 shrink-0" />
                        <span>{talkToLabel}</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  data-tour="mascot-blush-btn"
                  onClick={triggerHeadpat}
                  className="flex-1 min-w-fit glass-liquid-pill min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-[#9A4256] hover:border-[#C76B7E]/50 inline-flex items-center justify-center gap-1 cursor-pointer active:scale-[0.96] transition-transform whitespace-nowrap"
                >
                  <Heart className="w-3.5 h-3.5 text-[#C76B7E] shrink-0" />
                  <span>Blush</span>
                </button>

                <button
                  type="button"
                  onClick={claimDailySecret}
                  className={`flex-1 min-w-fit min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer active:scale-[0.96] transition-transform whitespace-nowrap ${
                    secretReadyToClaim
                      ? 'glass-jewel-olive animate-pulse'
                      : 'glass-liquid-pill text-[#3F4F24] hover:border-[#3F4F24]/50'
                  }`}
                >
                  {secretReadyToClaim ? (
                    <>
                      <Unlock className="w-3.5 h-3.5 shrink-0" />
                      <span>Claim Secret!</span>
                    </>
                  ) : (
                    <>
                      <Gift className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {secretClaimedToday
                          ? 'Daily Secret ✓'
                          : `Daily Secret (${todayProgress.todayLogged}/${todayProgress.todayTotal || 1})`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Multi-Turn Quick Chat Bar (10/day online + keyword-aware offline comebacks) */}
            {!showExpandedReplies && (
              <div className="pt-2 border-t border-[#161A11]/10 space-y-2">
                {Array.isArray(suggestedChatChips) && suggestedChatChips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {suggestedChatChips.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={isChatSending || chatQuotaRemaining <= 0}
                        onClick={() => handleQuickChatSubmit(chip)}
                        className="glass-liquid-pill px-2.5 py-1 rounded-full text-[10px] font-semibold text-[#161A11] dark:text-[#F2ECE0] hover:border-[#3F4F24]/55 disabled:opacity-45 cursor-pointer truncate active:scale-[0.96]"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    {QUICK_CHAT_STARTERS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        disabled={isChatSending || chatQuotaRemaining <= 0}
                        onClick={() => handleQuickChatSubmit(starter)}
                        className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#3F4F24]/10 text-[#3F4F24] hover:bg-[#3F4F24]/18 disabled:opacity-45 cursor-pointer truncate transition-colors"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono-num text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-[#161A11]/7 text-[#5C6152] shrink-0 whitespace-nowrap">
                    {!isOnline ? 'Offline' : `${chatQuotaRemaining} left`}
                  </span>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleQuickChatSubmit();
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    maxLength={180}
                    disabled={isChatSending || chatQuotaRemaining <= 0}
                    placeholder={
                      chatQuotaRemaining > 0
                        ? 'Say something...'
                        : 'Save some charm for tomorrow~'
                    }
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-full text-xs bg-white/70 border border-[#3F4F24]/20 text-[#161A11] placeholder:text-[#6B7062] focus:outline-none focus:border-[#3F4F24]/50 disabled:opacity-55"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim() || isChatSending || chatQuotaRemaining <= 0}
                    aria-label="Send quick chat"
                        className="p-2 rounded-full glass-jewel-olive disabled:opacity-40 cursor-pointer shrink-0 transition-opacity"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
              </div>
            )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Only show floating reaction bubble when explicitly user-triggered (never unsolicited over Dashboard cards) */}
      <AnimatePresence>
        {isVisible && !hubOpen && activeBubble && activeBubble.userTriggered && (
          <motion.div
            key={activeBubble.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 12, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            drag="x"
            dragConstraints={{ left: 0, right: 120 }}
            dragElastic={0.22}
            onDragEnd={(_, info) => {
              if (info.offset.x > 55) dismissBubble();
            }}
            onMouseEnter={() => setBubbleHovered(true)}
            onMouseLeave={() => setBubbleHovered(false)}
            onTouchStart={() => setBubbleHovered(true)}
            onTouchEnd={() => setBubbleHovered(false)}
            className="pointer-events-auto fixed right-3.5 md:right-6 bottom-[calc(9.5rem+env(safe-area-inset-bottom,0px))] md:bottom-[6.25rem] w-[min(325px,calc(100vw-28px))] glass-liquid-modal rounded-[22px] p-3.5 shadow-xl cursor-grab active:cursor-grabbing touch-pan-y space-y-2.5"
          >
            <div className="flex items-start gap-3">
              <div className="relative shrink-0 flex items-center justify-center">
                {activeBubble.heartBurst && <HeartBurstOverlay burstKey={heartBurstKey} />}
                <div
                  key={`${activeBubble.id}_${activeBubble.mascot}`}
                  className="tour-mascot-pop"
                >
                  <img
                    src={activeBubble.mascot}
                    alt={activeBubble.title}
                    className="w-14 h-16 object-contain select-none"
                    style={{
                      filter:
                        'drop-shadow(0 2px 0 rgba(255,253,248,0.95)) drop-shadow(0 6px 12px rgba(28,34,20,0.16))',
                    }}
                  />
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <p className="font-display font-medium text-sm text-[#161A11] leading-snug">
                      {activeBubble.title}
                    </p>
                    {activeBubble.xpGained > 0 && (
                      <span className="font-mono-num text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-[#3F4F24]/15 text-[#3F4F24]">
                        +{activeBubble.xpGained} XP
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={dismissBubble}
                    aria-label="Close companion message"
                    className="p-1 -mr-1 -mt-1 rounded-full text-[#5C6152] hover:text-[#161A11] cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-xs text-[#434A3C] leading-snug">
                  {activeBubble.copy}
                </p>

                {activeBubble.actionLabel && activeBubble.onAction && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={activeBubble.onAction}
                      className="glass-jewel-olive inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer active:scale-[0.97] transition-transform"
                    >
                      <span>{activeBubble.actionLabel}</span>
                      {!activeBubble.actionLabel.includes('→') &&
                        !activeBubble.actionLabel.includes('🎁') && (
                          <ArrowRight className="w-3 h-3" />
                        )}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Compact 1-Tap Live Quick-Reply Chips on Attendance & Missed-Day Bubbles */}
            {Array.isArray(activeBubble.quickReplies) &&
              activeBubble.quickReplies.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {activeBubble.quickReplies.map((qr) => (
                    <button
                      key={qr.label}
                      type="button"
                      onClick={() => selectQuickReply(qr)}
                      className="min-h-[34px] glass-liquid-pill px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#161A11] hover:border-[#3F4F24]/55 cursor-pointer active:scale-[0.97] transition-transform"
                    >
                      {qr.label}
                    </button>
                  ))}
                </div>
              )}

            {/* Inline Two-Way Reply Chips for Auto-Banter Bubbles */}
            {activeBubble.banterScene && (
              <div className="grid grid-cols-1 gap-1.5 pt-0.5">
                {activeBubble.banterScene.choices.map((ch) => (
                  <button
                    key={ch.label}
                    type="button"
                    onClick={() =>
                      selectBanterChoice(activeBubble.banterScene, ch, { fromBubble: true })
                    }
                    className="w-full min-h-[34px] glass-liquid-pill px-3 py-1.5 rounded-xl text-left text-[11px] font-semibold text-[#161A11] hover:border-[#3F4F24]/55 flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] transition-transform"
                  >
                    <span>{ch.label}</span>
                    <span className="font-mono-num text-[10px] text-[#3F4F24]">+{ch.xp} XP</span>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. Compact Magnetic Edge-Docked Orb with Hover Micro-Whisper & Bond Progress Ring */}
      {isVisible && !hubOpen && !activeBubble && hoverWhisper && (
        <div
          aria-live="polite"
          style={{
            top: `${Math.max(76, restingTopPx - 36)}px`,
            ...(orbPos.side === 'left' ? { left: 14 } : { right: 14 }),
          }}
          className="pointer-events-none fixed max-w-[200px] px-2.5 py-1 rounded-full glass-liquid-pill shadow-md text-[11px] font-medium text-[#161A11] whitespace-nowrap animate-mascot-breathe"
        >
          {hoverWhisper}
        </div>
      )}

      {!hubOpen && (
      <button
        type="button"
        data-tour="mascot-medallion"
        data-side={orbPos.side}
        data-tucked={isTucked ? 'true' : 'false'}
        data-dragging={dragState ? 'true' : 'false'}
        onPointerDown={handleOrbPointerDown}
        onPointerMove={handleOrbPointerMove}
        onPointerUp={handleOrbPointerUp}
        onPointerCancel={handleOrbPointerUp}
        onMouseEnter={() => setOrbHovered(true)}
        onMouseLeave={() => setOrbHovered(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            pokeMascot();
          }
        }}
        style={
          dragState
            ? {
                left: `${dragState.x}px`,
                top: `${dragState.y}px`,
                right: 'auto',
                bottom: 'auto',
              }
            : {
                top: `${restingTopPx}px`,
                ...(orbPos.side === 'left'
                  ? { left: `${edgeMargin}px`, right: 'auto' }
                  : { right: `${edgeMargin}px`, left: 'auto' }),
                bottom: 'auto',
              }
        }
        aria-label={`Open Mascot Companion Hub (Level ${bondInfo.level} ${bondInfo.title})`}
        title={`Lvl ${bondInfo.level} · ${bondInfo.title} (Drag edge to move)`}
        className={`companion-edge-orb fixed w-[56px] h-[56px] md:w-16 md:h-16 rounded-full glass-liquid-chrome glass-refract-chrome flex items-center justify-center cursor-grab active:cursor-grabbing touch-none ${
          isVisible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {/* Soft refractive halo behind companion sprite */}
        <span
          aria-hidden="true"
          className={`companion-glass-halo ${bondInfo.level >= 3 ? 'companion-glass-halo-rose' : ''}`}
        />
        {/* SVG Circular Bond Progress Ring */}
        <svg
          aria-hidden="true"
          viewBox="0 0 60 60"
          className="pointer-events-none absolute inset-0 w-full h-full -rotate-90"
        >
          <circle
            cx="30"
            cy="30"
            r={radius}
            fill="none"
            stroke="rgba(22, 26, 17, 0.08)"
            strokeWidth="2.5"
          />
          <circle
            cx="30"
            cy="30"
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 450ms ease, stroke 300ms ease' }}
          />
        </svg>

        <img
          src={medallionSprite}
          alt="Anime companion"
          className="animate-mascot-breathe mascot-sprite-fade w-11 h-11 md:w-12 md:h-12 object-contain select-none"
          style={{
            filter:
              'drop-shadow(0 1px 0 rgba(255,253,248,0.92)) drop-shadow(0 4px 8px rgba(28,34,20,0.16))',
          }}
        />

        {/* Dynamic Status Dot: Pink Heart for Secret Ready, Ochre Dot for Sulking/Notice (calm, non-distracting) */}
        {secretReadyToClaim ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#E2708B] ring-2 ring-[#FCF9F2] flex items-center justify-center"
          >
            <Heart className="w-2.5 h-2.5 text-white fill-white" />
          </span>
        ) : unreadAlertDot || (!hubOpen && activeBubble) ? (
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-[#B5741A] ring-2 ring-[#FCF9F2]"
          />
        ) : null}
      </button>
      )}
    </div>,
    document.body
  );
}
