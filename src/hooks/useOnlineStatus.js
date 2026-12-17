import { useEffect, useRef, useState } from 'react';

/**
 * Tracks browser online/offline state plus a brief 2.5s `justSynced` pulse
 * when transitioning back online so the header status dot flashes cleanly.
 */
export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [justSynced, setJustSynced] = useState(false);
  const wasOfflineRef = useRef(!isOnline);
  const syncFlashTimerRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleOffline = () => {
      wasOfflineRef.current = true;
      setIsOnline(false);
      setJustSynced(false);
      if (syncFlashTimerRef.current) {
        clearTimeout(syncFlashTimerRef.current);
        syncFlashTimerRef.current = null;
      }
    };

    const handleOnline = () => {
      setIsOnline(true);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setJustSynced(true);
        if (syncFlashTimerRef.current) clearTimeout(syncFlashTimerRef.current);
        syncFlashTimerRef.current = window.setTimeout(() => {
          setJustSynced(false);
          syncFlashTimerRef.current = null;
        }, 2500);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (syncFlashTimerRef.current) clearTimeout(syncFlashTimerRef.current);
    };
  }, []);

  return { isOnline, justSynced };
}
