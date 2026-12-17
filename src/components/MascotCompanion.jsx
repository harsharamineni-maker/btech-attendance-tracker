import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeftRight, ArrowRight, Flame, Gift, Heart, MessageCircleHeart, Sparkles, Unlock, X } from 'lucide-react';
import { useMascot } from '../context/MascotContext';
import { getAllMascotStickers, getMascotSrc } from '../data/mascotBondData';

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

export default function MascotCompanion() {
  const mascotCtx = useMascot();
  const activeCompanionId = mascotCtx?.companionId || 'girl';

  // Upfront preload & decode all 18 active mascot sprites so swaps are instantaneous
  useEffect(() => {
    getAllMascotStickers(activeCompanionId).forEach((src) => {
      const img = new Image();
      img.src = src;
      img.decode?.().catch(() => {});
    });
  }, [activeCompanionId]);

  if (typeof document === 'undefined' || !mascotCtx) return null;

  const {
    companionId,
    switchCompanion,
    winBackPhrase,
    talkToLabel,
    bondInfo,
    mood,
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
    unreadAlertDot,
    missedSummary,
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
  const replyChoices = Array.isArray(currentMessage?.replyChoices)
    ? currentMessage.replyChoices
    : [];
  const hasReplies = replyChoices.length > 0;
  const showExpandedReplies = hasReplies && repliesExpanded;
  const hasMessage = Boolean(currentMessage?.text);

  return createPortal(
    <div
      className={`fixed inset-0 z-[75] pointer-events-none transition-all duration-300 ${
        isVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
      }`}
      aria-hidden={!isVisible}
    >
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
            className="pointer-events-auto fixed right-3 md:right-6 bottom-[calc(9.6rem+env(safe-area-inset-bottom,0px))] md:bottom-[6.25rem] w-[min(350px,calc(100vw-24px))] max-h-[70dvh] overflow-y-auto glass-liquid-modal rounded-[24px] p-3.5 shadow-2xl space-y-3"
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
                    className="tour-mascot-float w-[88px] h-[94px] object-contain select-none"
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Non-Blocking Live Event Reaction / Auto-Banter Bubble */}
      <AnimatePresence>
        {isVisible && !hubOpen && activeBubble && (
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

      {/* 3. Compact Floating Medallion with Bond Level Progress Ring */}
      <button
        type="button"
        data-tour="mascot-medallion"
        onClick={pokeMascot}
        aria-label={`Open Mascot Companion Hub (Level ${bondInfo.level} ${bondInfo.title})`}
        title={`Lvl ${bondInfo.level} · ${bondInfo.title}`}
        className={`fixed right-3.5 md:right-6 bottom-[calc(5.6rem+env(safe-area-inset-bottom,0px))] md:bottom-6 w-[56px] h-[56px] md:w-16 md:h-16 rounded-full glass-liquid-chrome flex items-center justify-center cursor-pointer active:scale-95 transition-transform ${
          isVisible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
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
          className="tour-mascot-float w-11 h-11 md:w-12 md:h-12 object-contain select-none"
          style={{
            filter:
              'drop-shadow(0 1px 0 rgba(255,253,248,0.92)) drop-shadow(0 4px 8px rgba(28,34,20,0.16))',
          }}
        />

        {/* Dynamic Status Dot: Pink Heart for Secret Ready, Ochre Dot for Sulking/Notice */}
        {secretReadyToClaim ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#E2708B] ring-2 ring-[#FCF9F2] flex items-center justify-center animate-bounce"
          >
            <Heart className="w-2.5 h-2.5 text-white fill-white" />
          </span>
        ) : unreadAlertDot ? (
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-[#B5741A] ring-2 ring-[#FCF9F2] animate-pulse"
          />
        ) : null}
      </button>
    </div>,
    document.body
  );
}
