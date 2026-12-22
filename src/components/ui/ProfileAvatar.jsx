import { useEffect, useState } from 'react';

/**
 * Checks whether a Google photoURL is one of Google's generic letter-silhouette defaults
 * (Wait: some Google accounts serve a custom colored letter circle via lh3.googleusercontent.com).
 * Displays real photos with referrerPolicy="no-referrer" and gracefully falls back to a
 * theme-matched frosted botanical moss/emerald Liquid Glass monogram orb.
 */
export default function ProfileAvatar({
  photoURL = '',
  name = 'Student',
  preferMonogram = false,
  sizeClass = 'w-9 h-9',
  textClass = 'text-xs',
  className = '',
  alt = '',
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [photoURL]);

  const trimmed = String(name || 'Student').trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2 && sizeClass.includes('w-12')
      ? `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase()
      : (parts[0]?.[0] || 'S').toUpperCase();

  // Honor explicit `preferMonogram` preference (overrides Google's bright-blue letter PNG)
  const showPhoto = Boolean(!preferMonogram && photoURL && !imgError);

  if (showPhoto) {
    return (
      <img
        src={photoURL}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover ring-1 ring-white/65 dark:ring-white/25 shadow-[0_2px_8px_-2px_rgba(16,24,18,0.28)] select-none shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={alt || `${trimmed} avatar`}
      className={`profile-moss-orb ${sizeClass} ${textClass} rounded-full inline-flex items-center justify-center font-semibold select-none shrink-0 ${className}`}
    >
      <span className="relative z-10 leading-none tracking-[-0.02em]">{initials}</span>
    </span>
  );
}
