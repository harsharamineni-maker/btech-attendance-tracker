import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Loader2,
  AlertCircle,
  Compass,
  Calculator,
  FileUp,
  CalendarClock,
  X,
} from 'lucide-react';
import AntigravityDotsCanvas from '../three/AntigravityDotsCanvas';
import FooterBadge from '../ui/FooterBadge';
import ModalPortal from '../ui/ModalPortal';
import { auth, googleProvider, isFirebaseConfigured, signInWithGoogle } from '../../firebase';

const FEATURES = [
  {
    icon: Compass,
    title: 'Horological 3D Subject Astrolabe',
    desc: 'Interactive quartz-glass 3D gyroscope with orbiting per-subject status satellites.',
  },
  {
    icon: Calculator,
    title: 'Strict Subject-Wise 75% Math',
    desc: 'Weighted lectures, tutorials, and 2–3h labs showing safe bunks left or recovery targets.',
  },
  {
    icon: FileUp,
    title: 'Self-Verifying AI Timetable & Calendar Importer',
    desc: 'Reads digital PDFs, flattened Academic Calendars, scanned PDFs, screenshots, and .txt/.csv/pasted text with deterministic validation.',
  },
  {
    icon: CalendarClock,
    title: 'End-Sem Forecast, Holidays & Simulator',
    desc: 'Live classes remaining till end-sem, exam breaks, extra classes, and What-If scenarios.',
  },
];

export default function LoginScreen({ onLocalPreview }) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');
  const [showFeatures, setShowFeatures] = useState(false);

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
      let msg = err?.message || 'Google Sign-In failed. Please try again.';
      if (err?.code === 'auth/popup-closed-by-user') {
        msg = 'Sign-in popup was closed before completing. Please try again.';
      } else if (err?.code === 'auth/popup-blocked') {
        msg =
          'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
      }
      setError(msg);
      setSigningIn(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] flex flex-col justify-between overflow-x-clip">
      <div className="grain-overlay" />
      <AntigravityDotsCanvas />

      {/* Minimal Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-6 pb-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          {/* Minimal geometric hairline mark */}
          <span
            className="w-5 h-5 rounded-full border border-[#3F4F24]/55 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <span className="w-2 h-2 rounded-full bg-[#3F4F24]" />
          </span>
          <span className="font-display font-medium text-lg tracking-[-0.025em] text-[#161A11]">
            Attendance
          </span>
        </div>

        <span className="text-xs font-medium tracking-wide text-[#4A5042]">
          75% Subject-Wise
        </span>
      </header>

      {/* Minimalist Open Hero Layout */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 sm:px-8 py-10 text-center">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="w-full max-w-3xl mx-auto space-y-7 sm:space-y-8"
        >
          <h1
            className="font-display font-normal text-[#161A11] tracking-[-0.025em] leading-[1.06] sm:leading-[1.05] mx-auto max-w-2xl text-[2.35rem] sm:text-6xl lg:text-[4.5rem]"
          >
            Track every class,
            <br />
            stay above 75%.
          </h1>

          {/* Sleek Liquid Glass Pill CTA Group */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full max-w-md sm:max-w-none mx-auto">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="glass-jewel-olive w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-3 px-7 py-3 rounded-full font-semibold text-sm transition-all disabled:opacity-65 cursor-pointer"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#FCF9F2"
                    d="M21.35 11.1H12v3.7h5.35c-.45 2.4-2.55 4.1-5.35 4.1a6 6 0 1 1 0-12c1.5 0 2.85.55 3.9 1.5l2.7-2.7A9.8 9.8 0 0 0 12 2.2a9.8 9.8 0 1 0 0 19.6c5.65 0 9.6-3.95 9.6-9.5 0-.4-.05-.8-.25-1.2Z"
                  />
                </svg>
              )}
              <span>{signingIn ? 'Signing in with Google…' : 'Sign in with Google'}</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setShowFeatures(true)}
              className="glass-liquid-chrome w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center px-7 py-3 rounded-full text-sm font-semibold text-[#161A11] cursor-pointer"
            >
              See features
            </motion.button>
          </div>

          {!isFirebaseConfigured && onLocalPreview && (
            <div>
              <button
                type="button"
                onClick={onLocalPreview}
                className="text-xs font-medium text-[#3F4F24] underline underline-offset-4 hover:text-[#161A11] cursor-pointer"
              >
                Continue in Offline Local Mode
              </button>
            </div>
          )}

          {error && (
            <div className="max-w-md mx-auto p-3.5 rounded-2xl bg-[#AE422B]/12 border border-[#AE422B]/35 flex items-start gap-2.5 text-xs text-[#872E1B] text-left">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <p className="text-[11px] sm:text-xs text-[#4A5042]/90 max-w-lg mx-auto">
            Synced to Cloud Firestore under your Google account; course analytics are accessible to your administrator.
          </p>
        </motion.div>
      </main>

      {/* Clean Liquid Glass Features Modal */}
      <AnimatePresence>
        {showFeatures && (
          <ModalPortal>
            <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-0 md:p-4 glass-modal-scrim">
              <motion.div
                initial={{ opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 18, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                className="w-full md:max-w-lg max-h-[90dvh] glass-liquid-modal rounded-t-[28px] md:rounded-[28px] flex flex-col overflow-hidden overscroll-contain"
              >
                <div className="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
                  <span className="w-10 h-1 rounded-full bg-[#161A11]/15" />
                </div>
              <div className="px-5 sm:px-6 pt-5 pb-3.5 border-b border-white/60 flex items-center justify-between gap-2 shrink-0">
                <h2 className="font-display font-medium text-lg sm:text-xl text-[#161A11]">
                  Subject-Wise Attendance System
                </h2>
                <button
                  type="button"
                  onClick={() => setShowFeatures(false)}
                  className="glass-liquid-pill w-10 h-10 inline-flex items-center justify-center rounded-full text-[#4A5042] cursor-pointer shrink-0"
                  aria-label="Close features"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto space-y-3 flex-1 text-left">
                {FEATURES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="glass-liquid-inset p-3.5 rounded-2xl flex items-start gap-3"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#3A4620] text-[#FCF9F2] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[#161A11]">{item.title}</h3>
                        <p className="text-xs text-[#4A5042] mt-0.5 leading-relaxed">{item.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="px-5 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] md:pb-3.5 border-t border-white/60 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setShowFeatures(false)}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-full bg-[#3A4620] text-[#FCF9F2] text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
          </ModalPortal>
        )}
      </AnimatePresence>

      <FooterBadge className="pb-[max(1.25rem,env(safe-area-inset-bottom))]" />
    </div>
  );
}
