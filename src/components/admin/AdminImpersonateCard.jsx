import { useState } from 'react';
import { signOut } from 'firebase/auth';
import { AlertTriangle, Copy, KeyRound, LogIn } from 'lucide-react';
import { auth } from '../../firebase';
import { clearBunklyLocalStorage } from '../../utils/storage';

const IMPERSONATE_STORAGE_KEY = 'bunkly_impersonate_token';

/**
 * Compact admin-only "Login by UID (Debug)" card styled in Bunkly's Dark Obsidian / Liquid Glass theme.
 */
export default function AdminImpersonateCard({ user = null, isOnline = true, onShowToast }) {
  const [targetUid, setTargetUid] = useState('');
  const [loadingMode, setLoadingMode] = useState(null); // 'signin' | 'copy' | null
  const [statusError, setStatusError] = useState('');

  const requestCustomToken = async () => {
    const cleanUid = targetUid.trim();
    if (!cleanUid) {
      setStatusError('Enter a valid target student UID.');
      return null;
    }
    if (!user?.getIdToken) {
      setStatusError('Admin session unavailable — please sign in again.');
      return null;
    }

    setStatusError('');
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/admin-impersonate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ uid: cleanUid }),
    });

    const contentType = String(resp.headers.get('content-type') || '');
    if (!contentType.includes('application/json')) {
      setStatusError('Impersonation API is inactive in static preview — run on Vercel or dev server.');
      return null;
    }

    const data = await resp.json();
    if (!resp.ok || !data?.ok || !data?.customToken) {
      const msg =
        data?.reason === 'missing_service_account'
          ? 'Configure FIREBASE_SERVICE_ACCOUNT_JSON on the server to mint custom tokens.'
          : data?.error || 'Could not generate custom token for this UID.';
      setStatusError(msg);
      return null;
    }

    return data.customToken;
  };

  const handleSignInAsUid = async () => {
    if (!isOnline || loadingMode) return;
    setLoadingMode('signin');
    try {
      const customToken = await requestCustomToken();
      if (!customToken) return;

      // Sign out current admin session, clear cached Bunkly state, stash token for clean-boot handoff
      if (auth) {
        try {
          await signOut(auth);
        } catch {
          // proceed with reload handoff even if signOut rejects
        }
      }
      clearBunklyLocalStorage();
      sessionStorage.setItem(IMPERSONATE_STORAGE_KEY, customToken);
      window.location.reload();
    } catch (err) {
      setStatusError(err?.message || 'Failed to sign in as UID.');
    } finally {
      setLoadingMode(null);
    }
  };

  const handleCopyToken = async () => {
    if (!isOnline || loadingMode) return;
    setLoadingMode('copy');
    try {
      const customToken = await requestCustomToken();
      if (!customToken) return;
      await navigator.clipboard.writeText(customToken);
      onShowToast?.(`Copied 30m custom token for ${targetUid.trim()}.`);
    } catch (err) {
      setStatusError(err?.message || 'Clipboard unavailable in this browser.');
    } finally {
      setLoadingMode(null);
    }
  };

  return (
    <div
      data-testid="admin-impersonate-card"
      className="luxury-obsidian-stage rounded-[20px] p-4 sm:p-5 space-y-3 overflow-hidden"
    >
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-white/[0.08] border border-white/[0.12] flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4 text-[#E3C896]" aria-hidden="true" />
          </div>
          <div>
            <h4 className="font-display text-base font-medium text-[#FAF7F0] leading-tight">
              Login by UID (Debug)
            </h4>
            <p className="text-[11px] text-[#A9B49D]">
              Mints a 30-min RS256 Firebase custom token for an existing student doc.
            </p>
          </div>
        </div>
        <span className="brass-pill px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0">
          Admin only
        </span>
      </div>

      <div className="relative z-10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <label htmlFor="admin-impersonate-uid" className="sr-only">
          Target Student UID
        </label>
        <input
          id="admin-impersonate-uid"
          type="text"
          spellCheck={false}
          autoComplete="off"
          placeholder="Target Student UID (e.g., abc123XYZ…)"
          value={targetUid}
          onChange={(e) => {
            setTargetUid(e.target.value);
            if (statusError) setStatusError('');
          }}
          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs font-mono-num text-[#FAF7F0] placeholder:text-[#A9B49D]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E3C896]/60"
        />

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!isOnline || Boolean(loadingMode) || !targetUid.trim()}
            onClick={handleSignInAsUid}
            className="glass-jewel-olive inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{loadingMode === 'signin' ? 'Switching…' : 'Sign In as UID'}</span>
          </button>

          <button
            type="button"
            disabled={!isOnline || Boolean(loadingMode) || !targetUid.trim()}
            onClick={handleCopyToken}
            className="hardware-key inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{loadingMode === 'copy' ? 'Minting…' : 'Copy Token'}</span>
          </button>
        </div>
      </div>

      {statusError && (
        <p role="alert" className="relative z-10 text-xs text-[#F5ACA3] leading-snug">
          {statusError}
        </p>
      )}

      <p className="relative z-10 inline-flex items-start gap-1.5 text-[11px] text-[#E3C896]/90 leading-snug">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#E3C896]" aria-hidden="true" />
        <span>
          Live session as this student—avoid marking attendance unless you intend to edit their logs.
        </span>
      </p>
    </div>
  );
}
