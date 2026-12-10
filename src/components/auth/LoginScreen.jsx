import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  GraduationCap,
  Cloud,
  ShieldAlert,
  Sparkles,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import AmbientHeroCanvas from '../three/AmbientHeroCanvas';
import AntigravityDotsCanvas from '../three/AntigravityDotsCanvas';
import FooterBadge from '../ui/FooterBadge';
import { auth, googleProvider, isFirebaseConfigured } from '../../firebase';

export default function LoginScreen({ onLocalPreview }) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');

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
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg =
        err?.code === 'auth/popup-closed-by-user'
          ? 'Sign-in popup was closed before completing. Please try again.'
          : err?.message || 'Google Sign-In failed. Please try again.';
      setError(msg);
      setSigningIn(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] flex flex-col justify-between p-4 sm:p-6 overflow-x-clip">
      <div className="grain-overlay" />
      <AmbientHeroCanvas className="fixed inset-0 w-full h-full z-0 opacity-75" />
      <AntigravityDotsCanvas className="fixed inset-0 w-full h-full z-0" />

      <div className="flex-1 flex items-center justify-center py-4 sm:py-6">
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="relative z-10 w-full max-w-md editorial-card-elevated rounded-3xl p-5 sm:p-8 space-y-5 sm:space-y-6"
        >
          {/* Brand Header */}
          <div className="text-center space-y-3">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[#4F5D2F] text-[#FAF7F0] flex items-center justify-center shadow-sm">
              <GraduationCap className="w-7 h-7" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4EFE6] border border-[#E4DAC7] text-[11px] font-semibold text-[#4F5D2F] uppercase tracking-wider mb-2">
                <Sparkles className="w-3 h-3" />
                <span>75% Studio · Cloud Edition</span>
              </span>
              <h1 className="font-display text-3xl sm:text-4xl leading-[1.1] font-semibold tracking-tight text-[#1F2418] px-1">
                B.Tech Attendance Tracker
              </h1>
              <p className="text-xs sm:text-sm text-[#5C6152] mt-2">
                Sign in with Google to sync your timetable, 3D subject astrolabe, and per-subject 75% eligibility across devices.
              </p>
            </div>
          </div>

          {/* Google Sign-In CTA */}
          <div className="flex flex-col items-center gap-3 w-full">
            <motion.button
              type="button"
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[48px] flex items-center justify-center gap-3 px-5 py-3 rounded-2xl bg-[#4F5D2F] hover:bg-[#3A4620] text-[#FAF7F0] font-semibold text-sm shadow-sm transition-colors disabled:opacity-65 cursor-pointer"
            >
              {signingIn ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#FAF7F0"
                    d="M21.35 11.1H12v3.7h5.35c-.45 2.4-2.55 4.1-5.35 4.1a6 6 0 1 1 0-12c1.5 0 2.85.55 3.9 1.5l2.7-2.7A9.8 9.8 0 0 0 12 2.2a9.8 9.8 0 1 0 0 19.6c5.65 0 9.6-3.95 9.6-9.5 0-.4-.05-.8-.25-1.2Z"
                  />
                </svg>
              )}
              <span>{signingIn ? 'Signing in with Google…' : 'Sign in with Google'}</span>
            </motion.button>

            {!isFirebaseConfigured && onLocalPreview && (
              <button
                type="button"
                onClick={onLocalPreview}
                className="w-full min-h-[48px] py-2.5 px-4 rounded-xl bg-[#F4EFE6] border border-[#E4DAC7] hover:border-[#4F5D2F] text-xs font-semibold text-[#3A4620] transition-colors cursor-pointer"
              >
                Continue in Offline Local Mode (No Firebase Config)
              </button>
            )}
          </div>

          {/* Error Banner */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-[#B8543B]/10 border border-[#B8543B]/35 flex items-start gap-2.5 text-xs text-[#8E3B27]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Cloud & Admin Visibility Disclosure */}
          <div className="p-4 rounded-2xl bg-[#F4EFE6]/90 border border-[#E4DAC7] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#3A4620]">
              <Cloud className="w-4 h-4 text-[#4F5D2F] shrink-0" />
              <span>Cloud Sync & Admin Analytics Notice</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#5C6152]">
              Your timetable, subjects, and attendance logs are saved to Cloud Firestore under your Google account so your progress persists everywhere. For academic monitoring and support, your attendance analytics are also visible to the app administrator.
            </p>
          </div>

          {!isFirebaseConfigured && (
            <div className="p-3 rounded-xl bg-[#C98A2E]/10 border border-[#C98A2E]/30 flex items-start gap-2 text-[11px] text-[#8A5A12]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Firebase keys not detected in <code className="font-mono-num">.env.local</code>. Add keys from{' '}
                <code className="font-mono-num">.env.example</code> to enable Google Sign-In and Cloud Firestore.
              </span>
            </div>
          )}
        </motion.div>
      </div>

      <FooterBadge />
    </div>
  );
}
