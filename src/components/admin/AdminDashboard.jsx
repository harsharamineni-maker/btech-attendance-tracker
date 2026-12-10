import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
import { toLocalISO } from '../../utils/dateUtils';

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

export default function AdminDashboard({ adminUid = '' }) {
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
    a.download = `btech-students-eligibility-${toLocalISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4F5D2F]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Administrator Console</span>
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#1F2418]">
            Subject-Wise 75% Eligibility Analytics
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRulesHelp((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] hover:border-[#4F5D2F] text-xs font-semibold text-[#3A4620] cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" />
            <span>Firestore Rules</span>
          </button>
          <button
            type="button"
            onClick={fetchAllStudents}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F0] border border-[#E4DAC7] hover:border-[#4F5D2F] text-xs font-semibold text-[#3A4620] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredAndSorted.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4F5D2F] text-[#FAF7F0] text-xs font-semibold hover:bg-[#3A4620] disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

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

      {/* Slide-over Student Detail Drawer */}
      <AnimatePresence>
        {selectedStudent && (
          <div className="fixed inset-0 z-50 flex justify-end bg-[#1F2418]/40 backdrop-blur-xs">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="w-full max-w-md h-full bg-[#FAF7F0] border-l border-[#E4DAC7] shadow-2xl p-6 overflow-y-auto space-y-5"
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
                  className="p-1.5 rounded-full hover:bg-[#E4DAC7]/50 text-[#5C6152] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-[#F4EFE6] border border-[#E4DAC7] flex items-center justify-between">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-[#5C6152] font-semibold">
                    Subjects ≥ {selectedStudent.targetPct}%
                  </p>
                  <p className="font-mono-num text-2xl font-semibold text-[#1F2418] mt-0.5">
                    {selectedStudent.safeCount} / {selectedStudent.trackedCount}
                  </p>
                </div>
                <div className="text-right font-mono-num text-xs text-[#5C6152]">
                  <p>
                    Lowest:{' '}
                    <strong
                      style={{
                        color:
                          STATUS_COLORS[selectedStudent.lowestStatus]?.hex || '#5C6152',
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
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5C6152]">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>All Subjects ({selectedStudent.subjectList.length})</span>
                </div>

                {selectedStudent.subjectList.length === 0 ? (
                  <p className="text-xs text-[#5C6152] p-4 rounded-xl bg-[#F4EFE6]/70 border border-dashed border-[#E4DAC7]">
                    This student has not added subjects yet.
                  </p>
                ) : (
                  selectedStudent.subjectList.map(({ subject, stats }) => {
                    const meta = STATUS_COLORS[stats?.status || 'unlogged'];
                    return (
                      <div
                        key={subject.id}
                        className="p-3.5 rounded-2xl bg-[#F4EFE6]/75 border border-[#E4DAC7] space-y-2"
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
        )}
      </AnimatePresence>
    </div>
  );
}
