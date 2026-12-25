import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Loader2,
  AlertCircle,
  ArrowDown,
  Sparkles,
  Heart,
  X,
  CheckCircle2,
  ShieldCheck,
  Sun,
  Moon,
  WifiOff,
} from 'lucide-react';
import AntigravityDotsCanvas from '../three/AntigravityDotsCanvas';
import AttendanceOrbCanvas from '../three/AttendanceOrbCanvas';
import FooterBadge from '../ui/FooterBadge';
import BunklyMark from '../ui/BunklyMark';
import ModalPortal from '../ui/ModalPortal';
import { VernierGauge } from '../ui/Instruments';
import { useTheme } from '../../context/ThemeContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  auth,
  googleProvider,
  isFirebaseConfigured,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from '../../firebase';

const GREETER_LINES = [
  {
    mascot: '/mascot/wave.png',
    line: "Oh, a new face~ Sign in and I'll guard your 75%... and maybe make logging classes weirdly addictive.",
    heartBurst: false,
  },
  {
    mascot: '/mascot/smirk.png',
    line: 'Checking me out before even signing in? Bold move—I like it.',
    heartBurst: true,
  },
  {
    mascot: '/mascot/beckon.png',
    line: "Drop your timetable PDF once, and I'll handle the math while teasing you every day~",
    heartBurst: false,
  },
  {
    mascot: '/mascot/blush_peek.png',
    line: "Keep poking me here and I'm gonna expect you to log every single class once you're inside 👉👈",
    heartBurst: true,
  },
  {
    mascot: '/mascot/kiss.png',
    line: "One tap to sign in... I'm already saving a spot for you, cutie. Muah~",
    heartBurst: true,
  },
];

const FEATURE_CARDS = [
  {
    id: 'ai_import',
    mascot: '/mascot/thinking.png',
    title: 'Smart AI Timetable & Academic Calendar Import',
    copy: 'Upload Text PDFs, Scanned PDFs, phone screenshots, or pasted text. Auto-extracts lectures, lab/tutorial batches, holidays, mid-sem breaks, and Working Saturdays with deterministic verification.',
  },
  {
    id: 'astrolabe_math',
    mascot: '/mascot/starry.png',
    title: '3D Astrolabe & Strict Subject-Wise 75% Math',
    copy: "Zero misleading overall averages. Spin the 3D orb to inspect each course's exact safe-bunk budget or classes needed to recover 75%, with 1-tap Present/Absent and instant Undo.",
  },
  {
    id: 'whatif_sim',
    mascot: '/mascot/smirk.png',
    title: 'What-If Bunk Simulator',
    copy: 'Thinking of ditching an afternoon lecture? Toggle upcoming classes off to preview the exact Old% → New% impact before you commit.',
  },
  {
    id: 'calendar_notices',
    mascot: '/mascot/surprised.png',
    title: 'Semester Calendar & Live Campus Notices',
    copy: 'Tap any past date to fix missed 8 AM logs, see Working Saturday timetable swaps at a glance, and catch official holiday alerts in the Notices drawer.',
  },
  {
    id: 'tour_sync',
    mascot: '/mascot/walk.png',
    title: '1-Minute Guided Tour & Seamless Cloud Sync',
    copy: 'Brand-new students get a fun click-through walkthrough on first sign-in. Your timetable, logs, and Bond progress sync live across web and Android via Firebase.',
  },
];

const COMPANION_PREVIEW_STATES = {
  idle: {
    mascot: '/mascot/heart.png',
    reply: null,
    heartBurst: false,
  },
  hi: {
    mascot: '/mascot/blush_peek.png',
    reply: "Careful—if you're this charming before signing in, we're gonna hit Level 5 fast~",
    heartBurst: true,
  },
  bunk: {
    mascot: '/mascot/jealous.png',
    reply: 'Trying to skip before we even start?! Sign in and check What-If first!',
    heartBurst: false,
  },
};

const PRELOAD_LOGIN_STICKERS = [
  '/mascot/wave.png',
  '/mascot/smirk.png',
  '/mascot/beckon.png',
  '/mascot/blush_peek.png',
  '/mascot/kiss.png',
  '/mascot/heart.png',
  '/mascot/jealous.png',
  '/mascot/thinking.png',
  '/mascot/starry.png',
  '/mascot/surprised.png',
  '/mascot/walk.png',
];

const MINI_HEART_SEEDS = [
  { left: '16%', top: '28%', hx: '-8px', hx2: '-14px', delay: '0ms', size: 11, color: '#D96B84' },
  { left: '72%', top: '22%', hx: '8px', hx2: '14px', delay: '110ms', size: 12, color: '#E8859A' },
  { left: '48%', top: '12%', hx: '4px', hx2: '-6px', delay: '180ms', size: 10, color: '#C76B7E' },
  { left: '82%', top: '48%', hx: '10px', hx2: '15px', delay: '230ms', size: 10, color: '#D96B7E' },
];

function MiniHeartBurst({ burstKey }) {
  if (!burstKey) return null;
  return (
    <div key={burstKey} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
      {MINI_HEART_SEEDS.map((h, idx) => (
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

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#FCF9F2"
        d="M21.35 11.1H12v3.7h5.35c-.45 2.4-2.55 4.1-5.35 4.1a6 6 0 1 1 0-12c1.5 0 2.85.55 3.9 1.5l2.7-2.7A9.8 9.8 0 0 0 12 2.2a9.8 9.8 0 1 0 0 19.6c5.65 0 9.6-3.95 9.6-9.5 0-.4-.05-.8-.25-1.2Z"
      />
    </svg>
  );
}

export default function LoginScreen({ onLocalPreview, externalError = '' }) {
  const { isDark, toggleTheme } = useTheme() || { isDark: false, toggleTheme: () => {} };
  const { isOnline } = useOnlineStatus();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');
  const [showFeatures, setShowFeatures] = useState(false);

  const [greeterIdx, setGreeterIdx] = useState(0);
  const [greeterBurstKey, setGreeterBurstKey] = useState(0);

  const [previewKey, setPreviewKey] = useState('idle');
  const [previewBurstKey, setPreviewBurstKey] = useState(0);
  const [demoLabAction, setDemoLabAction] = useState('attend'); // 'attend' | 'skip'
  const [bentoMathMode, setBentoMathMode] = useState('lab'); // 'lec' | 'lab'
  const [bentoWhatIfSkip, setBentoWhatIfSkip] = useState(true);

  const handleStageMove = (e) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    el.style.setProperty('--mx', `${x.toFixed(1)}%`);
    el.style.setProperty('--my', `${y.toFixed(1)}%`);
    el.style.setProperty('--glow-o', '1');
  };
  const handleStageLeave = (e) => {
    e.currentTarget.style.setProperty('--glow-o', '0');
  };

  useEffect(() => {
    PRELOAD_LOGIN_STICKERS.forEach((src) => {
      const img = new Image();
      img.src = src;
      img.decode?.().catch(() => {});
    });
  }, []);

  useEffect(() => {
    if (!showFeatures) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowFeatures(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showFeatures]);

  const activeGreeter = GREETER_LINES[greeterIdx] || GREETER_LINES[0];
  const activePreview = COMPANION_PREVIEW_STATES[previewKey] || COMPANION_PREVIEW_STATES.idle;

  const handleCycleGreeter = () => {
    const nextIdx = (greeterIdx + 1) % GREETER_LINES.length;
    setGreeterIdx(nextIdx);
    if (GREETER_LINES[nextIdx]?.heartBurst) {
      setGreeterBurstKey((k) => k + 1);
    }
  };

  const handlePreviewTap = (nextKey) => {
    setPreviewKey(nextKey);
    if (COMPANION_PREVIEW_STATES[nextKey]?.heartBurst) {
      setPreviewBurstKey((k) => k + 1);
    }
  };

  const visibleError = error || externalError;

  const formatAuthError = (err) => {
    const code = err?.code || 'auth/error';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `[${code}] "${host}" is not in Firebase Auth Authorized domains. Add it in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    }
    if (code === 'auth/popup-closed-by-user') {
      return `[${code}] Sign-in popup was closed before completing. Please try again.`;
    }
    if (code === 'auth/cancelled-popup-request') {
      return `[${code}] Another sign-in window is already open. Please finish or close it and try again.`;
    }
    if (code === 'auth/popup-blocked') {
      return `[${code}] Sign-in popup was blocked by your browser. Allow popups for this site or try again.`;
    }
    return `[${code}] ${err?.message || 'Google Sign-In failed. Please try again.'}`;
  };

  const handleGoogleSignIn = async () => {
    setError('');
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setError(
        'Firebase environment variables are not configured yet. Copy .env.example to .env.local and add your Firebase Web App credentials.'
      );
      return;
    }

    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google Sign-In error:', err?.code, err?.message, err);
      const code = err?.code || '';
      const rawMsg = typeof err?.message === 'string' ? err.message.toLowerCase() : '';
      const shouldFallbackToRedirect =
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        (rawMsg.includes('popup') &&
          code !== 'auth/popup-closed-by-user' &&
          code !== 'auth/cancelled-popup-request');

      if (shouldFallbackToRedirect) {
        try {
          await signInWithGoogleRedirect();
          return;
        } catch (redirectErr) {
          console.error(
            'Google Redirect Sign-In fallback error:',
            redirectErr?.code,
            redirectErr?.message,
            redirectErr
          );
          setError(formatAuthError(redirectErr));
          setSigningIn(false);
          return;
        }
      }

      setError(formatAuthError(err));
      setSigningIn(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] flex flex-col justify-between overflow-x-clip">
      <div className="grain-overlay" />
      <AntigravityDotsCanvas />

      {/* Minimal Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-5 sm:pt-7 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <BunklyMark className="w-7 h-7 sm:w-8 sm:h-8" />
          <span className="font-display font-medium text-lg sm:text-xl tracking-[-0.025em] text-[#1C2214]">
            Bunkly
          </span>
          {!isOnline && (
            <span
              title="Offline"
              className="w-2 h-2 rounded-full bg-[#E2A84B] shrink-0"
            />
          )}
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to Warm Beige Light Mode' : 'Switch to Dark Moss Mode'}
          title={isDark ? 'Light Mode' : 'Dark Mode'}
          className="glass-liquid-pill w-10 h-10 rounded-full inline-flex items-center justify-center text-[#1C2214] hover:border-[#3F4F24]/50 cursor-pointer transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-[#E2A84B]" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      {/* Flagship Studio Split Hero + 3-Card Bento Showcase */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-6 pb-10 sm:py-10 space-y-12 sm:space-y-16">
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center"
        >
          {/* Ultra-faint architectural dot/coordinate blueprint grid behind Split Hero */}
          <div
            aria-hidden="true"
            className="signin-blueprint-grid absolute -inset-x-6 -inset-y-8 -z-10"
          />
          {/* Left (6 cols): Editorial Headline, Value Prop & CTAs */}
          <div className="lg:col-span-6 space-y-6 text-left">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium text-[#3F4F24] dark:text-[#A8D16D] bg-white/85 dark:bg-[#131811]/90 border border-[#14190E]/[0.08] dark:border-white/[0.10]">
              <BunklyMark className="w-4 h-4" />
              <span>VNIT Nagpur · Subject-Wise Attendance</span>
            </p>

            <div className="space-y-4">
              <h1 className="font-display font-normal text-[#14190E] dark:text-[#FAF7F0] tracking-[-0.035em] leading-[0.98] text-5xl sm:text-6xl lg:text-[4.25rem]">
                Guard every subject’s{' '}
                <span className="italic text-[#3F5A22] dark:text-[#A8D16D]">75%.</span>
              </h1>
              <p className="max-w-lg text-sm sm:text-base text-[#434A3C] dark:text-[#B5BEB0] leading-relaxed">
                Know in two seconds whether you can safely skip today’s lab—tracked per course, never blurred by a fake overall average.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <motion.button
                type="button"
                whileTap={isOnline ? { scale: 0.98 } : undefined}
                disabled={signingIn || !isOnline}
                onClick={handleGoogleSignIn}
                className="glass-jewel-olive min-h-[50px] inline-flex items-center justify-center gap-3 px-7 py-3 rounded-full font-medium text-sm disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <GoogleGlyph />
                )}
                <span>{signingIn ? 'Signing in with Google…' : 'Continue with Google'}</span>
              </motion.button>

              <a
                href="#features"
                className="glass-liquid-pill min-h-[50px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-sm font-medium text-[#14190E] dark:text-[#FAF7F0]"
              >
                <span>Explore Features</span>
                <ArrowDown className="w-3.5 h-3.5 text-[#5C6152] dark:text-[#A5AE98]" aria-hidden="true" />
              </a>
            </div>

            {!isFirebaseConfigured && onLocalPreview && (
              <div>
                <button
                  type="button"
                  onClick={onLocalPreview}
                  className="text-xs font-medium text-[#3F4F24] underline underline-offset-4 hover:text-[#1C2214] cursor-pointer"
                >
                  Continue in Offline Local Mode
                </button>
              </div>
            )}

            {!isOnline && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8E5B12] dark:text-[#E2A84B]">
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Offline — reconnect to internet to sign in with Google.</span>
              </p>
            )}

            {visibleError && (
              <div
                role="alert"
                className="max-w-md p-3.5 rounded-2xl bg-[#AE422B]/12 border border-[#AE422B]/35 flex items-start gap-2.5 text-xs text-[#872E1B] dark:text-[#F8B4A6]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="break-words">{visibleError}</span>
              </div>
            )}

            <p className="text-xs font-medium text-[#4A5042] dark:text-[#9CA690] tabular-nums pt-1">
              2-tap VNIT packs · Live What-If math · Offline PWA · Free
            </p>
          </div>

          {/* Right (6 cols): Interactive "Live Bunkly Preview" Obsidian Studio Stage */}
          <div className="lg:col-span-6">
            {(() => {
              const isSafe = demoLabAction === 'attend';
              const demoPct = isSafe ? 81.8 : 72.7;
              const demoStatus = isSafe ? 'safe' : 'danger';
              const demoSatellites = [
                { id: 'd1', code: 'CSLA102', name: 'Data Structures', type: 'Lecture', status: 'safe', percentage: 86.4 },
                { id: 'd2', code: 'ECLA101', name: 'Electronics Lab', type: 'Lab', weight: 2, status: demoStatus, percentage: demoPct },
                { id: 'd3', code: 'MALA102', name: 'Linear Algebra', type: 'Tutorial', status: 'safe', percentage: 80.0 },
                { id: 'd4', code: 'PHLA101', name: 'Physics', type: 'Lecture', status: 'borderline', percentage: 75.5 },
              ];
              return (
                <div
                  data-mood={isSafe ? 'safe' : 'danger'}
                  onPointerMove={handleStageMove}
                  onPointerLeave={handleStageLeave}
                  className="hero-obsidian-stage bunkly-card-glow rounded-[28px] p-4 sm:p-6 space-y-4 overflow-hidden"
                >
                  <span className="instrument-reticle" aria-hidden="true" />
                  <div className="relative z-10 flex items-center justify-between gap-2 px-1">
                    <span className="text-[11px] font-medium text-[#A9B49D]">
                      Live preview · Interactive 3D Astrolabe
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium tabular-nums border transition-colors duration-200 ${
                        isSafe
                          ? 'bg-[#A8D16D]/15 text-[#C8E89A] border-[#A8D16D]/30'
                          : 'bg-[#E57A6E]/15 text-[#F6B2AA] border-[#E57A6E]/30'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${isSafe ? 'bg-[#A8D16D]' : 'bg-[#E57A6E]'}`}
                        aria-hidden="true"
                      />
                      {isSafe ? 'Eligible · Safe buffer' : 'At risk · Below 75%'}
                    </span>
                  </div>

                  <AttendanceOrbCanvas
                    percentage={demoPct}
                    status={demoStatus}
                    targetPercentage={75}
                    hudTopLabel="ECLA101 · Lab 2h"
                    hudMainValue={`${demoPct.toFixed(1)}%`}
                    hudSubline={isSafe ? 'Safe · +1 skip buffer' : 'Need next 2 classes'}
                    satellites={demoSatellites}
                    hasDangerSubject={!isSafe}
                    heightClass="h-[250px] sm:h-[290px]"
                  />

                  <div className="rounded-2xl bg-white/[0.06] border border-white/[0.10] p-3 space-y-2">
                    <p className="text-[11px] text-[#A9B49D] font-medium">
                      Simulate next class:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDemoLabAction('attend')}
                        className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium tabular-nums transition-[background-color,border-color,color,transform] active:scale-[0.98] cursor-pointer border ${
                          isSafe
                            ? 'bg-[#475929] border-[#A8D16D]/45 text-[#FAF7F0]'
                            : 'bg-white/[0.05] border-white/[0.10] text-[#D7E0CC] hover:bg-white/[0.10]'
                        }`}
                      >
                        Attend Lab → 81.8% Safe
                      </button>
                      <button
                        type="button"
                        onClick={() => setDemoLabAction('skip')}
                        className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium tabular-nums transition-[background-color,border-color,color,transform] active:scale-[0.98] cursor-pointer border ${
                          !isSafe
                            ? 'bg-[#9E3A24] border-[#F09A8C]/45 text-[#FAF7F0]'
                            : 'bg-white/[0.05] border-white/[0.10] text-[#D7E0CC] hover:bg-white/[0.10]'
                        }`}
                      >
                        Skip Lab → 72.7% At Risk
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </motion.section>

        {/* Sculptural 3-Card Bento Showcase */}
        <section id="features" aria-label="Key features" className="scroll-mt-24 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-normal tracking-[-0.025em] text-[#14190E] dark:text-[#FAF7F0]">
                Built for strict subject-wise math.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowFeatures(true)}
              className="text-xs font-medium text-[#3F4F24] dark:text-[#A8D16D] hover:underline underline-offset-4 cursor-pointer"
            >
              See all features →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Bento Card 1: Interactive Strict Subject-Wise Math */}
            <div
              onMouseEnter={() => setBentoMathMode('lab')}
              onMouseLeave={() => setBentoMathMode('lec')}
              className="glass-liquid-card bunkly-card-glow rounded-[22px] p-5 space-y-4"
            >
              <div className="rounded-xl bg-[#F4F0E8] dark:bg-white/[0.05] border border-[#14190E]/[0.06] dark:border-white/[0.08] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-[11px] font-semibold text-[#14190E] dark:text-[#FAF7F0]">
                    {bentoMathMode === 'lab' ? 'ECLA101 · Lab 2h' : 'CSLA102 · Lec 1h'}
                  </span>
                  <span
                    className={`tabular-nums font-display text-base font-medium ${
                      bentoMathMode === 'lab'
                        ? 'text-[#AE422B] dark:text-[#F09A8C]'
                        : 'text-[#3F5A22] dark:text-[#A8D16D]'
                    }`}
                  >
                    {bentoMathMode === 'lab' ? '71.4%' : '82.4%'}
                  </span>
                </div>

                <VernierGauge
                  value={bentoMathMode === 'lab' ? 71.4 : 82.4}
                  targetPct={75}
                  status={bentoMathMode === 'lab' ? 'danger' : 'safe'}
                  size="sm"
                  label="Interactive subject weight preview"
                />

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center p-[2px] rounded-full bg-black/[0.05] dark:bg-white/[0.08] gap-0.5">
                    <button
                      type="button"
                      onClick={() => setBentoMathMode('lec')}
                      className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition-colors ${
                        bentoMathMode === 'lec'
                          ? 'bg-white dark:bg-[#232B1E] text-[#14190E] dark:text-[#FAF7F0] shadow-xs'
                          : 'text-[#5C6152] dark:text-[#A5AE98]'
                      }`}
                    >
                      Lec 1×
                    </button>
                    <button
                      type="button"
                      onClick={() => setBentoMathMode('lab')}
                      className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition-colors ${
                        bentoMathMode === 'lab'
                          ? 'bg-white dark:bg-[#232B1E] text-[#14190E] dark:text-[#FAF7F0] shadow-xs'
                          : 'text-[#5C6152] dark:text-[#A5AE98]'
                      }`}
                    >
                      Lab 2×
                    </button>
                  </div>
                  <span className="text-[10.5px] font-medium text-[#8E5B12] dark:text-[#E2A84B]">
                    {bentoMathMode === 'lab' ? '1 lab = 2 lectures' : 'Safe buffer'}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-medium text-[#14190E] dark:text-[#FAF7F0]">
                  Zero fake averages
                </h3>
                <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] leading-relaxed">
                  Every lecture, tutorial, and 2×-weight lab tracks its own independent 75% Vernier gauge.
                </p>
              </div>
            </div>

            {/* Bento Card 2: Interactive Ghost-Delta What-If Simulator */}
            <div
              onMouseEnter={() => setBentoWhatIfSkip(true)}
              onMouseLeave={() => setBentoWhatIfSkip(false)}
              className="glass-liquid-card bunkly-card-glow rounded-[22px] p-5 space-y-4"
            >
              <div className="rounded-xl bg-[#F4F0E8] dark:bg-white/[0.05] border border-[#14190E]/[0.06] dark:border-white/[0.08] p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#4A5042] dark:text-[#A5AE98]">Ghost-delta preview</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium tabular-nums ${
                      bentoWhatIfSkip
                        ? 'bg-[#AE422B]/14 text-[#8E3B27] dark:bg-[#E57A6E]/18 dark:text-[#F5ACA3]'
                        : 'bg-[#3F4F24]/12 text-[#2E3B18] dark:bg-[#A8D16D]/18 dark:text-[#C8E89A]'
                    }`}
                  >
                    {bentoWhatIfSkip ? '83.3% → 72.2%' : '83.3% safe'}
                  </span>
                </div>

                <VernierGauge
                  value={83.3}
                  projectedValue={bentoWhatIfSkip ? 72.2 : null}
                  targetPct={75}
                  status={bentoWhatIfSkip ? 'danger' : 'safe'}
                  size="sm"
                  label="Interactive What-If Ghost-Delta preview"
                />

                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <button
                    type="button"
                    onClick={() => setBentoWhatIfSkip((v) => !v)}
                    className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#232B1E] border border-black/[0.08] dark:border-white/[0.12] font-medium text-[#14190E] dark:text-[#FAF7F0] cursor-pointer"
                  >
                    {bentoWhatIfSkip ? 'Undo simulated skip' : 'Simulate skip Fri'}
                  </button>
                  <span className="text-[#5C6152] dark:text-[#A5AE98]">
                    {bentoWhatIfSkip ? 'Breaks 75%' : '+2 skips left'}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-medium text-[#14190E] dark:text-[#FAF7F0]">
                  Instant What-If math
                </h3>
                <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] leading-relaxed">
                  Preview skipping tomorrow, Friday, or a 3-day trip before touching your real logs.
                </p>
              </div>
            </div>

            {/* Bento Card 3: Official VNIT Packs & Offline Sync */}
            <div className="glass-liquid-card bunkly-card-glow rounded-[22px] p-5 space-y-4">
              <div className="relative overflow-hidden rounded-xl bg-[#131910] border border-white/[0.12] p-3.5 space-y-3 text-[#FAF7F0]">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#A8D16D]/60 to-transparent"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-white/[0.09] border border-white/[0.14] text-[10.5px] font-mono-num font-medium text-[#FAF7F0] tabular-nums">
                    VNIT · CSE · R1 · B1
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#A8D16D]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#A8D16D] shadow-[0_0_6px_#A8D16D]" aria-hidden="true" />
                    v2 Live
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10.5px] text-[#C5CCC0]">
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.07] border border-white/[0.08]">Working Saturdays</span>
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.07] border border-white/[0.08]">Offline PWA</span>
                </div>
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-medium text-[#14190E] dark:text-[#FAF7F0]">
                  Official packs &amp; offline
                </h3>
                <p className="text-xs text-[#4A5042] dark:text-[#A5AE98] leading-relaxed">
                  Load your VNIT schedule in two taps and log classes seamlessly even in zero-signal halls.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Bottom Footnote + "By 061" Footer */}
      <div className="relative z-10 flex flex-col items-center">
        <p className="text-[11px] text-[#4A5042]/75 dark:text-[#A5AE98]/75 text-center px-5 mb-1">
          Synced privately with Google · Built for VNIT students
        </p>
        <FooterBadge className="pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]" />
      </div>

      {/* Upgraded "See Features" Liquid Glass Modal Showcase */}
      <AnimatePresence>
        {showFeatures && (
          <ModalPortal>
            <div
              className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 glass-modal-scrim"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowFeatures(false);
              }}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Bunkly features showcase"
                initial={{ opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 18, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                className="w-full md:max-w-3xl max-h-[92dvh] glass-liquid-modal rounded-t-[28px] md:rounded-[28px] flex flex-col overflow-hidden overscroll-contain"
              >
                <div className="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
                  <span className="w-10 h-1 rounded-full bg-[#1C2214]/15" />
                </div>

                {/* Modal Header */}
                <div className="px-5 sm:px-6 pt-4 pb-3.5 border-b border-white/60 flex items-center justify-between gap-3 shrink-0">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#3F4F24]">
                      Built for B.Tech 75% Survival
                    </p>
                    <h2 className="font-display font-medium text-lg sm:text-xl text-[#1C2214]">
                      Everything Inside Bunkly
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFeatures(false)}
                    className="glass-liquid-pill w-10 h-10 inline-flex items-center justify-center rounded-full text-[#4A5042] hover:text-[#1C2214] cursor-pointer shrink-0"
                    aria-label="Close features"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Scrollable 6-Card Grid */}
                <div className="p-4 sm:p-6 overflow-y-auto flex-1 text-left">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {/* Card 1: Featured Your Interactive Companion Spotlight */}
                    <div className="md:col-span-2 glass-liquid-inset rounded-[22px] p-4 sm:p-5 border border-[#3F4F24]/18 space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-start gap-3.5 sm:gap-4">
                        <div className="relative shrink-0 self-center sm:self-start w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center">
                          <MiniHeartBurst burstKey={previewBurstKey} />
                          <div key={`feat_mascot_${activePreview.mascot}`} className="tour-mascot-pop">
                            <img
                              src={activePreview.mascot}
                              alt="Your Interactive Companion preview"
                              className="tour-mascot-float w-24 h-24 sm:w-28 sm:h-28 object-contain select-none"
                              style={{
                                filter:
                                  'drop-shadow(0 2px 0 rgba(255,253,248,0.96)) drop-shadow(0 8px 16px rgba(28,34,20,0.16))',
                              }}
                            />
                          </div>
                        </div>

                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-[#C76B7E]/15 border border-[#C76B7E]/30 text-[9.5px] font-semibold tracking-wider uppercase text-[#9A4256]">
                              NEW · SITE-WIDE COMPANION
                            </span>
                            <h3 className="font-display font-medium text-base sm:text-lg text-[#1C2214]">
                              Your Interactive Companion
                            </h3>
                          </div>

                          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-[#3D4436] leading-snug">
                            <li className="flex items-start gap-1.5">
                              <Heart className="w-3.5 h-3.5 text-[#C76B7E] shrink-0 mt-0.5" />
                              <span>
                                <strong className="text-[#1C2214]">2-Way Reply Banter &amp; Blush:</strong>{' '}
                                Expressive multi-turn teasing replies that react to your choices.
                              </span>
                            </li>
                            <li className="flex items-start gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#B5741A] shrink-0 mt-0.5" />
                              <span>
                                <strong className="text-[#1C2214]">Bond Levels (Lvl 1 → Lvl 5) &amp; Daily Secrets:</strong>{' '}
                                Finish logging all of today&apos;s classes to unlock a private daily secret note and level up.
                              </span>
                            </li>
                            <li className="flex items-start gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-[#3F4F24] shrink-0 mt-0.5" />
                              <span>
                                <strong className="text-[#1C2214]">Missed-Yesterday Sulking:</strong>{' '}
                                Skip logging a class day and she sulks until you jump to Calendar and win her back.
                              </span>
                            </li>
                            <li className="flex items-start gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#3F4F24] shrink-0 mt-0.5" />
                              <span>
                                <strong className="text-[#1C2214]">Classroom Quiet Mode:</strong>{' '}
                                Mute her in 1 tap anytime a professor walks by.
                              </span>
                            </li>
                          </ul>

                          {/* Mini Interactive Preview Strip inside Card 1 */}
                          <div className="pt-1 flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6152]">
                              Try her reaction:
                            </span>
                            <button
                              type="button"
                              onClick={() => handlePreviewTap('hi')}
                              className={`min-h-[34px] px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer active:scale-[0.97] transition-all ${
                                previewKey === 'hi'
                                  ? 'glass-jewel-olive'
                                  : 'glass-liquid-pill text-[#1C2214] hover:border-[#3F4F24]/55'
                              }`}
                            >
                              Say Hi 👋
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePreviewTap('bunk')}
                              className={`min-h-[34px] px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer active:scale-[0.97] transition-all ${
                                previewKey === 'bunk'
                                  ? 'glass-jewel-ochre'
                                  : 'glass-liquid-pill text-[#1C2214] hover:border-[#B5741A]/55'
                              }`}
                            >
                              Test a Bunk 😏
                            </button>
                          </div>

                          {activePreview.reply && (
                            <motion.div
                              key={`preview_reply_${previewKey}`}
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2 }}
                              className="rounded-xl bg-[#FCF9F2]/85 border border-[#3F4F24]/18 px-3 py-2 text-xs font-medium text-[#1C2214]"
                            >
                              “{activePreview.reply}”
                            </motion.div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Cards 2–6 */}
                    {FEATURE_CARDS.map((card) => (
                      <div
                        key={card.id}
                        className="glass-liquid-inset rounded-[20px] p-4 flex items-start gap-3"
                      >
                        <img
                          src={card.mascot}
                          alt=""
                          aria-hidden="true"
                          className="w-14 h-14 object-contain shrink-0 select-none"
                          style={{
                            filter:
                              'drop-shadow(0 1px 0 rgba(255,253,248,0.92)) drop-shadow(0 5px 10px rgba(28,34,20,0.14))',
                          }}
                        />
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-sm font-semibold text-[#1C2214] leading-snug">
                            {card.title}
                          </h3>
                          <p className="text-xs text-[#434A3C] leading-relaxed">{card.copy}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bottom CTA Strip inside See Features */}
                <div className="px-4 sm:px-6 py-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] md:pb-3.5 border-t border-white/60 bg-[#FAF7F0]/75 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src="/mascot/beckon.png"
                      alt=""
                      aria-hidden="true"
                      className="w-10 h-10 object-contain shrink-0 select-none"
                    />
                    <p className="text-xs font-medium text-[#1C2214] leading-snug">
                      Ready to keep your 75% safe with me?
                    </p>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowFeatures(false)}
                      className="glass-liquid-pill min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold text-[#434A3C] hover:text-[#1C2214] cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={handleGoogleSignIn}
                      className="glass-jewel-olive flex-1 sm:flex-initial min-h-[42px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65 active:scale-[0.98] transition-transform"
                    >
                      {signingIn ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <GoogleGlyph />
                      )}
                      <span>{signingIn ? 'Signing in…' : 'Continue with Google'}</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          </ModalPortal>
        )}
      </AnimatePresence>
    </div>
  );
}
