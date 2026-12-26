import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Building2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Flame,
  GraduationCap,
  Info,
  Layers,
  LayoutGrid,
  Megaphone,
  Pencil,
  Pin,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '../../firebase';
import { STATUS_COLORS } from '../../utils/attendanceMath';
import { addDays, getTodayLocal } from '../../utils/dateUtils';
import {
  createNotice,
  deleteNotice,
  formatRelativeTime,
  isNoticeExpired,
  NOTICE_CATEGORIES,
  NOTICE_PRIORITIES,
  updateNotice,
} from '../../utils/noticesService';
import {
  buildVnitBranchSummary,
  exportStudentsToCsv,
  normalizeStudentRecord,
} from '../../utils/adminAnalytics';
import { formatLastSeen, getInitials, isUserOnline } from '../../utils/presence';
import { getBranchMeta, VNIT_S2027_BRANCHES } from '../../data/vnitS2027Preset';
import StudentDetailDrawer from './StudentDetailDrawer';
import HolidaySilenceCard from './HolidaySilenceCard';
import TimetablePacksManager from './TimetablePacksManager';
import AdminImpersonateCard from './AdminImpersonateCard';

const YEAR_PILLS = ['All Years', '1st Year', '2nd Year', '3rd Year', '4th Year'];

const SORT_OPTIONS = [
  { id: 'onlineFirst', label: 'Online First' },
  { id: 'atRiskDesc', label: 'Most At-Risk Subjects (High → Low)' },
  { id: 'branchAsc', label: 'Branch (A → Z)' },
  { id: 'nameAsc', label: 'Name (A → Z)' },
  { id: 'batchAsc', label: 'Batch / Section (1 → 4)' },
  { id: 'lowestAsc', label: 'Lowest Subject % (Low → High)' },
  { id: 'recentDesc', label: 'Recently Active' },
];

function sortStudentRecords(list, sortKey, nowMs = Date.now()) {
  const arr = [...list];
  arr.sort((a, b) => {
    if (sortKey === 'onlineFirst') {
      const oa = isUserOnline(a.presence, nowMs) ? 1 : 0;
      const ob = isUserOnline(b.presence, nowMs) ? 1 : 0;
      if (ob !== oa) return ob - oa;
      const la = Number(a.presence?.lastSeenAt?.toMillis?.() ?? a.presence?.lastSeenAt ?? 0);
      const lb = Number(b.presence?.lastSeenAt?.toMillis?.() ?? b.presence?.lastSeenAt ?? 0);
      if (lb !== la) return lb - la;
      return b.lastUpdatedMs - a.lastUpdatedMs;
    }
    if (sortKey === 'atRiskDesc') {
      if (b.atRiskCount !== a.atRiskCount) return b.atRiskCount - a.atRiskCount;
      const pa = a.lowestSubjectPct ?? 999;
      const pb = b.lowestSubjectPct ?? 999;
      if (pa !== pb) return pa - pb;
      return b.lastUpdatedMs - a.lastUpdatedMs;
    }
    if (sortKey === 'branchAsc') {
      const cmp = String(a.branch || '').localeCompare(String(b.branch || ''));
      if (cmp !== 0) return cmp;
      return String(a.name || '').localeCompare(String(b.name || ''));
    }
    if (sortKey === 'nameAsc') {
      return String(a.name || '').localeCompare(String(b.name || ''));
    }
    if (sortKey === 'batchAsc') {
      const ba = a.batch ?? 99;
      const bb = b.batch ?? 99;
      if (ba !== bb) return ba - bb;
      const sa = String(a.section || '');
      const sb = String(b.section || '');
      if (sa !== sb) return sa.localeCompare(sb);
      return String(a.name || '').localeCompare(String(b.name || ''));
    }
    if (sortKey === 'lowestAsc') {
      const pa = a.lowestSubjectPct ?? 999;
      const pb = b.lowestSubjectPct ?? 999;
      if (pa !== pb) return pa - pb;
      return b.atRiskCount - a.atRiskCount;
    }
    if (sortKey === 'recentDesc') {
      const da = a.lastActiveDate || '';
      const dbStr = b.lastActiveDate || '';
      if (da !== dbStr) return dbStr.localeCompare(da);
      return b.lastUpdatedMs - a.lastUpdatedMs;
    }
    return 0;
  });
  return arr;
}

function StudentHealthBadge({ row }) {
  if (row.atRiskCount > 0) {
    const lowestMeta = STATUS_COLORS[row.lowestStatus] || STATUS_COLORS.danger;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono-num font-semibold bg-[#AE422B]/14 text-[#872E1B] border border-[#AE422B]/30">
          {row.atRiskCount} subject{row.atRiskCount === 1 ? '' : 's'} &lt; 75%
        </span>
        {row.lowestSubjectPct !== null && (
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono-num font-semibold bg-[#FAF7F0] border border-[#E4DAC7]"
            style={{ color: lowestMeta.hex }}
          >
            {row.lowestSubjectCode ? `${row.lowestSubjectCode} · ` : ''}
            {row.lowestSubjectPct.toFixed(0)}%
          </span>
        )}
      </div>
    );
  }
  if (row.status === 'safe') {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#3F4F24]/12 text-[#2E3B18] border border-[#3F4F24]/25">
          All Safe
        </span>
        <span className="text-[11px] font-mono-num text-[#5C6152]">
          {row.safeCount}/{row.trackedCount}
        </span>
      </div>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#E4DAC7]/55 text-[#4A5042] border border-[#E4DAC7]">
      {row.totalSubjects > 0 ? 'No logs yet' : 'No schedule'}
    </span>
  );
}

function StudentAvatar({ name, photoURL, isOnline, size = 'md', failedUrls, onImageError }) {
  const dims = size === 'sm' ? 'w-8 h-8 text-[11px]' : 'w-9 h-9 text-xs';
  const dotDims = size === 'sm' ? 'w-2.5 h-2.5' : 'w-2.5 h-2.5';
  const showImg = Boolean(photoURL && !failedUrls?.has(photoURL));

  return (
    <div className="relative shrink-0">
      {showImg ? (
        <img
          src={photoURL}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => onImageError?.(photoURL)}
          className={`${dims} rounded-full object-cover border border-[#E4DAC7]`}
        />
      ) : (
        <div
          className={`${dims} rounded-full bg-[#3F4F24]/15 text-[#2E3B18] font-semibold flex items-center justify-center border border-[#3F4F24]/20`}
        >
          {getInitials(name)}
        </div>
      )}
      {isOnline && (
        <span
          title="Online now"
          className={`absolute -bottom-0.5 -right-0.5 ${dotDims} rounded-full bg-emerald-500 ring-2 ring-[#FAF7F0] dark:ring-[#181D14] animate-pulse`}
        />
      )}
    </div>
  );
}

function PushBadge({ sub }) {
  if (!sub) return null;
  if (sub.enabled === true) {
    const freq = sub.frequency === '3x' ? '3x' : '2x';
    const styleLabel = sub.lockScreenStyle === 'discreet' ? 'Discreet' : 'Companion';
    return (
      <span
        title={`Push On · ${freq}/day · ${styleLabel}`}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#3F4F24]/12 text-[#2E3B18] dark:bg-[#8FB359]/18 dark:text-[#C5E395] border border-[#3F4F24]/25 whitespace-nowrap"
      >
        <BellRing className="w-2.5 h-2.5" />
        <span>Push On</span>
        <span className="opacity-70 font-mono-num">· {freq}</span>
      </span>
    );
  }
  if (sub.permissionState === 'denied') {
    return (
      <span
        title="Notifications blocked in browser/phone settings"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#AE422B]/12 text-[#872E1B] dark:bg-[#E26D56]/18 dark:text-[#F8B4A6] border border-[#AE422B]/30 whitespace-nowrap"
      >
        <span>Blocked</span>
      </span>
    );
  }
  if (sub.permissionState === 'revoked' || sub.disabledReason === 'push_service_gone') {
    return (
      <span
        title={sub.revokedAt ? `Revoked (${sub.revokedAt.slice(0, 10)})` : 'Subscription expired or revoked'}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#C98A2E]/14 text-[#87530E] dark:bg-[#E2A84B]/18 dark:text-[#F3CA7E] border border-[#C98A2E]/30 whitespace-nowrap"
      >
        <span>Revoked</span>
      </span>
    );
  }
  return null;
}

function StudentDirectoryList({
  students,
  loading,
  onSelectStudent,
  showCollegeColumn = true,
  subscriberMap = null,
  nowMs = Date.now(),
  failedAvatarUrls = null,
  onAvatarError = null,
}) {
  if (loading) {
    return (
      <div className="glass-liquid-card rounded-3xl p-8 text-center text-xs text-[#5C6152]">
        Loading student records from Cloud Firestore…
      </div>
    );
  }

  if (students.length === 0) {
    return (
      <div className="glass-liquid-card rounded-3xl p-8 text-center text-xs text-[#5C6152]">
        No matching students found for the current filters.
      </div>
    );
  }

  return (
    <>
      {/* Mobile Compact Cards (< md) */}
      <div className="md:hidden space-y-2.5">
        {students.map((row) => {
          const sectionBatch = [
            row.section || null,
            row.batch ? `P${row.batch}/T${row.batch}` : null,
          ]
            .filter(Boolean)
            .join(' · ');
          const onlineNow = isUserOnline(row.presence, nowMs);
          const seenLabel = formatLastSeen(row.presence, nowMs);
          const pushSub = subscriberMap?.get(row.uid) || null;
          return (
            <button
              key={row.uid}
              type="button"
              onClick={() => onSelectStudent(row)}
              className="w-full text-left glass-liquid-card rounded-2xl p-4 space-y-2.5 active:scale-[0.99] transition-transform cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <StudentAvatar
                    name={row.name}
                    photoURL={row.photoURL}
                    isOnline={onlineNow}
                    size="md"
                    failedUrls={failedAvatarUrls}
                    onImageError={onAvatarError}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#161A11] truncate">{row.name}</p>
                    <p className="text-[11px] text-[#5C6152] truncate">{row.email}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#5C6152] shrink-0 mt-1" />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded-full bg-[#3F4F24]/10 text-[#2E3B18] font-semibold font-mono-num">
                  {row.branch}
                  {sectionBatch ? ` · ${sectionBatch}` : ''}
                </span>
                <span className="px-2 py-0.5 rounded-full glass-liquid-inset text-[#4A5042]">
                  {row.year}
                </span>
                {showCollegeColumn && (
                  <span className="px-2 py-0.5 rounded-full glass-liquid-inset text-[#4A5042] truncate max-w-[160px]">
                    {row.college}
                  </span>
                )}
                <PushBadge sub={pushSub} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E4DAC7]/70">
                <StudentHealthBadge row={row} />
                <div className="inline-flex items-center gap-2 text-[11px] font-mono-num text-[#5C6152]">
                  <span className={onlineNow ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''}>
                    {seenLabel}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[#8E5B12]">
                    <Flame className="w-3 h-3" />
                    {row.streak || 0}d
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Desktop Directory Table (md+) */}
      <div className="hidden md:block glass-liquid-card rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#E4DAC7] bg-[#F4EFE6]/85 text-[11px] uppercase tracking-wider text-[#5C6152]">
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">
                  {showCollegeColumn ? 'College · Branch · Batch' : 'Branch · Section/Batch · Year'}
                </th>
                <th className="px-4 py-3 font-semibold">75% Subject Health</th>
                <th className="px-4 py-3 font-semibold">Status &amp; Streak</th>
                <th className="px-4 py-3 font-semibold text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DAC7]/75 text-sm">
              {students.map((row) => {
                const sectionBatch = [
                  row.section || null,
                  row.batch ? `P${row.batch}/T${row.batch}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                const onlineNow = isUserOnline(row.presence, nowMs);
                const seenLabel = formatLastSeen(row.presence, nowMs);
                const pushSub = subscriberMap?.get(row.uid) || null;
                return (
                  <tr
                    key={row.uid}
                    onClick={() => onSelectStudent(row)}
                    className="hover:bg-[#F4EFE6]/75 transition-colors cursor-pointer group"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <StudentAvatar
                          name={row.name}
                          photoURL={row.photoURL}
                          isOnline={onlineNow}
                          size="sm"
                          failedUrls={failedAvatarUrls}
                          onImageError={onAvatarError}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="font-semibold text-[#161A11] truncate">{row.name}</p>
                            <PushBadge sub={pushSub} />
                          </div>
                          <p className="text-[11px] text-[#5C6152] truncate">{row.email}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {showCollegeColumn && (
                          <span className="text-xs font-medium text-[#1F2418]">
                            {row.college} ·
                          </span>
                        )}
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#3F4F24]/10 text-[#2E3B18] text-xs font-mono-num font-semibold">
                          {row.branch}
                          {sectionBatch ? ` · ${sectionBatch}` : ''}
                        </span>
                        <span className="text-[11px] text-[#5C6152]">{row.year}</span>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <StudentHealthBadge row={row} />
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5 text-xs font-mono-num text-[#4A5042]">
                        <span
                          className={
                            onlineNow
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : ''
                          }
                        >
                          {seenLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C98A2E]/12 text-[#8E5B12] text-[11px] font-semibold">
                          <Flame className="w-3 h-3" />
                          {row.streak || 0}d
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3F4F24] group-hover:translate-x-0.5 transition-transform">
                        Inspect
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export default function AdminDashboard({
  user = null,
  adminUid = '',
  adminName = 'Administrator',
  notices = [],
  adminState = null,
  onShowToast = null,
  onPacksChanged = null,
}) {
  const { isOnline } = useOnlineStatus();
  const todayIso = getTodayLocal();
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'vnit' | 'other' | 'notices' | 'packs'
  const [rows, setRows] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [subscriberError, setSubscriberError] = useState('');
  const [failedAvatarUrls, setFailedAvatarUrls] = useState(() => new Set());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showRulesHelp, setShowRulesHelp] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const handleAvatarError = useCallback((url) => {
    if (!url) return;
    setFailedAvatarUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  // Overview Tab Filters
  const [overviewSearch, setOverviewSearch] = useState('');
  const [overviewRisk, setOverviewRisk] = useState('all'); // 'all' | 'danger' | 'safe' | 'no_logs'
  const [overviewSort, setOverviewSort] = useState('atRiskDesc');

  // VNIT Hub Filters
  const [vnitYear, setVnitYear] = useState('All Years');
  const [vnitRisk, setVnitRisk] = useState('all'); // 'all' | 'danger' | 'safe'
  const [vnitSort, setVnitSort] = useState('atRiskDesc');
  const [vnitSearch, setVnitSearch] = useState('');
  const [selectedVnitBranch, setSelectedVnitBranch] = useState('ALL');
  const [hideEmptyBranches, setHideEmptyBranches] = useState(false);
  const [vnitSubFilter, setVnitSubFilter] = useState('ALL'); // 'ALL' | 'SEC_1' | 'SEC_2' | 'BATCH_1'..'BATCH_4'
  const vnitListRef = useRef(null);

  // Other Colleges Filters
  const [otherCollegeFilter, setOtherCollegeFilter] = useState('ALL');
  const [otherYear, setOtherYear] = useState('All Years');
  const [otherRisk, setOtherRisk] = useState('all');
  const [otherSort, setOtherSort] = useState('atRiskDesc');
  const [otherSearch, setOtherSearch] = useState('');

  // Broadcast Notices composer state
  const [editingNoticeId, setEditingNoticeId] = useState(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticePriority, setNoticePriority] = useState('info');
  const [noticeCategory, setNoticeCategory] = useState('General');
  const [noticeAudience, setNoticeAudience] = useState('ALL'); // 'ALL' | 'VNIT' | 'VNIT_BRANCH' | 'CUSTOM'
  const [noticeTargetBranch, setNoticeTargetBranch] = useState('ALL');
  const [noticeExpiresOn, setNoticeExpiresOn] = useState('');
  const [noticePinned, setNoticePinned] = useState(false);
  const [sendPushAlso, setSendPushAlso] = useState(true);
  const [attachHoliday, setAttachHoliday] = useState(false);
  const [holLabel, setHolLabel] = useState('');
  const [holStart, setHolStart] = useState(todayIso);
  const [holEnd, setHolEnd] = useState(todayIso);
  const [attachOverride, setAttachOverride] = useState(false);
  const [ovrDate, setOvrDate] = useState(todayIso);
  const [ovrFollowDay, setOvrFollowDay] = useState('Tue');
  const [ovrLabel, setOvrLabel] = useState('');
  const [savingNotice, setSavingNotice] = useState(false);
  const [noticeFormError, setNoticeFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const effectiveAdminUid = adminUid || import.meta.env.VITE_ADMIN_UID || 'YOUR_ADMIN_UID';
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'unknown-project';
  const rulesSnippet = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
      allow read, write: if request.auth != null && request.auth.uid == "${effectiveAdminUid}";
    }
    match /notices/{noticeId} {
      allow read: if request.auth != null;
      allow write: if request.auth != null && request.auth.uid == "${effectiveAdminUid}";
    }
  }
}`;

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(rulesSnippet);
      setCopiedRules(true);
      setTimeout(() => setCopiedRules(false), 2000);
    } catch {
      // Ignore
    }
  };

  const fetchSubscribers = useCallback(async () => {
    try {
      const activeUser = user || auth?.currentUser;
      const idToken = activeUser?.getIdToken ? await activeUser.getIdToken() : '';
      if (!idToken) {
        setSubscriberError('Missing auth token');
        return;
      }
      const resp = await fetch('/api/admin-notify', {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const rawText = await resp.text();
      let json = null;
      try {
        json = JSON.parse(rawText);
      } catch {
        json = null;
      }
      const isPreviewHtml = !json && /^\s*<!doctype|^\s*<html/i.test(rawText);
      if (!resp.ok || !json?.ok) {
        if (isPreviewHtml) {
          setSubscriberError('PREVIEW_MODE');
          return;
        }
        const msg =
          json?.reason === 'missing_service_account'
            ? 'Server key missing'
            : json?.error || json?.reason || `HTTP ${resp.status}`;
        console.error('[AdminDashboard] GET /api/admin-notify failed:', resp.status, rawText.slice(0, 300));
        setSubscriberError(msg);
        return;
      }
      setSubscriberError('');
      setSubscribers(Array.isArray(json.subscribers) ? json.subscribers : []);
    } catch (err) {
      console.error('[AdminDashboard] GET /api/admin-notify network error:', err);
      setSubscriberError('API unreachable');
    }
  }, [user]);

  const fetchAllStudents = useCallback(async (opts = {}) => {
    const silent = Boolean(opts?.silent);
    if (!db) {
      if (!silent) {
        setError('Cloud Firestore is not initialized.');
        setLoading(false);
      }
      return;
    }
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      let snap;
      try {
        snap = await getDocsFromServer(collection(db, 'users'));
      } catch {
        snap = await getDocs(collection(db, 'users'));
      }
      const computed = snap.docs.map((docSnap) => normalizeStudentRecord(docSnap, todayIso));
      setRows(computed);
      setNowMs(Date.now());
    } catch (err) {
      if (!silent) {
        setError(
          err?.message ||
            'Failed to fetch students from Firestore. Verify Firestore read permissions for the admin UID.'
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [todayIso]);

  useEffect(() => {
    fetchAllStudents();
    fetchSubscribers();
  }, [fetchAllStudents, fetchSubscribers]);

  // Auto-refresh live presence & push subscriber counts every 30s while visible
  useEffect(() => {
    if (!isOnline) return undefined;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      fetchAllStudents({ silent: true });
      fetchSubscribers();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [isOnline, fetchAllStudents, fetchSubscribers]);

  const handleSeedDemoStudents = async () => {
    if (!db) return;
    setSeeding(true);
    setError('');
    try {
      const demoStudents = [
        {
          id: 'demo_student_1',
          displayName: 'Ananya Rao',
          email: 'ananya.rao@vnit.ac.in',
          studentProfile: {
            name: 'Ananya Rao',
            college: 'VNIT Nagpur',
            year: '1st Year',
            branch: 'CSE',
            section: 'R1',
            batch: 1,
            isVnitS2027: true,
            completed: true,
          },
          branch: 'CSE (R1)',
          subjects: [
            { id: 'CSLA102-L', code: 'CSLA102', name: 'Data Structures & Program Design - I (Lecture)', type: 'Lecture', weight: 1, initialAttended: 22, initialTotal: 25 },
            { id: 'CSLA102-P', code: 'CSLA102', name: 'Data Structures & Program Design - I (Lab)', type: 'Lab', weight: 2, initialAttended: 12, initialTotal: 18 },
            { id: 'MALA102-T', code: 'MALA102', name: 'Mathematics II (Tutorial)', type: 'Tutorial', weight: 1, initialAttended: 18, initialTotal: 22 },
          ],
        },
        {
          id: 'demo_student_2',
          displayName: 'Rohan Kulkarni',
          email: 'rohan.k@vnit.ac.in',
          studentProfile: {
            name: 'Rohan Kulkarni',
            college: 'VNIT Nagpur',
            year: '1st Year',
            branch: 'ECE',
            section: 'S2',
            batch: 3,
            isVnitS2027: true,
            completed: true,
          },
          branch: 'ECE (S2)',
          subjects: [
            { id: 'ECLA102-L', code: 'ECLA102', name: 'Electronic Circuits (Lecture)', type: 'Lecture', weight: 1, initialAttended: 20, initialTotal: 22 },
            { id: 'HULA101-L', code: 'HULA101', name: 'English & Corporate Comm. (Lecture)', type: 'Lecture', weight: 1, initialAttended: 19, initialTotal: 23 },
            { id: 'ECLA102-P', code: 'ECLA102', name: 'Electronic Circuits (Lab)', type: 'Lab', weight: 2, initialAttended: 16, initialTotal: 18 },
          ],
        },
        {
          id: 'demo_student_3',
          displayName: 'Meera Nair',
          email: 'meera.nair@btech.edu',
          studentProfile: {
            name: 'Meera Nair',
            college: 'COEP Pune',
            year: '2nd Year',
            branch: 'CSE',
            completed: true,
          },
          branch: 'B.Tech CSE — Sem 4',
          subjects: [
            { id: 's1', code: 'CS201', name: 'Data Structures', type: 'Lecture', weight: 1, initialAttended: 14, initialTotal: 22 },
            { id: 's2', code: 'CS205', name: 'Operating Systems', type: 'Lecture', weight: 1, initialAttended: 16, initialTotal: 23 },
          ],
        },
      ];

      await Promise.all(
        demoStudents.map((st) =>
          setDoc(doc(db, 'users', st.id), {
            displayName: st.displayName,
            email: st.email,
            photoURL: '',
            isDemoStudent: true,
            studentProfile: st.studentProfile,
            profile: {
              studentName: st.displayName,
              branch: st.branch,
              targetPercentage: 75,
              onboardingCompleted: true,
            },
            subjects: st.subjects,
            logs: {},
            lastUpdated: serverTimestamp(),
          })
        )
      );
      await fetchAllStudents();
    } catch (err) {
      setError(
        `Could not seed test students (${err?.message || 'permission denied'}).`
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleClearDemoStudents = async () => {
    if (!db) return;
    setSeeding(true);
    setError('');
    try {
      const demoIds = rows.filter((r) => r.isDemoStudent).map((r) => r.uid);
      await Promise.all(demoIds.map((id) => deleteDoc(doc(db, 'users', id))));
      await fetchAllStudents();
    } catch (err) {
      setError(err?.message || 'Could not remove test students.');
    } finally {
      setSeeding(false);
    }
  };

  const subscriberMap = useMemo(() => {
    const map = new Map();
    subscribers.forEach((s) => {
      if (s?.uid) map.set(s.uid, s);
    });
    return map;
  }, [subscribers]);

  // Global KPI Metrics
  const globalMetrics = useMemo(() => {
    const totalStudents = rows.length;
    const activeTodayCount = rows.filter((r) => r.isActiveToday).length;
    const onlineNowCount = rows.filter((r) => isUserOnline(r.presence, nowMs)).length;
    const pushEnabledCount = subscribers.filter((s) => s?.enabled === true).length;
    const blockedCount = subscribers.filter((s) => s?.permissionState === 'denied').length;
    const revokedCount = subscribers.filter(
      (s) => s?.permissionState === 'revoked' || s?.disabledReason === 'push_service_gone'
    ).length;
    const vnitStudents = rows.filter((r) => r.isVnit);
    const otherStudents = rows.filter((r) => !r.isVnit);
    const needsAttentionCount = rows.filter((r) => r.atRiskCount > 0).length;
    return {
      totalStudents,
      activeTodayCount,
      onlineNowCount,
      pushEnabledCount,
      blockedCount,
      revokedCount,
      vnitCount: vnitStudents.length,
      otherCount: otherStudents.length,
      needsAttentionCount,
      vnitStudents,
      otherStudents,
    };
  }, [rows, subscribers, nowMs]);

  // Tab 1: Overview Filtered & Sorted
  const overviewList = useMemo(() => {
    const q = overviewSearch.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (overviewRisk === 'online' && !isUserOnline(r.presence, nowMs)) return false;
      if (overviewRisk === 'push_on' && !subscriberMap.get(r.uid)?.enabled) return false;
      if (overviewRisk === 'push_blocked' && subscriberMap.get(r.uid)?.permissionState !== 'denied') return false;
      if (overviewRisk === 'no_push' && subscriberMap.get(r.uid)?.enabled) return false;
      if (overviewRisk === 'danger' && r.atRiskCount === 0) return false;
      if (overviewRisk === 'safe' && r.status !== 'safe') return false;
      if (overviewRisk === 'no_logs' && r.status !== 'no_logs') return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.branch.toLowerCase().includes(q) ||
        r.college.toLowerCase().includes(q)
      );
    });
    const effectiveSort = overviewRisk === 'online' ? 'onlineFirst' : overviewSort;
    return sortStudentRecords(filtered, effectiveSort, nowMs);
  }, [rows, overviewSearch, overviewRisk, overviewSort, nowMs, subscriberMap]);

  // Tab 2: VNIT Hub Base Filtered (before branch card selection, so branch summary grid reflects Year + Risk + Search!)
  const vnitToolbarFiltered = useMemo(() => {
    const q = vnitSearch.trim().toLowerCase();
    return globalMetrics.vnitStudents.filter((r) => {
      if (vnitYear !== 'All Years' && r.year !== vnitYear) return false;
      if (vnitRisk === 'danger' && r.atRiskCount === 0) return false;
      if (vnitRisk === 'safe' && r.status !== 'safe') return false;
      if (!q) return true;
      const batchTokens = [
        r.section,
        r.batch ? `batch ${r.batch}` : '',
        r.batch ? `p${r.batch}` : '',
        r.batch ? `t${r.batch}` : '',
        r.branchCode,
      ]
        .join(' ')
        .toLowerCase();
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.branch.toLowerCase().includes(q) ||
        batchTokens.includes(q)
      );
    });
  }, [globalMetrics.vnitStudents, vnitYear, vnitRisk, vnitSearch]);

  const vnitBranchSummaries = useMemo(
    () => buildVnitBranchSummary(vnitToolbarFiltered, todayIso),
    [vnitToolbarFiltered, todayIso]
  );

  const visibleBranchCards = useMemo(() => {
    if (!hideEmptyBranches) return vnitBranchSummaries;
    return vnitBranchSummaries.filter((b) => b.studentCount > 0);
  }, [vnitBranchSummaries, hideEmptyBranches]);

  const selectedBranchMeta = useMemo(
    () => (selectedVnitBranch !== 'ALL' ? getBranchMeta(selectedVnitBranch) : null),
    [selectedVnitBranch]
  );

  const branchSubFilterOptions = useMemo(() => {
    if (!selectedBranchMeta) return [];
    const opts = [{ id: 'ALL', label: 'All Batches' }];
    if (selectedBranchMeta.batchCount === 4) {
      const [s1, s2] = selectedBranchMeta.sections;
      opts.push({ id: 'SEC_1', label: `Sec 1 (${s1} · P1/T1–P2/T2)` });
      opts.push({ id: 'SEC_2', label: `Sec 2 (${s2} · P3/T3–P4/T4)` });
      opts.push({ id: 'BATCH_1', label: 'Batch 1' });
      opts.push({ id: 'BATCH_2', label: 'Batch 2' });
      opts.push({ id: 'BATCH_3', label: 'Batch 3' });
      opts.push({ id: 'BATCH_4', label: 'Batch 4' });
    } else if (selectedBranchMeta.batchCount === 2) {
      opts.push({ id: 'BATCH_1', label: 'Batch 1 (P1/T1)' });
      opts.push({ id: 'BATCH_2', label: 'Batch 2 (P2/T2)' });
    } else {
      opts.push({ id: 'BATCH_1', label: 'Batch 1' });
    }
    return opts;
  }, [selectedBranchMeta]);

  const vnitList = useMemo(() => {
    const branchFiltered = vnitToolbarFiltered.filter((r) => {
      if (selectedVnitBranch !== 'ALL' && r.branchCode !== selectedVnitBranch) return false;
      if (vnitSubFilter === 'SEC_1') return r.batch === 1 || r.batch === 2;
      if (vnitSubFilter === 'SEC_2') return r.batch === 3 || r.batch === 4;
      if (vnitSubFilter.startsWith('BATCH_')) {
        const bNum = Number(vnitSubFilter.replace('BATCH_', ''));
        return r.batch === bNum;
      }
      return true;
    });
    return sortStudentRecords(branchFiltered, vnitSort);
  }, [vnitToolbarFiltered, selectedVnitBranch, vnitSubFilter, vnitSort]);

  // Tab 3: Other Colleges
  const otherCollegeCounts = useMemo(() => {
    const map = new Map();
    globalMetrics.otherStudents.forEach((s) => {
      const key = s.college || 'Unassigned / Profile Pending';
      map.set(key, (map.get(key) || 0) + 1);
    });
    return [...map.entries()]
      .map(([college, count]) => ({ college, count }))
      .sort((a, b) => b.count - a.count || a.college.localeCompare(b.college));
  }, [globalMetrics.otherStudents]);

  const otherList = useMemo(() => {
    const q = otherSearch.trim().toLowerCase();
    const filtered = globalMetrics.otherStudents.filter((r) => {
      if (otherCollegeFilter !== 'ALL' && r.college !== otherCollegeFilter) return false;
      if (otherYear !== 'All Years' && r.year !== otherYear) return false;
      if (otherRisk === 'danger' && r.atRiskCount === 0) return false;
      if (otherRisk === 'safe' && r.status !== 'safe') return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.branch.toLowerCase().includes(q) ||
        r.college.toLowerCase().includes(q)
      );
    });
    return sortStudentRecords(filtered, otherSort);
  }, [
    globalMetrics.otherStudents,
    otherCollegeFilter,
    otherYear,
    otherRisk,
    otherSort,
    otherSearch,
  ]);

  const activeExportStudents =
    activeTab === 'vnit' ? vnitList : activeTab === 'other' ? otherList : overviewList;

  const handleSelectVnitBranchCard = (branchCode) => {
    setSelectedVnitBranch(branchCode);
    setVnitSubFilter('ALL');
    window.setTimeout(() => {
      vnitListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleClearVnitFilters = () => {
    setVnitYear('All Years');
    setVnitRisk('all');
    setVnitSearch('');
    setSelectedVnitBranch('ALL');
    setVnitSubFilter('ALL');
    setVnitSort('atRiskDesc');
  };

  const hasActiveVnitFilters =
    vnitYear !== 'All Years' ||
    vnitRisk !== 'all' ||
    vnitSearch.trim() !== '' ||
    selectedVnitBranch !== 'ALL' ||
    vnitSubFilter !== 'ALL';

  const handleExportActiveView = () => {
    const suffix =
      activeTab === 'vnit'
        ? selectedVnitBranch !== 'ALL'
          ? `vnit-${selectedVnitBranch.toLowerCase()}`
          : 'vnit-all'
        : activeTab === 'other'
        ? 'other-colleges'
        : 'all-students';
    exportStudentsToCsv(activeExportStudents, `bunkly-${suffix}-${todayIso}.csv`);
    onShowToast?.(`Exported ${activeExportStudents.length} student records to CSV.`);
  };

  // Notice Composer Handlers
  const resetNoticeForm = () => {
    setEditingNoticeId(null);
    setNoticeTitle('');
    setNoticeBody('');
    setNoticePriority('info');
    setNoticeCategory('General');
    setNoticeAudience('ALL');
    setNoticeTargetBranch('ALL');
    setNoticeExpiresOn('');
    setNoticePinned(false);
    setSendPushAlso(true);
    setAttachHoliday(false);
    setHolLabel('');
    setHolStart(todayIso);
    setHolEnd(todayIso);
    setAttachOverride(false);
    setOvrDate(todayIso);
    setOvrFollowDay('Tue');
    setOvrLabel('');
    setNoticeFormError('');
  };

  const handleCategoryChange = (cat) => {
    setNoticeCategory(cat);
    if (cat === 'Holiday' || cat === 'Exam') {
      setAttachHoliday(true);
      if (!holLabel.trim()) {
        setHolLabel(cat === 'Holiday' ? 'College Holiday' : 'Exam Break');
      }
    }
  };

  const handleSubmitNotice = async (e) => {
    e.preventDefault();
    if (!isOnline) {
      setNoticeFormError('You are offline — reconnect to publish or update notices.');
      return;
    }
    if (!noticeTitle.trim()) {
      setNoticeFormError('Please enter a notice title.');
      return;
    }
    setNoticeFormError('');
    setSavingNotice(true);

    const resolvedAudience =
      noticeAudience === 'VNIT' || noticeAudience === 'VNIT_BRANCH' ? noticeAudience : 'ALL';
    const resolvedBranch =
      resolvedAudience === 'VNIT'
        ? 'ALL'
        : resolvedAudience === 'VNIT_BRANCH'
        ? noticeTargetBranch.trim() || 'CSE'
        : noticeAudience === 'CUSTOM'
        ? noticeTargetBranch.trim() || 'ALL'
        : 'ALL';

    const payload = {
      title: noticeTitle.trim().slice(0, 120),
      body: noticeBody.trim(),
      priority: noticePriority,
      category: noticeCategory,
      targetAudience: resolvedAudience,
      targetBranch: resolvedBranch,
      pinned: noticePinned,
      expiresOn: noticeExpiresOn || null,
      holidaySync:
        attachHoliday && holStart
          ? {
              label: holLabel.trim() || noticeTitle.trim(),
              startDate: holStart,
              endDate: holEnd && holEnd >= holStart ? holEnd : holStart,
            }
          : null,
      dayOverrideSync:
        attachOverride && ovrDate
          ? {
              date: ovrDate,
              followDay: ovrFollowDay,
              label: ovrLabel.trim() || `Instruction Day (${ovrFollowDay} Timetable)`,
            }
          : null,
      authorName: adminName,
    };

    try {
      let savedNoticeId = editingNoticeId;
      if (editingNoticeId) {
        await updateNotice(editingNoticeId, payload);
      } else {
        const createdRef = await createNotice(payload);
        savedNoticeId = createdRef?.id || '';
      }

      const baseToast = editingNoticeId ? 'Broadcast notice updated' : 'Notice posted';
      if (sendPushAlso) {
        try {
          const activeUser = user || auth?.currentUser;
          const idToken = activeUser?.getIdToken ? await activeUser.getIdToken() : '';
          if (!idToken) {
            onShowToast?.(`${baseToast} • Push skipped (missing auth token)`);
          } else {
            const pushResp = await fetch('/api/admin-notify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                noticeId: savedNoticeId,
                title: payload.title,
                body: payload.body,
                url: '/',
              }),
            });
            const pushJson = await pushResp.json().catch(() => null);
            if (pushResp.ok && pushJson?.ok) {
              const sentCount = Number(pushJson.sent || 0);
              const devLabel = sentCount === 1 ? '1 device' : `${sentCount} devices`;
              onShowToast?.(`${baseToast} • Push sent to ${devLabel}`);
            } else if (pushJson?.reason === 'missing_vapid_or_service_account') {
              onShowToast?.(`${baseToast} • Push skipped (server keys missing)`);
            } else {
              onShowToast?.(`${baseToast} • Push delivery unavailable`);
            }
          }
        } catch {
          onShowToast?.(`${baseToast} • Push delivery unavailable`);
        }
      } else {
        onShowToast?.(editingNoticeId ? 'Broadcast notice updated.' : 'Notice broadcasted to students.');
      }

      resetNoticeForm();
    } catch (err) {
      setNoticeFormError(err?.message || 'Failed to publish notice.');
    } finally {
      setSavingNotice(false);
    }
  };

  const handleEditNotice = (n) => {
    setEditingNoticeId(n.id);
    setNoticeTitle(n.title);
    setNoticeBody(n.body || '');
    setNoticePriority(n.priority || 'info');
    setNoticeCategory(n.category || 'General');
    const aud = n.targetAudience || 'ALL';
    if (aud === 'VNIT') {
      setNoticeAudience('VNIT');
      setNoticeTargetBranch('ALL');
    } else if (aud === 'VNIT_BRANCH') {
      setNoticeAudience('VNIT_BRANCH');
      setNoticeTargetBranch(n.targetBranch && n.targetBranch !== 'ALL' ? n.targetBranch : 'CSE');
    } else if (n.targetBranch && n.targetBranch !== 'ALL') {
      setNoticeAudience('CUSTOM');
      setNoticeTargetBranch(n.targetBranch);
    } else {
      setNoticeAudience('ALL');
      setNoticeTargetBranch('ALL');
    }
    setNoticeExpiresOn(n.expiresOn || '');
    setNoticePinned(Boolean(n.pinned));
    setSendPushAlso(false);
    if (n.holidaySync) {
      setAttachHoliday(true);
      setHolLabel(n.holidaySync.label || '');
      setHolStart(n.holidaySync.startDate || todayIso);
      setHolEnd(n.holidaySync.endDate || n.holidaySync.startDate || todayIso);
    } else {
      setAttachHoliday(false);
    }
    if (n.dayOverrideSync) {
      setAttachOverride(true);
      setOvrDate(n.dayOverrideSync.date || todayIso);
      setOvrFollowDay(n.dayOverrideSync.followDay || 'Tue');
      setOvrLabel(n.dayOverrideSync.label || '');
    } else {
      setAttachOverride(false);
    }
    setNoticeFormError('');
  };

  const handleTogglePin = async (n) => {
    try {
      await updateNotice(n.id, { pinned: !n.pinned });
      onShowToast?.(n.pinned ? 'Unpinned notice.' : 'Pinned notice.');
    } catch (err) {
      setNoticeFormError(err?.message || 'Could not update pin state.');
    }
  };

  const handleDeleteNotice = async (id) => {
    try {
      await deleteNotice(id);
      setConfirmDeleteId(null);
      if (editingNoticeId === id) resetNoticeForm();
      onShowToast?.('Notice deleted.');
    } catch (err) {
      setNoticeFormError(err?.message || 'Could not delete notice.');
    }
  };

  const previewPriorityColor =
    NOTICE_PRIORITIES.find((p) => p.id === noticePriority)?.color || '#3F4F24';

  const tabHeading =
    activeTab === 'vnit'
      ? 'VNIT Nagpur Hub'
      : activeTab === 'other'
      ? 'Other Colleges Directory'
      : activeTab === 'notices'
      ? 'Broadcast Student Notices'
      : 'Admin Subject-Wise Overview';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top Sticky-Friendly Header + 4-Tab Bar + Refresh/Export Actions */}
      <div className="glass-liquid-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Administrator Console</span>
            </span>
            <h2 className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.02em] text-[#161A11]">
              {tabHeading}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab !== 'notices' && (
              <button
                type="button"
                onClick={() => setShowRulesHelp((v) => !v)}
                className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold text-[#2E3B18] cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Firestore Rules</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                fetchAllStudents();
                fetchSubscribers();
              }}
              disabled={loading || !isOnline}
              title={!isOnline ? 'Reconnect to internet to refresh from Firestore' : 'Refresh'}
              className="glass-liquid-pill inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-[#2E3B18] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {activeTab !== 'notices' && (
              <button
                type="button"
                onClick={handleExportActiveView}
                disabled={activeExportStudents.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#3A4620] text-[#FCF9F2] text-xs font-semibold hover:bg-[#2E3B18] disabled:opacity-45 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        {!isOnline && (
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8E5B12]">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline — showing cached records. Reconnect to refresh or publish notices.</span>
          </p>
        )}

        {/* Segmented Liquid Glass 4-Tab Bar */}
        <div className="glass-liquid-inset p-1.5 rounded-2xl flex items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            { id: 'overview', label: 'Overview', icon: LayoutGrid, count: globalMetrics.totalStudents },
            { id: 'vnit', label: 'VNIT Hub', icon: GraduationCap, count: globalMetrics.vnitCount },
            { id: 'other', label: 'Other Colleges', icon: Building2, count: globalMetrics.otherCount },
            { id: 'notices', label: 'Notices', icon: Megaphone, count: notices.length },
            { id: 'packs', label: 'Timetable Packs', icon: Layers, count: null },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#3A4620] text-[#FCF9F2] shadow-sm'
                    : 'text-[#4A5042] hover:text-[#161A11] hover:bg-white/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full ${
                      active ? 'bg-white/20 text-[#FCF9F2]' : 'bg-[#161A11]/8 text-[#4A5042]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#AE422B]/12 border border-[#AE422B]/35 text-xs text-[#872E1B]">
          {error}
        </div>
      )}

      {activeTab !== 'notices' && ((!loading && rows.length <= 1) || showRulesHelp) && (
        <div className="glass-liquid-card rounded-2xl p-4 sm:p-5 space-y-3 border-[#C98A2E]/40 bg-[#F9F2E4]/90">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#8A5A12]">
              <Info className="w-4 h-4 shrink-0" />
              <span>
                Project <code className="font-mono-num">{projectId}</code> · Firestore{' '}
                <code className="font-mono-num">users</code> returned {rows.length} document
                {rows.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSeedDemoStudents}
                disabled={seeding}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] hover:bg-[#3A4620] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{seeding ? 'Working…' : 'Seed 3 Test Students'}</span>
              </button>
              {rows.some((r) => r.isDemoStudent) && (
                <button
                  type="button"
                  onClick={handleClearDemoStudents}
                  disabled={seeding}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#AE422B]/12 border border-[#AE422B]/35 text-[#872E1B] text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Test Students</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyRules}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] hover:border-[#4F5D2F] text-xs font-semibold text-[#3A4620] cursor-pointer"
              >
                {copiedRules ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#4F5D2F]" />
                    <span>Copied Rules</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Firestore Rules</span>
                  </>
                )}
              </button>
            </div>
          </div>
          <pre className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-[11px] font-mono-num text-[#1F2418] overflow-x-auto">
            {rulesSnippet}
          </pre>
        </div>
      )}

      {/* ==================== TAB 1: OVERVIEW ==================== */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 6 Live KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-3.5">
            <div className="glass-liquid-card rounded-2xl p-4 flex items-center justify-between gap-2.5">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
                  Total Students
                </p>
                <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#161A11] mt-1">
                  {globalMetrics.totalStudents}
                </p>
                <p className="text-[11px] text-[#3F4F24] font-medium mt-0.5">
                  {globalMetrics.activeTodayCount} active today
                </p>
              </div>
              <div className="w-9 h-9 rounded-2xl bg-[#3F4F24]/12 text-[#3F4F24] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOverviewRisk((prev) => (prev === 'online' ? 'all' : 'online'))}
              className={`text-left glass-liquid-card rounded-2xl p-4 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                overviewRisk === 'online' ? 'ring-2 ring-emerald-500/55' : ''
              }`}
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span>Online Now</span>
                </p>
                <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                  {globalMetrics.onlineNowCount}
                </p>
                <p className="text-[11px] text-[#5C6152] font-medium mt-0.5">
                  {overviewRisk === 'online' ? 'Showing online' : 'Click to filter'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setOverviewRisk((prev) => (prev === 'push_on' ? 'all' : 'push_on'))}
              className={`text-left glass-liquid-card rounded-2xl p-4 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                overviewRisk === 'push_on' ? 'ring-2 ring-[#3F4F24]/55' : ''
              }`}
            >
              <div>
                <p className="text-[11px] text-[#5C6152] font-medium">
                  Push enabled
                </p>
                <p className="tabular-nums text-2xl sm:text-3xl font-semibold text-[#3F4F24] dark:text-[#9AC062] mt-1">
                  {subscriberError === 'PREVIEW_MODE'
                    ? '—'
                    : subscriberError
                    ? '!'
                    : globalMetrics.pushEnabledCount}
                </p>
                {subscriberError === 'PREVIEW_MODE' ? (
                  <p className="text-[10px] font-medium text-[#5C6152] dark:text-[#A5AE98] mt-0.5 truncate max-w-[140px]">
                    Preview mode · API inactive
                  </p>
                ) : subscriberError ? (
                  <p
                    title={subscriberError}
                    className="text-[10px] font-medium text-[#AE422B] dark:text-[#F0806E] mt-0.5 truncate max-w-[140px]"
                  >
                    {subscriberError}
                  </p>
                ) : (
                  <p className="text-[11px] text-[#5C6152] font-medium mt-0.5">
                    {overviewRisk === 'push_on'
                      ? 'Showing subscribed'
                      : globalMetrics.blockedCount > 0
                      ? `${globalMetrics.blockedCount} blocked`
                      : 'Web Push on'}
                  </p>
                )}
              </div>
              <div className="w-9 h-9 rounded-2xl bg-[#3F4F24]/12 text-[#3F4F24] dark:text-[#9AC062] flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('vnit')}
              className="text-left glass-liquid-card rounded-2xl p-4 flex items-center justify-between gap-2.5 hover:border-[#3F4F24]/50 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
                  VNIT Nagpur
                </p>
                <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#161A11] mt-1">
                  {globalMetrics.vnitCount}
                </p>
                <p className="text-[11px] text-[#3F4F24] font-semibold mt-0.5 inline-flex items-center gap-1">
                  VNIT Hub <ArrowRight className="w-3 h-3" />
                </p>
              </div>
              <div className="w-9 h-9 rounded-2xl bg-[#3F4F24]/12 text-[#3F4F24] flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('other')}
              className="text-left glass-liquid-card rounded-2xl p-4 flex items-center justify-between gap-2.5 hover:border-[#3F4F24]/50 transition-colors cursor-pointer"
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
                  Other Colleges
                </p>
                <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#161A11] mt-1">
                  {globalMetrics.otherCount}
                </p>
                <p className="text-[11px] text-[#5C6152] font-medium mt-0.5 inline-flex items-center gap-1">
                  Directory <ArrowRight className="w-3 h-3" />
                </p>
              </div>
              <div className="w-9 h-9 rounded-2xl bg-[#8E9B6E]/20 text-[#3A4620] flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setOverviewRisk((prev) => (prev === 'danger' ? 'all' : 'danger'))}
              className={`text-left glass-liquid-card rounded-2xl p-4 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                overviewRisk === 'danger' ? 'ring-2 ring-[#AE422B]/55' : ''
              }`}
            >
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
                  Needs Attention
                </p>
                <p className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#AE422B] mt-1">
                  {globalMetrics.needsAttentionCount}
                </p>
                <p className="text-[11px] text-[#872E1B] font-medium mt-0.5">
                  {overviewRisk === 'danger' ? 'Showing <75%' : 'Filter <75%'}
                </p>
              </div>
              <div className="w-9 h-9 rounded-2xl bg-[#AE422B]/12 text-[#AE422B] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
            </button>
          </div>

          {/* Holiday & Semester Silence Control Card */}
          <HolidaySilenceCard user={user} isOnline={isOnline} onShowToast={onShowToast} />

          {/* Admin-only Debug: Login by UID (Custom Token) */}
          <AdminImpersonateCard user={user} isOnline={isOnline} onShowToast={onShowToast} />

          {/* Search, Risk Strip & Sort */}
          <div className="glass-liquid-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5C6152] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by name, email, branch, or college…"
                  value={overviewSearch}
                  onChange={(e) => setOverviewSearch(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl glass-liquid-inset text-sm text-[#161A11] focus:outline-none focus:border-[#3F4F24]"
                />
              </div>

              <select
                value={overviewSort}
                onChange={(e) => setOverviewSort(e.target.value)}
                aria-label="Sort all students"
                className="px-3.5 py-2.5 rounded-xl glass-liquid-inset text-xs font-semibold text-[#2E3B18]"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    Sort: {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {[
                { id: 'all', label: `All (${rows.length})` },
                { id: 'online', label: `Online Now (${globalMetrics.onlineNowCount})` },
                { id: 'push_on', label: `Push On (${globalMetrics.pushEnabledCount})` },
                { id: 'push_blocked', label: `Push Blocked (${globalMetrics.blockedCount})` },
                {
                  id: 'no_push',
                  label: `No Push (${rows.filter((r) => !subscriberMap.get(r.uid)?.enabled).length})`,
                },
                { id: 'danger', label: `At Risk < 75% (${globalMetrics.needsAttentionCount})` },
                {
                  id: 'safe',
                  label: `All Safe (${rows.filter((r) => r.status === 'safe').length})`,
                },
                {
                  id: 'no_logs',
                  label: `No Schedule / Logs (${rows.filter((r) => r.status === 'no_logs').length})`,
                },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setOverviewRisk(pill.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                    overviewRisk === pill.id
                      ? 'glass-jewel-olive'
                      : 'glass-liquid-pill text-[#3A4620] hover:border-[#3F4F24]/55'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <StudentDirectoryList
            students={overviewList}
            loading={loading}
            onSelectStudent={setSelectedStudent}
            showCollegeColumn
            subscriberMap={subscriberMap}
            nowMs={nowMs}
            failedAvatarUrls={failedAvatarUrls}
            onAvatarError={handleAvatarError}
          />
        </div>
      )}

      {/* ==================== TAB 2: VNIT HUB ==================== */}
      {activeTab === 'vnit' && (
        <div className="space-y-5">
          {/* Top Filter & Sort Toolbar */}
          <div className="glass-liquid-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5C6152] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search VNIT student name, email, or batch (e.g. R1, P2, Batch 3)…"
                  value={vnitSearch}
                  onChange={(e) => setVnitSearch(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl glass-liquid-inset text-sm text-[#161A11] focus:outline-none focus:border-[#3F4F24]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={vnitSort}
                  onChange={(e) => setVnitSort(e.target.value)}
                  aria-label="Sort VNIT students"
                  className="px-3.5 py-2.5 rounded-xl glass-liquid-inset text-xs font-semibold text-[#2E3B18]"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      Sort: {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Year Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {YEAR_PILLS.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setVnitYear(yr)}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                      vnitYear === yr
                        ? 'glass-jewel-olive'
                        : 'glass-liquid-pill text-[#3A4620] hover:border-[#3F4F24]/55'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>

              {/* Risk Pills */}
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'all', label: 'All Risk States' },
                  { id: 'danger', label: 'At Risk (< 75%)' },
                  { id: 'safe', label: 'Safe' },
                ].map((rk) => (
                  <button
                    key={rk.id}
                    type="button"
                    onClick={() => setVnitRisk(rk.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                      vnitRisk === rk.id
                        ? 'glass-jewel-olive'
                        : 'glass-liquid-pill text-[#3A4620] hover:border-[#3F4F24]/55'
                    }`}
                  >
                    {rk.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 13-Branch Summary Grid */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#3F4F24]" />
                <h3 className="font-display font-medium text-lg text-[#161A11]">
                  VNIT Branches Overview
                </h3>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#3A4620] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideEmptyBranches}
                  onChange={(e) => setHideEmptyBranches(e.target.checked)}
                  className="rounded border-[#4A5042]"
                />
                <span>Hide empty branches</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
              {/* All VNIT Summary Card */}
              <button
                type="button"
                onClick={() => handleSelectVnitBranchCard('ALL')}
                className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer active:scale-[0.98] flex flex-col justify-between gap-2 ${
                  selectedVnitBranch === 'ALL'
                    ? 'bg-[#3F4F24] text-[#FCF9F2] border-[#2E3B18] shadow-md'
                    : 'glass-liquid-card hover:border-[#3F4F24]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono-num text-xs font-bold">ALL VNIT</span>
                  <span
                    className={`font-mono-num text-xs font-semibold px-2 py-0.5 rounded-full ${
                      selectedVnitBranch === 'ALL'
                        ? 'bg-white/20 text-[#FCF9F2]'
                        : 'bg-[#3F4F24]/12 text-[#2E3B18]'
                    }`}
                  >
                    {vnitToolbarFiltered.length}
                  </span>
                </div>
                <p
                  className={`text-[11px] truncate ${
                    selectedVnitBranch === 'ALL' ? 'text-[#FCF9F2]/85' : 'text-[#5C6152]'
                  }`}
                >
                  All Branches Combined
                </p>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full w-fit ${
                    selectedVnitBranch === 'ALL'
                      ? 'bg-white/18 text-[#FCF9F2]'
                      : vnitToolbarFiltered.some((s) => s.atRiskCount > 0)
                      ? 'bg-[#AE422B]/14 text-[#872E1B]'
                      : 'bg-[#3F4F24]/12 text-[#2E3B18]'
                  }`}
                >
                  {vnitToolbarFiltered.filter((s) => s.atRiskCount > 0).length} at risk
                </span>
              </button>

              {visibleBranchCards.map((b) => {
                const active = selectedVnitBranch === b.branchCode;
                return (
                  <button
                    key={b.branchCode}
                    type="button"
                    onClick={() => handleSelectVnitBranchCard(b.branchCode)}
                    className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer active:scale-[0.98] flex flex-col justify-between gap-2 ${
                      active
                        ? 'bg-[#3F4F24] text-[#FCF9F2] border-[#2E3B18] shadow-md'
                        : 'glass-liquid-card hover:border-[#3F4F24]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono-num text-xs font-bold">{b.branchCode}</span>
                      <span
                        className={`font-mono-num text-xs font-semibold px-2 py-0.5 rounded-full ${
                          active
                            ? 'bg-white/20 text-[#FCF9F2]'
                            : 'bg-[#3F4F24]/12 text-[#2E3B18]'
                        }`}
                      >
                        {b.studentCount}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] truncate ${
                        active ? 'text-[#FCF9F2]/85' : 'text-[#5C6152]'
                      }`}
                    >
                      {b.shortName}
                    </p>
                    <div>
                      {b.studentCount === 0 ? (
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                            active
                              ? 'bg-white/15 text-[#FCF9F2]/80'
                              : 'bg-[#E4DAC7]/55 text-[#5C6152]'
                          }`}
                        >
                          0 students
                        </span>
                      ) : b.atRiskStudentCount > 0 ? (
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            active
                              ? 'bg-[#F8D7CF] text-[#7C2D12]'
                              : 'bg-[#AE422B]/14 text-[#872E1B]'
                          }`}
                        >
                          {b.atRiskStudentCount} at risk
                        </span>
                      ) : (
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            active
                              ? 'bg-white/20 text-[#FCF9F2]'
                              : 'bg-[#3F4F24]/12 text-[#2E3B18]'
                          }`}
                        >
                          All safe
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Branch-Specific Sub-Filters + Active Chips + Directory */}
          <div ref={vnitListRef} className="space-y-3 scroll-mt-20">
            <div className="glass-liquid-card rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-semibold text-[#161A11]">
                    {selectedVnitBranch === 'ALL'
                      ? 'All VNIT Students'
                      : `${selectedVnitBranch} Students`}
                  </span>
                  <span className="font-mono-num text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#3F4F24]/12 text-[#2E3B18]">
                    {vnitList.length} shown
                  </span>
                  {hasActiveVnitFilters && (
                    <button
                      type="button"
                      onClick={handleClearVnitFilters}
                      className="text-xs font-semibold text-[#AE422B] hover:underline cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>

                {selectedVnitBranch !== 'ALL' && (
                  <button
                    type="button"
                    onClick={handleExportActiveView}
                    disabled={vnitList.length === 0}
                    className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#2E3B18] disabled:opacity-45 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export This Branch (CSV)</span>
                  </button>
                )}
              </div>

              {branchSubFilterOptions.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-[#E4DAC7]/75">
                  {branchSubFilterOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVnitSubFilter(opt.id)}
                      className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                        vnitSubFilter === opt.id
                          ? 'glass-jewel-olive'
                          : 'glass-liquid-pill text-[#3A4620] hover:border-[#3F4F24]/55'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <StudentDirectoryList
              students={vnitList}
              loading={loading}
              onSelectStudent={setSelectedStudent}
              showCollegeColumn={false}
              subscriberMap={subscriberMap}
              nowMs={nowMs}
              failedAvatarUrls={failedAvatarUrls}
              onAvatarError={handleAvatarError}
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 3: OTHER COLLEGES ==================== */}
      {activeTab === 'other' && (
        <div className="space-y-5">
          <div className="glass-liquid-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setOtherCollegeFilter('ALL')}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  otherCollegeFilter === 'ALL'
                    ? 'glass-jewel-olive'
                    : 'glass-liquid-pill text-[#3A4620]'
                }`}
              >
                All Colleges ({globalMetrics.otherCount})
              </button>
              {otherCollegeCounts.map(({ college, count }) => (
                <button
                  key={college}
                  type="button"
                  onClick={() => setOtherCollegeFilter(college)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                    otherCollegeFilter === college
                      ? 'glass-jewel-olive'
                      : 'glass-liquid-pill text-[#3A4620]'
                  }`}
                >
                  {college} ({count})
                </button>
              ))}
            </div>

            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5C6152] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search student name, email, or branch…"
                  value={otherSearch}
                  onChange={(e) => setOtherSearch(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl glass-liquid-inset text-sm text-[#161A11] focus:outline-none focus:border-[#3F4F24]"
                />
              </div>

              <select
                value={otherSort}
                onChange={(e) => setOtherSort(e.target.value)}
                aria-label="Sort non-VNIT students"
                className="px-3.5 py-2.5 rounded-xl glass-liquid-inset text-xs font-semibold text-[#2E3B18]"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    Sort: {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {YEAR_PILLS.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setOtherYear(yr)}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                      otherYear === yr
                        ? 'glass-jewel-olive'
                        : 'glass-liquid-pill text-[#3A4620]'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'danger', label: 'At Risk (< 75%)' },
                  { id: 'safe', label: 'Safe' },
                ].map((rk) => (
                  <button
                    key={rk.id}
                    type="button"
                    onClick={() => setOtherRisk(rk.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                      otherRisk === rk.id
                        ? 'glass-jewel-olive'
                        : 'glass-liquid-pill text-[#3A4620]'
                    }`}
                  >
                    {rk.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <StudentDirectoryList
            students={otherList}
            loading={loading}
            onSelectStudent={setSelectedStudent}
            showCollegeColumn
            subscriberMap={subscriberMap}
            nowMs={nowMs}
            failedAvatarUrls={failedAvatarUrls}
            onAvatarError={handleAvatarError}
          />
        </div>
      )}

      {/* ==================== TAB 4: NOTICES ==================== */}
      {activeTab === 'notices' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Broadcast Composer */}
          <form
            onSubmit={handleSubmitNotice}
            className="lg:col-span-7 glass-liquid-card rounded-[22px] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-medium text-lg text-[#161A11]">
                {editingNoticeId ? 'Edit Broadcast Notice' : 'Compose Notice'}
              </h3>
              {editingNoticeId && (
                <button
                  type="button"
                  onClick={resetNoticeForm}
                  className="text-xs font-medium text-[#AE422B] hover:underline cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#2E3B18]">Title *</label>
                <span className="text-[11px] font-mono-num text-[#7A7E6E]">
                  {noticeTitle.length}/120
                </span>
              </div>
              <input
                type="text"
                maxLength={120}
                placeholder="e.g., Mid-Sem Exam Break or Lab Rescheduled"
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                className="glass-liquid-inset w-full px-3.5 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#3F4F24]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#2E3B18] mb-1">Message</label>
              <textarea
                rows={3}
                placeholder="Include details, room changes, or links (auto-linked for students)..."
                value={noticeBody}
                onChange={(e) => setNoticeBody(e.target.value)}
                className="glass-liquid-inset w-full px-3.5 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#3F4F24]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E3B18] mb-1">Priority</label>
                <select
                  value={noticePriority}
                  onChange={(e) => setNoticePriority(e.target.value)}
                  className="glass-liquid-inset w-full px-3 py-2 rounded-xl text-xs font-semibold"
                >
                  {NOTICE_PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E3B18] mb-1">Category</label>
                <select
                  value={noticeCategory}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="glass-liquid-inset w-full px-3 py-2 rounded-xl text-xs font-semibold"
                >
                  {NOTICE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E3B18] mb-1">Audience</label>
                <select
                  value={noticeAudience}
                  onChange={(e) => {
                    const nextAud = e.target.value;
                    setNoticeAudience(nextAud);
                    if (nextAud === 'ALL' || nextAud === 'VNIT') setNoticeTargetBranch('ALL');
                    if (nextAud === 'VNIT_BRANCH' && noticeTargetBranch === 'ALL') {
                      setNoticeTargetBranch('CSE');
                    }
                  }}
                  className="glass-liquid-inset w-full px-3 py-2 rounded-xl text-xs font-semibold"
                >
                  <option value="ALL">All Students</option>
                  <option value="VNIT">VNIT Nagpur Only</option>
                  <option value="VNIT_BRANCH">Specific VNIT Branch</option>
                  <option value="CUSTOM">Custom Branch Filter</option>
                </select>
              </div>
            </div>

            {noticeAudience === 'VNIT_BRANCH' && (
              <div>
                <label className="block text-xs font-semibold text-[#2E3B18] mb-1">
                  Target VNIT Branch
                </label>
                <select
                  value={noticeTargetBranch}
                  onChange={(e) => setNoticeTargetBranch(e.target.value)}
                  className="glass-liquid-inset w-full px-3 py-2 rounded-xl text-xs font-semibold"
                >
                  {VNIT_S2027_BRANCHES.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.code} — {b.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {noticeAudience === 'CUSTOM' && (
              <div>
                <label className="block text-xs font-semibold text-[#2E3B18] mb-1">
                  Custom Branch Filter
                </label>
                <input
                  type="text"
                  placeholder="ALL or branch (e.g. CSE, Mechanical)"
                  value={noticeTargetBranch}
                  onChange={(e) => setNoticeTargetBranch(e.target.value)}
                  className="glass-liquid-inset w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
            )}

            {/* Auto-Expiry Date */}
            <div className="glass-liquid-inset p-3.5 rounded-2xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#2E3B18]">
                  Auto-Expiry Date (optional)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: 'None', val: '' },
                    { label: '+1d', val: addDays(todayIso, 1) },
                    { label: '+3d', val: addDays(todayIso, 3) },
                    { label: '+7d', val: addDays(todayIso, 7) },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setNoticeExpiresOn(chip.val)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                        noticeExpiresOn === chip.val
                          ? 'bg-[#3A4620] text-[#FCF9F2]'
                          : 'glass-liquid-pill text-[#4A5042]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="date"
                value={noticeExpiresOn}
                min={todayIso}
                onChange={(e) => setNoticeExpiresOn(e.target.value)}
                className="glass-liquid-pill px-3 py-1.5 rounded-xl text-xs font-mono-num"
              />
            </div>

            {/* Attach Holiday / Break Sync */}
            <div className="glass-liquid-inset p-3.5 rounded-2xl space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#2E3B18] cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachHoliday}
                  onChange={(e) => setAttachHoliday(e.target.checked)}
                  className="rounded border-[#4A5042]"
                />
                <CalendarPlus className="w-3.5 h-3.5 text-[#3F4F24]" />
                <span>Attach Holiday / Break Sync for Student Calendars</span>
              </label>

              {attachHoliday && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    placeholder="Holiday / Break Label"
                    value={holLabel}
                    onChange={(e) => setHolLabel(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs"
                  />
                  <input
                    type="date"
                    value={holStart}
                    onChange={(e) => {
                      setHolStart(e.target.value);
                      if (!holEnd || holEnd < e.target.value) setHolEnd(e.target.value);
                    }}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs font-mono-num"
                  />
                  <input
                    type="date"
                    value={holEnd}
                    min={holStart}
                    onChange={(e) => setHolEnd(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs font-mono-num"
                  />
                </div>
              )}
            </div>

            {/* Attach Working Saturday / Day-Order Override Sync */}
            <div className="glass-liquid-inset p-3.5 rounded-2xl space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#2E3B18] cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachOverride}
                  onChange={(e) => setAttachOverride(e.target.checked)}
                  className="rounded border-[#4A5042]"
                />
                <CalendarPlus className="w-3.5 h-3.5 text-[#B5741A]" />
                <span>Attach Working Saturday / Day Override Sync</span>
              </label>

              {attachOverride && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="date"
                    value={ovrDate}
                    onChange={(e) => setOvrDate(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs font-mono-num"
                  />
                  <select
                    value={ovrFollowDay}
                    onChange={(e) => setOvrFollowDay(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs font-semibold"
                  >
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((wd) => (
                      <option key={wd} value={wd}>
                        Follow {wd} Timetable
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Label (e.g. Working Saturday)"
                    value={ovrLabel}
                    onChange={(e) => setOvrLabel(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs"
                  />
                </div>
              )}
            </div>

            {/* Pin + Push + Submit */}
            <div className="space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#2E3B18] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendPushAlso}
                  onChange={(e) => setSendPushAlso(e.target.checked)}
                />
                <Megaphone className="w-3.5 h-3.5 text-[#3F4F24]" />
                <span>Also send push notification to subscribed users</span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#2E3B18] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noticePinned}
                    onChange={(e) => setNoticePinned(e.target.checked)}
                  />
                  <Pin className="w-3.5 h-3.5 text-[#B5741A]" />
                  <span>Pin banner to student dashboard</span>
                </label>

                <button
                  type="submit"
                  disabled={savingNotice || !isOnline}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-full bg-[#3A4620] hover:bg-[#2E3B18] text-[#FCF9F2] text-xs font-semibold disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {!isOnline
                      ? 'Offline — Cannot Broadcast'
                      : savingNotice
                      ? 'Publishing…'
                      : editingNoticeId
                      ? 'Update Notice'
                      : 'Send Broadcast'}
                  </span>
                </button>
              </div>
            </div>

            {noticeFormError && (
              <div className="p-3 rounded-xl bg-[#AE422B]/12 border border-[#AE422B]/35 text-xs text-[#872E1B]">
                {noticeFormError}
              </div>
            )}

            {/* Live Student Card Preview */}
            <div className="pt-2 border-t border-white/55 space-y-1.5">
              <p className="text-[11px] uppercase tracking-wider text-[#4A5042] font-semibold">
                Live Student Preview
              </p>
              <div
                style={{ borderLeft: `3px solid ${previewPriorityColor}` }}
                className="glass-liquid-inset rounded-2xl p-3.5 space-y-1.5"
              >
                <div className="flex items-center gap-2 text-[11px] text-[#4A5042]">
                  <span
                    className="font-semibold uppercase tracking-wider"
                    style={{ color: previewPriorityColor }}
                  >
                    {noticeCategory}
                  </span>
                  <span>· Just now</span>
                  {noticeAudience !== 'ALL' && (
                    <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[#3F4F24]/10 text-[#3F4F24]">
                      {noticeAudience === 'VNIT'
                        ? 'VNIT Only'
                        : noticeAudience === 'VNIT_BRANCH'
                        ? `VNIT · ${noticeTargetBranch}`
                        : noticeTargetBranch}
                    </span>
                  )}
                  {noticePinned && <Pin className="w-3 h-3 text-[#B5741A]" />}
                </div>
                <p className="text-sm font-semibold text-[#161A11]">
                  {noticeTitle.trim() || 'Notice title preview'}
                </p>
                {noticeBody.trim() && (
                  <p className="text-xs text-[#4A5042] whitespace-pre-line">{noticeBody}</p>
                )}
              </div>
            </div>
          </form>

          {/* Sent Notices History */}
          <div className="lg:col-span-5 glass-liquid-card rounded-[22px] p-5 sm:p-6 space-y-4 flex flex-col">
            <h3 className="font-display font-medium text-lg text-[#161A11]">
              Sent Notices ({notices.length})
            </h3>

            {notices.length === 0 ? (
              <div className="glass-liquid-inset p-6 rounded-2xl text-center text-xs text-[#4A5042]">
                No broadcast notices sent yet.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
                {notices.map((n) => {
                  const expired = isNoticeExpired(n, todayIso);
                  const col =
                    NOTICE_PRIORITIES.find((p) => p.id === n.priority)?.color || '#3F4F24';
                  const audLabel =
                    n.targetAudience === 'VNIT'
                      ? 'VNIT Only'
                      : n.targetAudience === 'VNIT_BRANCH'
                      ? `VNIT · ${n.targetBranch}`
                      : n.targetBranch;
                  return (
                    <div
                      key={n.id}
                      style={{ borderLeft: `3px solid ${col}` }}
                      className="glass-liquid-inset p-3.5 rounded-2xl space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] text-[#4A5042]">
                            <span className="font-semibold uppercase" style={{ color: col }}>
                              {n.category}
                            </span>{' '}
                            · {formatRelativeTime(n.createdAtMs)} ·{' '}
                            <span className={expired ? 'text-[#AE422B]' : 'text-[#3F4F24]'}>
                              {expired ? 'Expired' : 'Active'}
                            </span>
                          </p>
                          <p className="text-sm font-semibold text-[#161A11] truncate mt-0.5">
                            {n.title}
                          </p>
                        </div>
                        <span className="text-[10px] font-mono-num text-[#7A7E6E] shrink-0">
                          {audLabel}
                        </span>
                      </div>

                      {n.body && <p className="text-xs text-[#4A5042] line-clamp-2">{n.body}</p>}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#161A11]/8">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTogglePin(n)}
                            className={`glass-liquid-pill inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                              n.pinned ? 'text-[#B5741A]' : 'text-[#4A5042]'
                            }`}
                          >
                            <Pin className="w-3 h-3" />
                            <span>{n.pinned ? 'Unpin' : 'Pin'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditNotice(n)}
                            className="glass-liquid-pill inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#2E3B18] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        </div>

                        {confirmDeleteId === n.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteNotice(n.id)}
                              className="px-2.5 py-1 rounded-full bg-[#AE422B] text-[#FCF9F2] text-[11px] font-semibold cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="glass-liquid-pill px-2 py-1 rounded-full text-[11px] text-[#4A5042] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(n.id)}
                            className="glass-liquid-pill inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#AE422B] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: TIMETABLE PACKS ==================== */}
      {activeTab === 'packs' && (
        <TimetablePacksManager
          user={user}
          adminState={adminState}
          isOnline={isOnline}
          onShowToast={onShowToast}
          onPacksChanged={onPacksChanged}
        />
      )}

      {/* Slide-Over Student Detail Inspector */}
      <AnimatePresence>
        {selectedStudent && (
          <StudentDetailDrawer
            student={selectedStudent}
            onClose={() => setSelectedStudent(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
