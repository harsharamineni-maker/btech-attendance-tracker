import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ModalPortal from '../ui/ModalPortal';
import {
  Users,
  AlertTriangle,
  CheckCircle2,
  Search,
  Download,
  RefreshCw,
  ArrowUpDown,
  X,
  BookOpen,
  ShieldCheck,
  Copy,
  Check,
  Info,
  Database,
  Trash2,
  Megaphone,
  Pin,
  Pencil,
  Send,
  CalendarPlus,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../../firebase';
import { getSubjectWiseSummary, STATUS_COLORS } from '../../utils/attendanceMath';
import { addDays, formatPrettyDate, getTodayLocal } from '../../utils/dateUtils';
import {
  createNotice,
  deleteNotice,
  formatRelativeTime,
  isNoticeExpired,
  NOTICE_CATEGORIES,
  NOTICE_PRIORITIES,
  updateNotice,
} from '../../utils/noticesService';

function parseLastUpdatedMs(val) {
  if (!val) return 0;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function formatLastUpdated(ms) {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AdminDashboard({
  adminUid = '',
  adminName = 'Administrator',
  notices = [],
  onShowToast = null,
}) {
  const [adminView, setAdminView] = useState('roster'); // 'roster' | 'notices'
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [sortConfig, setSortConfig] = useState({ key: 'lastUpdatedMs', dir: 'desc' });
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showRulesHelp, setShowRulesHelp] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Broadcast Notices composer state
  const todayIso = getTodayLocal();
  const [editingNoticeId, setEditingNoticeId] = useState(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticePriority, setNoticePriority] = useState('info');
  const [noticeCategory, setNoticeCategory] = useState('General');
  const [noticeTargetBranch, setNoticeTargetBranch] = useState('ALL');
  const [noticeExpiresOn, setNoticeExpiresOn] = useState('');
  const [noticePinned, setNoticePinned] = useState(false);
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
      // Every signed-in student can read & write their own document
      allow read, write: if request.auth != null && request.auth.uid == userId;
      // Admin can read all student documents (and manage test records)
      allow read, write: if request.auth != null && request.auth.uid == "${effectiveAdminUid}";
    }
    match /notices/{noticeId} {
      // Any signed-in student can read real-time broadcast notices
      allow read: if request.auth != null;
      // Only the Admin can create, edit, or delete broadcast notices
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
      // Ignore clipboard failure
    }
  };

  const fetchAllStudents = useCallback(async () => {
    if (!db) {
      setError('Cloud Firestore is not initialized.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      let snap;
      try {
        snap = await getDocsFromServer(collection(db, 'users'));
      } catch {
        snap = await getDocs(collection(db, 'users'));
      }
      const computed = snap.docs.map((docSnap) => {
        const data = docSnap.data() || {};
        const profile = data.profile && typeof data.profile === 'object' ? data.profile : {};
        const subjects = Array.isArray(data.subjects) ? data.subjects.filter(Boolean) : [];
        const logs = data.logs && typeof data.logs === 'object' ? data.logs : {};
        const timetable = data.timetable && typeof data.timetable === 'object' ? data.timetable : {};
        const holidays = Array.isArray(data.holidays) ? data.holidays : [];
        const summary = getSubjectWiseSummary(subjects, logs, profile, {}, timetable, holidays);

        const targetPct = Number(profile.targetPercentage) || 75;
        const name =
          data.displayName || profile.studentName || data.email || 'Unnamed Student';
        const rawBranch = typeof profile.branch === 'string' ? profile.branch.trim() : '';
        const branch = rawBranch || 'Unspecified';
        const lastUpdatedMs = parseLastUpdatedMs(data.lastUpdated);
        const lowestPct = summary.lowestSubject?.stats?.percentage ?? null;

        return {
          uid: docSnap.id,
          name,
          email: data.email || '—',
          photoURL: data.photoURL || '',
          branch,
          targetPct,
          summary,
          safeCount: summary.safeCount,
          trackedCount: summary.trackedCount,
          safeRatio:
            summary.trackedCount > 0 ? summary.safeCount / summary.trackedCount : -1,
          lowestPct,
          lowestStatus: summary.lowestSubject?.stats?.status || 'unlogged',
          lowestCode: summary.lowestSubject?.subject?.code || null,
          dangerCount: summary.dangerCount,
          subjectList: summary.subjectEntries,
          lastUpdatedMs,
          isDemoStudent: Boolean(data.isDemoStudent),
        };
      });

      setRows(computed);
    } catch (err) {
      setError(
        err?.message ||
          'Failed to fetch students from Firestore. Verify Firestore read permissions for the admin UID.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSeedDemoStudents = async () => {
    if (!db) return;
    setSeeding(true);
    setError('');
    try {
      const demoStudents = [
        {
          id: 'demo_student_1',
          displayName: 'Ananya Rao',
          email: 'ananya.rao@btech.edu',
          branch: 'B.Tech CSE — Sem 4',
          subjects: [
            { id: 's1', code: 'CS201', name: 'Data Structures', type: 'Lecture', weight: 1, initialAttended: 22, initialTotal: 25 },
            { id: 's2', code: 'CS201L', name: 'DSA Lab', type: 'Lab', weight: 2, initialAttended: 12, initialTotal: 18 },
            { id: 's3', code: 'MA203', name: 'Discrete Math', type: 'Tutorial', weight: 1, initialAttended: 18, initialTotal: 22 },
          ],
        },
        {
          id: 'demo_student_2',
          displayName: 'Rohan Kulkarni',
          email: 'rohan.k@btech.edu',
          branch: 'B.Tech ECE — Sem 4',
          subjects: [
            { id: 's1', code: 'EC201', name: 'Analog Circuits', type: 'Lecture', weight: 1, initialAttended: 20, initialTotal: 22 },
            { id: 's2', code: 'EC204', name: 'Signals & Systems', type: 'Lecture', weight: 1, initialAttended: 19, initialTotal: 23 },
            { id: 's3', code: 'EC204L', name: 'Signals Lab', type: 'Lab', weight: 2, initialAttended: 16, initialTotal: 18 },
          ],
        },
        {
          id: 'demo_student_3',
          displayName: 'Meera Nair',
          email: 'meera.nair@btech.edu',
          branch: 'B.Tech CSE — Sem 4',
          subjects: [
            { id: 's1', code: 'CS201', name: 'Data Structures', type: 'Lecture', weight: 1, initialAttended: 14, initialTotal: 22 },
            { id: 's2', code: 'CS205', name: 'Operating Systems', type: 'Lecture', weight: 1, initialAttended: 16, initialTotal: 23 },
            { id: 's3', code: 'MA203', name: 'Discrete Math', type: 'Tutorial', weight: 1, initialAttended: 18, initialTotal: 22 },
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
        `Could not seed test students (${err?.message || 'permission denied'}). Make sure you published the updated Firestore Rules allowing admin write.`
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

  useEffect(() => {
    fetchAllStudents();
  }, [fetchAllStudents]);

  const branches = useMemo(() => {
    const set = new Set(rows.map((r) => r.branch));
    return ['ALL', ...Array.from(set).sort()];
  }, [rows]);

  const metrics = useMemo(() => {
    const totalStudents = rows.length;
    const studentsWithDanger = rows.filter((r) => r.dangerCount > 0).length;
    const fullyEligibleStudents = rows.filter(
      (r) => r.trackedCount > 0 && r.dangerCount === 0
    ).length;
    return { totalStudents, studentsWithDanger, fullyEligibleStudents };
  }, [rows]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (branchFilter !== 'ALL' && r.branch !== branchFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.branch.toLowerCase().includes(q) ||
        r.uid.toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      const { key, dir } = sortConfig;
      const mult = dir === 'asc' ? 1 : -1;
      if (key === 'lowestPct') {
        const va = a.lowestPct ?? -1;
        const vb = b.lowestPct ?? -1;
        return (va - vb) * mult;
      }
      if (key === 'safeRatio' || key === 'dangerCount' || key === 'lastUpdatedMs') {
        return (a[key] - b[key]) * mult;
      }
      return String(a[key] || '').localeCompare(String(b[key] || '')) * mult;
    });

    return sorted;
  }, [rows, searchQuery, branchFilter, sortConfig]);

  const toggleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'name' || key === 'email' || key === 'branch' ? 'asc' : 'desc' }
    );
  };

  const handleExportCsv = () => {
    const headers = [
      'UID',
      'Name',
      'Email',
      'Branch',
      'Subjects >= 75%',
      'Lowest Subject',
      'Lowest Subject %',
      'Danger Subjects (<75%)',
      'Subject Breakdown',
      'Last Updated',
    ];

    const csvRows = filteredAndSorted.map((r) => {
      const breakdown = r.subjectList
        .map(
          ({ subject, stats }) =>
            `${subject.code}: ${stats?.percentage !== null ? stats.percentage.toFixed(1) + '%' : '—'}`
        )
        .join(' | ');
      return [
        r.uid,
        r.name,
        r.email,
        r.branch,
        `${r.safeCount}/${r.trackedCount}`,
        r.lowestCode || '—',
        r.lowestPct !== null ? r.lowestPct.toFixed(2) : '',
        r.dangerCount,
        breakdown,
        r.lastUpdatedMs ? new Date(r.lastUpdatedMs).toISOString() : '',
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    const csvContent = [headers.map(escapeCsvCell).join(','), ...csvRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `btech-students-eligibility-${getTodayLocal()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetNoticeForm = () => {
    setEditingNoticeId(null);
    setNoticeTitle('');
    setNoticeBody('');
    setNoticePriority('info');
    setNoticeCategory('General');
    setNoticeTargetBranch('ALL');
    setNoticeExpiresOn('');
    setNoticePinned(false);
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
    if (!noticeTitle.trim()) {
      setNoticeFormError('Please enter a notice title.');
      return;
    }
    setNoticeFormError('');
    setSavingNotice(true);

    const payload = {
      title: noticeTitle.trim().slice(0, 120),
      body: noticeBody.trim(),
      priority: noticePriority,
      category: noticeCategory,
      targetBranch: noticeTargetBranch.trim() || 'ALL',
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
              label:
                ovrLabel.trim() || `Instruction Day (${ovrFollowDay} Timetable)`,
            }
          : null,
      authorName: adminName,
    };

    try {
      if (editingNoticeId) {
        await updateNotice(editingNoticeId, payload);
        onShowToast?.('Broadcast notice updated.');
      } else {
        await createNotice(payload);
        onShowToast?.('Notice broadcasted to students.');
      }
      resetNoticeForm();
    } catch (err) {
      setNoticeFormError(err?.message || 'Failed to publish notice. Check Firestore Rules for /notices.');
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
    setNoticeTargetBranch(n.targetBranch || 'ALL');
    setNoticeExpiresOn(n.expiresOn || '');
    setNoticePinned(Boolean(n.pinned));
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

  return (
    <div className="space-y-6">
      {/* Header Bar + Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Administrator Console</span>
          </span>
          <h2 className="font-display font-medium text-2xl sm:text-3xl tracking-[-0.02em] text-[#161A11]">
            {adminView === 'roster'
              ? 'Subject-Wise 75% Eligibility'
              : 'Broadcast Student Notices'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Switcher: Student Roster | Broadcast Notices */}
          <div className="glass-liquid-inset p-1 rounded-full inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setAdminView('roster')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                adminView === 'roster'
                  ? 'bg-[#3A4620] text-[#FCF9F2]'
                  : 'text-[#4A5042] hover:text-[#161A11]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Student Roster</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminView('notices')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                adminView === 'notices'
                  ? 'bg-[#3A4620] text-[#FCF9F2]'
                  : 'text-[#4A5042] hover:text-[#161A11]'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>Broadcast Notices</span>
            </button>
          </div>

          {adminView === 'roster' && (
            <>
              <button
                type="button"
                onClick={() => setShowRulesHelp((v) => !v)}
                className="glass-liquid-pill inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-[#2E3B18] cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" />
                <span>Firestore Rules</span>
              </button>
              <button
                type="button"
                onClick={fetchAllStudents}
                disabled={loading}
                className="glass-liquid-pill inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-[#2E3B18] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredAndSorted.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#3A4620] text-[#FCF9F2] text-xs font-semibold hover:bg-[#2E3B18] disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </>
          )}
        </div>
      </div>

      {adminView === 'notices' ? (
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
              <label className="block text-xs font-semibold text-[#2E3B18] mb-1">
                Message
              </label>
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
                <label className="block text-xs font-semibold text-[#2E3B18] mb-1">
                  Priority
                </label>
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
                <label className="block text-xs font-semibold text-[#2E3B18] mb-1">
                  Category
                </label>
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
                <label className="block text-xs font-semibold text-[#2E3B18] mb-1">
                  Target Audience
                </label>
                <input
                  type="text"
                  placeholder="ALL or branch (e.g. CSE)"
                  value={noticeTargetBranch}
                  onChange={(e) => setNoticeTargetBranch(e.target.value)}
                  className="glass-liquid-inset w-full px-3 py-2 rounded-xl text-xs"
                />
              </div>
            </div>

            {/* Auto-Expiry Date + Quick Chips */}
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
              <div className="flex items-center justify-between gap-2">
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
              </div>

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
                    aria-label="Holiday sync start date"
                  />
                  <input
                    type="date"
                    value={holEnd}
                    min={holStart}
                    onChange={(e) => setHolEnd(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs font-mono-num"
                    aria-label="Holiday sync end date"
                  />
                </div>
              )}
            </div>

            {/* Attach Working Saturday / Day-Order Override Sync */}
            <div className="glass-liquid-inset p-3.5 rounded-2xl space-y-3">
              <div className="flex items-center justify-between gap-2">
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
              </div>

              {attachOverride && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="date"
                    value={ovrDate}
                    onChange={(e) => setOvrDate(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs font-mono-num"
                    aria-label="Working Saturday date"
                  />
                  <select
                    value={ovrFollowDay}
                    onChange={(e) => setOvrFollowDay(e.target.value)}
                    className="glass-liquid-pill px-3 py-2 rounded-xl text-xs font-semibold"
                    aria-label="Follow weekday timetable"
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

            {/* Pin + Live Preview */}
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
                disabled={savingNotice}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-full bg-[#3A4620] hover:bg-[#2E3B18] text-[#FCF9F2] text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {savingNotice
                    ? 'Publishing…'
                    : editingNoticeId
                    ? 'Update Notice'
                    : 'Send Broadcast'}
                </span>
              </button>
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
                  {noticePinned && <Pin className="w-3 h-3 text-[#B5741A]" />}
                </div>
                <p className="text-sm font-semibold text-[#161A11]">
                  {noticeTitle.trim() || 'Notice title preview'}
                </p>
                {noticeBody.trim() && (
                  <p className="text-xs text-[#4A5042] whitespace-pre-line">{noticeBody}</p>
                )}
                {attachHoliday && holStart && (
                  <p className="text-[11px] font-medium text-[#3F4F24]">
                    Calendar sync: {holLabel.trim() || noticeTitle.trim() || 'Holiday'} (
                    {holStart === holEnd ? holStart : `${holStart} – ${holEnd}`})
                  </p>
                )}
              </div>
            </div>
          </form>

          {/* Sent Notices History */}
          <div className="lg:col-span-5 glass-liquid-card rounded-[22px] p-5 sm:p-6 space-y-4 flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-medium text-lg text-[#161A11]">
                Sent Notices ({notices.length})
              </h3>
            </div>

            {notices.length === 0 ? (
              <div className="glass-liquid-inset p-6 rounded-2xl text-center text-xs text-[#4A5042]">
                No broadcast notices sent yet.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
                {notices.map((n) => {
                  const expired = isNoticeExpired(n, todayIso);
                  const col =
                    NOTICE_PRIORITIES.find((p) => p.id === n.priority)?.color || '#3F4F24';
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
                          {n.targetBranch}
                        </span>
                      </div>

                      {n.body && (
                        <p className="text-xs text-[#4A5042] line-clamp-2">{n.body}</p>
                      )}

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
      ) : (
        <>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="editorial-card rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
              Total Students
            </p>
            <p className="font-mono-num text-3xl font-semibold text-[#1F2418] mt-1">
              {metrics.totalStudents}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#4F5D2F]/12 text-[#4F5D2F] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="editorial-card rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
              Any Subject &lt; 75%
            </p>
            <p className="font-mono-num text-3xl font-semibold text-[#B8543B] mt-1">
              {metrics.studentsWithDanger}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#B8543B]/12 text-[#B8543B] flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="editorial-card rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
              100% Eligible Students
            </p>
            <p className="font-mono-num text-3xl font-semibold text-[#3A4620] mt-1">
              {metrics.fullyEligibleStudents}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#8E9B6E]/20 text-[#4F5D2F] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search & Branch Filter */}
      <div className="editorial-card rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#5C6152] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by student name, email, or branch…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] focus:outline-none focus:border-[#4F5D2F] text-sm"
          />
        </div>

        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-[#F4EFE6]/80 border border-[#E4DAC7] focus:outline-none focus:border-[#4F5D2F] text-xs font-semibold text-[#3A4620]"
        >
          {branches.map((b) => (
            <option key={b} value={b}>
              {b === 'ALL' ? 'All Branches' : b}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#B8543B]/10 border border-[#B8543B]/35 text-xs text-[#8E3B27]">
          {error}
        </div>
      )}

      {(!loading && rows.length <= 1) || showRulesHelp ? (
        <div className="editorial-card rounded-2xl p-4 sm:p-5 space-y-3 border-[#C98A2E]/40 bg-[#F9F2E4]/90">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#B8543B]/12 border border-[#B8543B]/35 text-[#8E3B27] hover:bg-[#B8543B]/20 text-xs font-semibold cursor-pointer"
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
          <p className="text-xs text-[#5C6152] leading-relaxed">
            Note: Firebase Auth users only appear here after they sign into this app with Firestore enabled so their{' '}
            <code className="font-mono-num">users/{'{uid}'}</code> document is created. Verify your{' '}
            <strong>Firebase Console → Firestore Database → Rules</strong> match below (or click <strong>Seed 3 Test Students</strong> to verify multi-student querying right away):
          </p>
          <pre className="p-3 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] text-[11px] font-mono-num text-[#1F2418] overflow-x-auto">
            {rulesSnippet}
          </pre>
        </div>
      ) : null}

      {/* Mobile Stacked Student Cards (< md) */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="editorial-card rounded-2xl p-6 text-center text-xs text-[#5C6152]">
            Loading student records from Cloud Firestore…
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="editorial-card rounded-2xl p-6 text-center text-xs text-[#5C6152]">
            No matching student records found.
          </div>
        ) : (
          filteredAndSorted.map((row) => {
            const lowestMeta =
              STATUS_COLORS[row.lowestStatus] || STATUS_COLORS.unlogged;
            return (
              <button
                key={row.uid}
                type="button"
                onClick={() => setSelectedStudent(row)}
                className="w-full text-left editorial-card rounded-2xl p-4 space-y-2.5 active:scale-[0.99] transition-transform cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {row.photoURL ? (
                      <img
                        src={row.photoURL}
                        alt=""
                        className="w-9 h-9 rounded-full object-cover border border-[#E4DAC7] shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-[#4F5D2F]/15 text-[#3A4620] text-xs font-semibold flex items-center justify-center shrink-0">
                        {row.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1F2418] truncate">
                        {row.name}
                      </p>
                      <p className="text-[11px] text-[#5C6152] truncate">{row.branch}</p>
                    </div>
                  </div>
                  {row.dangerCount > 0 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono-num font-semibold bg-[#B8543B]/14 text-[#8E3B27] border border-[#B8543B]/25 shrink-0">
                      {row.dangerCount} &lt;75%
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E4DAC7]/70 text-xs">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F4EFE6] border border-[#E4DAC7] font-mono-num font-semibold text-[#3A4620]">
                    Subjects ≥75%: {row.safeCount}/{row.trackedCount}
                  </span>
                  <span className="font-mono-num font-semibold" style={{ color: lowestMeta.hex }}>
                    {row.lowestPct !== null
                      ? `Lowest: ${row.lowestCode ? `${row.lowestCode} · ` : ''}${row.lowestPct.toFixed(1)}%`
                      : 'No logs yet'}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Desktop Sortable Student Table (md+) */}
      <div className="hidden md:block editorial-card rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#E4DAC7] bg-[#F4EFE6]/85 text-[11px] uppercase tracking-wider text-[#5C6152]">
                {[
                  { key: 'name', label: 'Student' },
                  { key: 'email', label: 'Email' },
                  { key: 'branch', label: 'Branch' },
                  { key: 'safeRatio', label: 'Subjects ≥ 75%' },
                  { key: 'lowestPct', label: 'Lowest Subject %' },
                  { key: 'dangerCount', label: 'Danger Count' },
                  { key: 'lastUpdatedMs', label: 'Last Updated' },
                ].map((col) => (
                  <th key={col.key} className="px-4 py-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-[#1F2418] cursor-pointer"
                    >
                      <span>{col.label}</span>
                      <ArrowUpDown className="w-3 h-3 opacity-65" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DAC7]/75 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#5C6152]">
                    Loading student records from Cloud Firestore…
                  </td>
                </tr>
              ) : filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#5C6152]">
                    No matching student records found.
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((row) => {
                  const lowestMeta =
                    STATUS_COLORS[row.lowestStatus] || STATUS_COLORS.unlogged;
                  return (
                    <tr
                      key={row.uid}
                      onClick={() => setSelectedStudent(row)}
                      className="hover:bg-[#F4EFE6]/70 transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {row.photoURL ? (
                            <img
                              src={row.photoURL}
                              alt=""
                              className="w-8 h-8 rounded-full object-cover border border-[#E4DAC7]"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#4F5D2F]/15 text-[#3A4620] text-xs font-semibold flex items-center justify-center">
                              {row.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <span className="font-semibold text-[#1F2418]">{row.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#5C6152]">{row.email}</td>
                      <td className="px-4 py-3 text-xs text-[#3A4620]">{row.branch}</td>
                      <td className="px-4 py-3 font-mono-num text-xs font-semibold text-[#3A4620]">
                        {row.safeCount} / {row.trackedCount}
                      </td>
                      <td className="px-4 py-3 font-mono-num font-semibold text-xs">
                        <span style={{ color: lowestMeta.hex }}>
                          {row.lowestPct !== null
                            ? `${row.lowestCode ? row.lowestCode + ' · ' : ''}${row.lowestPct.toFixed(1)}%`
                            : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {row.dangerCount > 0 ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-mono-num font-semibold bg-[#B8543B]/14 text-[#8E3B27] border border-[#B8543B]/25">
                            {row.dangerCount}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-mono-num font-semibold bg-[#4F5D2F]/12 text-[#3A4620]">
                            0
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs text-[#5C6152]">
                        {formatLastUpdated(row.lastUpdatedMs)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Close Student Roster wrapper + Slide-over Student Detail Drawer */}
        </>
      )}

      <AnimatePresence>
        {selectedStudent && (
          <ModalPortal>
            <div className="fixed inset-0 z-[100] flex justify-end glass-modal-scrim">
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 28, stiffness: 280 }}
                className="w-full max-w-md h-full glass-liquid-modal border-l border-white/70 p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] overflow-y-auto space-y-5 overscroll-contain"
              >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {selectedStudent.photoURL ? (
                    <img
                      src={selectedStudent.photoURL}
                      alt=""
                      className="w-11 h-11 rounded-full object-cover border border-[#E4DAC7]"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-[#4F5D2F] text-[#FAF7F0] font-semibold flex items-center justify-center">
                      {selectedStudent.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h3 className="font-display text-xl font-semibold text-[#1F2418]">
                      {selectedStudent.name}
                    </h3>
                    <p className="text-xs text-[#5C6152]">{selectedStudent.email}</p>
                    <p className="text-xs text-[#4F5D2F] font-medium mt-0.5">
                      {selectedStudent.branch}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-[#E4DAC7]/50 text-[#5C6152] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="glass-liquid-inset p-4 rounded-2xl flex items-center justify-between">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-[#4A5042] font-semibold">
                    Subjects ≥ {selectedStudent.targetPct}%
                  </p>
                  <p className="font-mono-num text-2xl font-semibold text-[#161A11] mt-0.5">
                    {selectedStudent.safeCount} / {selectedStudent.trackedCount}
                  </p>
                </div>
                <div className="text-right font-mono-num text-xs text-[#4A5042]">
                  <p>
                    Lowest:{' '}
                    <strong
                      style={{
                        color:
                          STATUS_COLORS[selectedStudent.lowestStatus]?.hex || '#4A5042',
                      }}
                    >
                      {selectedStudent.lowestPct !== null
                        ? `${selectedStudent.lowestPct.toFixed(1)}%`
                        : '—'}
                    </strong>
                  </p>
                  <p>Danger: {selectedStudent.dangerCount}</p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#4A5042]">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>All Subjects ({selectedStudent.subjectList.length})</span>
                </div>

                {selectedStudent.subjectList.length === 0 ? (
                  <p className="glass-liquid-inset text-xs text-[#4A5042] p-4 rounded-xl">
                    This student has not added subjects yet.
                  </p>
                ) : (
                  selectedStudent.subjectList.map(({ subject, stats }) => {
                    const meta = STATUS_COLORS[stats?.status || 'unlogged'];
                    return (
                      <div
                        key={subject.id}
                        className="glass-liquid-inset p-3.5 rounded-2xl space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono-num text-[10px] font-semibold text-[#4F5D2F]">
                              {subject.code} · {subject.type} ({subject.weight}h)
                            </span>
                            <p className="text-sm font-semibold text-[#1F2418]">
                              {subject.name}
                            </p>
                          </div>
                          <div className="text-right font-mono-num shrink-0">
                            <p className="text-base font-semibold" style={{ color: meta.hex }}>
                              {stats?.percentage !== null
                                ? `${stats.percentage.toFixed(1)}%`
                                : '—'}
                            </p>
                            <p className="text-[11px] text-[#5C6152]">
                              {stats.attended}/{stats.total}h
                            </p>
                          </div>
                        </div>

                        <div className="relative h-2 w-full rounded-full bg-[#E4DAC7]/70 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${
                                stats?.percentage !== null
                                  ? Math.min(100, Math.max(0, stats.percentage))
                                  : 0
                              }%`,
                              backgroundColor: meta.barColor,
                            }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-[#1F2418]/50"
                            style={{ left: `${selectedStudent.targetPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
          </ModalPortal>
        )}
      </AnimatePresence>
    </div>
  );
}
