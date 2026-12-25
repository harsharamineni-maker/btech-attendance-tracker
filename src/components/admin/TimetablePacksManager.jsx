import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Copy,
  Database,
  DownloadCloud,
  FileJson,
  Inbox,
  Layers,
  Pencil,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../firebase';
import {
  fetchActiveTimetablePacks,
  fetchPendingTimetableSubmissions,
  publishTimetablePack,
  resolveTimetableSubmission,
} from '../../utils/firestoreSync';
import {
  buildDefaultVnitSeedPack,
  slugifyPackId,
  VNIT_DEFAULT_CSE_PACK_ID,
} from '../../utils/timetablePacks';
import { formatPrettyDate } from '../../utils/dateUtils';

const ImportJsonPacksModal = lazy(() => import('./ImportJsonPacksModal'));
const EditLivePackModal = lazy(() => import('./EditLivePackModal'));

function countWeeklySlots(timetable) {
  return Object.values(timetable || {}).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0
  );
}

export default function TimetablePacksManager({
  user = null,
  adminState = null,
  isOnline = true,
  onShowToast,
  onPacksChanged = null,
}) {
  const [packs, setPacks] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [permissionNotice, setPermissionNotice] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [resolvingId, setResolvingId] = useState(null);
  const [syncingPackId, setSyncingPackId] = useState(null);
  const [syncResultByPack, setSyncResultByPack] = useState({});
  const [showJsonImporter, setShowJsonImporter] = useState(false);
  const [editingLivePack, setEditingLivePack] = useState(null);

  // Quick Publish form state
  const [packId, setPackId] = useState(VNIT_DEFAULT_CSE_PACK_ID);
  const [branch, setBranch] = useState('CSE');
  const [sectionOrBatch, setSectionOrBatch] = useState('');
  const [yearLabel, setYearLabel] = useState('1st Year');
  const [semesterLabel, setSemesterLabel] = useState('Summer 2027 (Sem 2)');
  const [semesterStart, setSemesterStart] = useState('2027-01-04');
  const [semesterEnd, setSemesterEnd] = useState('2027-04-21');
  const [changelog, setChangelog] = useState('');
  const [draftPayload, setDraftPayload] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [packsRes, subsRes] = await Promise.all([
      fetchActiveTimetablePacks(db),
      fetchPendingTimetableSubmissions(db),
    ]);
    setPacks(packsRes.packs || []);
    setSubmissions(subsRes.submissions || []);
    setPermissionNotice(Boolean(packsRes.permissionDenied || subsRes.permissionDenied));
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const existingPackMatch = packs.find((p) => p.packId === packId.trim());
  const nextVersionPreview = (Number(existingPackMatch?.version) || 0) + 1;

  const handleSeedDefault = async () => {
    if (!isOnline || seeding) return;
    setSeeding(true);
    try {
      const seed = buildDefaultVnitSeedPack({ updatedBy: user?.uid || 'admin' });
      const saved = await publishTimetablePack(db, seed, user, { forceInitialVersion: true });
      setPacks((prev) => [saved, ...prev.filter((p) => p.packId !== saved.packId)]);
      onPacksChanged?.();
      onShowToast?.(`Seeded ${saved.packId} (v${saved.version})!`);
      setPermissionNotice(false);
    } catch (err) {
      if (String(err?.code || '').toLowerCase() === 'permission-denied') {
        setPermissionNotice(true);
        onShowToast?.('Update Firestore rules to enable timetable pack publishing.', 'error');
      } else {
        onShowToast?.(err?.message || 'Failed to seed default pack.', 'error');
      }
    } finally {
      setSeeding(false);
    }
  };

  const handleLoadFromCurrentSetup = () => {
    if (!adminState) {
      onShowToast?.('Current admin schedule not available.', 'error');
      return;
    }
    const cleanBranch = String(
      adminState.studentProfile?.branch || adminState.profile?.branch || 'CSE'
    )
      .split('(')[0]
      .trim()
      .toUpperCase();
    const semStart = adminState.profile?.semesterStart || '2027-01-04';
    const semEnd = adminState.profile?.semesterEnd || '2027-04-21';
    setBranch(cleanBranch || 'CSE');
    setYearLabel(adminState.studentProfile?.year || '1st Year');
    setSemesterStart(semStart);
    setSemesterEnd(semEnd);
    setPackId(
      cleanBranch === 'CSE' && semStart === '2027-01-04'
        ? VNIT_DEFAULT_CSE_PACK_ID
        : slugifyPackId({ college: 'vnit', branch: cleanBranch, semesterLabel })
    );
    setDraftPayload({
      subjects: adminState.subjects || [],
      timeSlots: adminState.timeSlots || [],
      timetable: adminState.timetable || {},
      holidays: adminState.holidays || [],
      holidayRanges: adminState.holidayRanges || adminState.holidays || [],
      dayOverrides: adminState.dayOverrides || {},
      calendarEvents: adminState.calendarEvents || [],
      section: adminState.studentProfile?.section || '',
      batchNumber: Number(adminState.studentProfile?.batch) || 1,
    });
    onShowToast?.(
      `Loaded ${adminState.subjects?.length || 0} subjects & ${countWeeklySlots(
        adminState.timetable
      )} weekly slots.`
    );
  };

  const handleClonePackToForm = (sourcePack) => {
    const suggestedBatch = sourcePack.sectionOrBatch
      ? `${sourcePack.sectionOrBatch} Copy`
      : 'Batch 2';
    setBranch(sourcePack.branch || 'CSE');
    setSectionOrBatch(suggestedBatch);
    setYearLabel(sourcePack.yearLabel || '1st Year');
    setSemesterLabel(sourcePack.semesterLabel || 'Summer 2027 (Sem 2)');
    setSemesterStart(sourcePack.semesterStart || '2027-01-04');
    setSemesterEnd(sourcePack.semesterEnd || '2027-04-21');
    setPackId(
      slugifyPackId({
        college: sourcePack.college || 'vnit',
        branch: sourcePack.branch || 'CSE',
        sectionOrBatch: suggestedBatch,
        semesterLabel: sourcePack.semesterLabel || 'sem2-2027',
      })
    );
    setChangelog(`Cloned from ${sourcePack.packId} (${suggestedBatch}).`);
    setDraftPayload({
      subjects: (sourcePack.subjects || []).map((s) => ({ ...s })),
      timeSlots: (sourcePack.timeSlots || []).map((s) => ({ ...s })),
      timetable: JSON.parse(JSON.stringify(sourcePack.timetable || {})),
      holidays: (sourcePack.holidays || []).map((h) => ({ ...h })),
      holidayRanges: (sourcePack.holidayRanges || sourcePack.holidays || []).map((h) => ({ ...h })),
      dayOverrides: JSON.parse(JSON.stringify(sourcePack.dayOverrides || {})),
      calendarEvents: (sourcePack.calendarEvents || []).map((e) => ({ ...e })),
      section: sourcePack.section || '',
      batchNumber: sourcePack.batchNumber || 1,
    });
    onShowToast?.(`Cloned ${sourcePack.packId} into Quick Publish form — edit batch/ID & publish.`);
  };

  const handleCopyPackJson = async (pack) => {
    const clean = {
      packId: pack.packId,
      college: pack.college || 'VNIT Nagpur',
      branch: pack.branch || '',
      section: pack.section || '',
      batchNumber: pack.batchNumber || 1,
      sectionOrBatch: pack.sectionOrBatch || '',
      yearLabel: pack.yearLabel || '1st Year',
      semesterLabel: pack.semesterLabel || '',
      semesterStart: pack.semesterStart || '',
      semesterEnd: pack.semesterEnd || '',
      changelog: pack.changelog || '',
      subjects: pack.subjects || [],
      timeSlots: pack.timeSlots || [],
      timetable: pack.timetable || {},
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(clean, null, 2));
      onShowToast?.(`Copied JSON for ${pack.packId}!`);
    } catch {
      onShowToast?.('Clipboard unavailable in this browser.', 'error');
    }
  };

  const handleSyncPackStudents = async (pack) => {
    if (!isOnline || syncingPackId || !pack?.packId) return;
    setSyncingPackId(pack.packId);
    try {
      const idToken = user?.getIdToken ? await user.getIdToken() : '';
      if (!idToken) {
        onShowToast?.('Sign in again to sync students.', 'error');
        return;
      }
      const resp = await fetch('/api/admin-sync-pack', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ packId: pack.packId }),
      });
      const contentType = String(resp.headers.get('content-type') || '');
      if (!contentType.includes('application/json')) {
        onShowToast?.('Sync endpoint inactive in static preview — run on Vercel or dev server.', 'error');
        return;
      }
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        onShowToast?.(
          data?.reason === 'missing_service_account'
            ? 'Configure FIREBASE_SERVICE_ACCOUNT_JSON on server to push pack updates.'
            : data?.error || 'Could not sync matching students.',
          'error'
        );
        return;
      }
      const summaryMsg =
        data.message ||
        `Synced ${data.synced ?? 0} students · Skipped ${data.skippedCustomEdited ?? 0} custom-edited`;
      setSyncResultByPack((prev) => ({ ...prev, [pack.packId]: summaryMsg }));
      onShowToast?.(summaryMsg);
    } catch (err) {
      onShowToast?.(err?.message || 'Failed to sync matching students.', 'error');
    } finally {
      setSyncingPackId(null);
    }
  };

  const handlePublishUpdate = async (e) => {
    e.preventDefault();
    if (!isOnline || publishing) return;
    const cleanId = packId.trim();
    if (!cleanId) {
      onShowToast?.('Enter a valid pack ID.', 'error');
      return;
    }
    const sourcePayload = draftPayload || existingPackMatch;
    if (!sourcePayload || !Array.isArray(sourcePayload.subjects) || sourcePayload.subjects.length === 0) {
      onShowToast?.('Click "Load From My Current Setup" or select an existing pack first.', 'error');
      return;
    }

    setPublishing(true);
    try {
      const saved = await publishTimetablePack(
        db,
        {
          packId: cleanId,
          college: 'VNIT Nagpur',
          branch: branch.trim().toUpperCase() || 'CSE',
          sectionOrBatch: sectionOrBatch.trim(),
          yearLabel: yearLabel.trim() || '1st Year',
          semesterLabel: semesterLabel.trim() || 'Official Semester',
          semesterStart: semesterStart.trim(),
          semesterEnd: semesterEnd.trim(),
          section: sourcePayload.section || '',
          batchNumber: sourcePayload.batchNumber || 1,
          changelog: changelog.trim() || `Updated timetable to v${nextVersionPreview}.`,
          subjects: sourcePayload.subjects || [],
          timeSlots: sourcePayload.timeSlots || [],
          timetable: sourcePayload.timetable || {},
          holidays: sourcePayload.holidays || [],
          holidayRanges: sourcePayload.holidayRanges || sourcePayload.holidays || [],
          dayOverrides: sourcePayload.dayOverrides || {},
          calendarEvents: sourcePayload.calendarEvents || [],
          active: true,
        },
        user
      );
      setPacks((prev) => [saved, ...prev.filter((p) => p.packId !== saved.packId)]);
      setChangelog('');
      setDraftPayload(null);
      onPacksChanged?.();
      onShowToast?.(`Published ${saved.packId} v${saved.version}!`);
      setPermissionNotice(false);
    } catch (err) {
      if (String(err?.code || '').toLowerCase() === 'permission-denied') {
        setPermissionNotice(true);
        onShowToast?.('Firestore rules must allow admin writes to timetablePacks.', 'error');
      } else {
        onShowToast?.(err?.message || 'Could not publish pack.', 'error');
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleApproveSubmission = async (sub) => {
    if (!isOnline || resolvingId) return;
    setResolvingId(sub.id);
    try {
      const slug = slugifyPackId({
        college: sub.college || 'vnit',
        branch: sub.branch || 'branch',
        semesterLabel: sub.semesterLabel || 'sem',
      });
      const published = await publishTimetablePack(
        db,
        {
          packId: slug,
          college: sub.college || 'VNIT Nagpur',
          branch: sub.branch || 'OTHER',
          yearLabel: sub.yearLabel || '1st Year',
          semesterLabel: sub.semesterLabel || 'Official Pack',
          semesterStart: sub.semesterStart || '',
          semesterEnd: sub.semesterEnd || '',
          section: sub.section || '',
          version: 1,
          changelog: sub.note || `Approved submission from ${sub.submittedByName || 'student'}.`,
          subjects: sub.subjects || [],
          timeSlots: sub.timeSlots || [],
          timetable: sub.timetable || {},
          holidays: sub.holidays || [],
          holidayRanges: sub.holidays || [],
          dayOverrides: sub.dayOverrides || {},
          calendarEvents: [],
          active: true,
        },
        user,
        { forceInitialVersion: true }
      );
      await resolveTimetableSubmission(db, sub.id, 'approved', user?.uid || 'admin');
      setPacks((prev) => [published, ...prev.filter((p) => p.packId !== published.packId)]);
      setSubmissions((prev) => prev.filter((item) => item.id !== sub.id));
      onPacksChanged?.();
      onShowToast?.(`Approved & published ${published.packId} (v${published.version})!`);
    } catch (err) {
      if (String(err?.code || '').toLowerCase() === 'permission-denied') {
        setPermissionNotice(true);
      }
      onShowToast?.(err?.message || 'Could not approve submission.', 'error');
    } finally {
      setResolvingId(null);
    }
  };

  const handleDismissSubmission = async (sub) => {
    if (!isOnline || resolvingId) return;
    setResolvingId(sub.id);
    try {
      await resolveTimetableSubmission(db, sub.id, 'dismissed', user?.uid || 'admin');
      setSubmissions((prev) => prev.filter((item) => item.id !== sub.id));
      onShowToast?.('Submission dismissed.');
    } catch (err) {
      if (String(err?.code || '').toLowerCase() === 'permission-denied') {
        setPermissionNotice(true);
      }
      onShowToast?.(err?.message || 'Could not dismiss submission.', 'error');
    } finally {
      setResolvingId(null);
    }
  };

  const previewSource = draftPayload || existingPackMatch;

  return (
    <div className="space-y-5" data-testid="admin-timetable-packs-panel">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-medium text-[#161A11] dark:text-[#F2ECE0]">
            Official Timetable Packs
          </h3>
          <p className="text-xs text-[#4A5042] dark:text-[#A5AE98]">
            Push versioned schedule fixes silently before classes begin, or prompt students mid-semester without losing logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="open-json-importer-btn"
            onClick={() => setShowJsonImporter(true)}
            className="glass-jewel-olive inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Import JSON Pack(s)</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="glass-liquid-pill inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Graceful Permission Notice when firestore.rules haven't been deployed */}
      {permissionNotice && (
        <div
          role="status"
          aria-live="polite"
          data-testid="packs-permission-notice"
          className="glass-liquid-card rounded-2xl p-4 border-[#B5741A]/35 flex items-start gap-3"
        >
          <ShieldAlert className="w-4 h-4 text-[#B5741A] dark:text-[#E2A84B] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs space-y-1">
            <p className="font-semibold text-[#161A11] dark:text-[#F2ECE0]">
              Firestore rules update needed for Timetable Packs
            </p>
            <p className="text-[#4A5042] dark:text-[#A5AE98] leading-relaxed">
              Deploy the updated <code className="font-mono-num">firestore.rules</code> allowing reads/admin writes on{' '}
              <code className="font-mono-num">timetablePacks</code> and student creates/admin reads on{' '}
              <code className="font-mono-num">timetableSubmissions</code>. Built-in local VNIT presets remain active offline.
            </p>
          </div>
        </div>
      )}

      {/* 1. Published Packs List */}
      <div className="glass-liquid-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062]" />
            <h4 className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0]">
              Published Packs ({packs.length})
            </h4>
          </div>
          {packs.length === 0 && (
            <button
              type="button"
              data-testid="seed-vnit-pack-btn"
              disabled={!isOnline || seeding}
              onClick={handleSeedDefault}
              className="glass-jewel-olive inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{seeding ? 'Seeding…' : 'Seed VNIT CSE Sem 2 (v1)'}</span>
            </button>
          )}
        </div>

        {loading ? (
          <p className="text-xs text-[#5C6152] dark:text-[#A5AE98] py-4 text-center">
            Loading published timetable packs…
          </p>
        ) : packs.length === 0 ? (
          <div className="glass-liquid-inset rounded-2xl p-5 text-center space-y-2">
            <p className="text-xs font-medium text-[#161A11] dark:text-[#F2ECE0]">
              No packs published in Firestore yet.
            </p>
            <p className="text-[11px] text-[#5C6152] dark:text-[#A5AE98]">
              Use <strong>Seed VNIT CSE Sem 2 (v1)</strong> above to initialize from the built-in verified preset in 1 click.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {packs.map((pack) => (
              <div
                key={pack.packId}
                className="glass-liquid-inset rounded-2xl p-3.5 space-y-1.5 flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono-num text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0] truncate">
                      {pack.packId}
                    </p>
                    <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98]">
                      {pack.branch} · {pack.semesterLabel}
                    </p>
                  </div>
                  <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#3F4F24]/14 dark:bg-[#8FB359]/20 text-[#2E3B18] dark:text-[#C5E395] shrink-0">
                    v{pack.version || 1}
                  </span>
                </div>
                <p className="text-[11px] text-[#5C6152] dark:text-[#A5AE98] line-clamp-2">
                  {pack.changelog || 'No changelog'}
                </p>
                {syncResultByPack[pack.packId] && (
                  <p className="text-[10.5px] font-medium text-[#3F5E24] dark:text-[#A8D16D] tabular-nums">
                    {syncResultByPack[pack.packId]}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.08] text-[10px] font-mono-num text-[#5C6152] dark:text-[#A5AE98]">
                  <span>
                    {pack.subjects?.length || 0} subjects · {countWeeklySlots(pack.timetable)} slots
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {pack.active !== false && (
                      <button
                        type="button"
                        data-testid="sync-pack-students-btn"
                        disabled={!isOnline || Boolean(syncingPackId)}
                        onClick={() => handleSyncPackStudents(pack)}
                        className="inline-flex items-center gap-1 text-[#7D5E26] dark:text-[#E3C896] font-semibold hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        <Users className={`w-3 h-3 ${syncingPackId === pack.packId ? 'animate-pulse' : ''}`} />
                        <span>{syncingPackId === pack.packId ? 'Syncing…' : 'Sync Students'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="edit-live-pack-btn"
                      onClick={() => setEditingLivePack(pack)}
                      className="inline-flex items-center gap-1 text-[#3F4F24] dark:text-[#9AC062] font-semibold hover:underline cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      data-testid="clone-pack-btn"
                      onClick={() => handleClonePackToForm(pack)}
                      className="inline-flex items-center gap-1 text-[#3F4F24] dark:text-[#9AC062] font-semibold hover:underline cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Clone</span>
                    </button>
                    <button
                      type="button"
                      data-testid="copy-pack-json-btn"
                      onClick={() => handleCopyPackJson(pack)}
                      className="inline-flex items-center gap-1 text-[#4A5042] dark:text-[#D5DFCA] font-semibold hover:underline cursor-pointer"
                    >
                      <FileJson className="w-3 h-3" />
                      <span>Copy JSON</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Quick Publish Update (vN+1) */}
      <form
        onSubmit={handlePublishUpdate}
        className="glass-liquid-card rounded-3xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062]" />
            <h4 className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0]">
              Quick Publish Update (v{nextVersionPreview})
            </h4>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="quick-clone-seed-btn"
              onClick={() =>
                handleClonePackToForm(
                  packs[0] || buildDefaultVnitSeedPack({ updatedBy: user?.uid || 'admin' })
                )
              }
              className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Clone Pack</span>
            </button>
            <button
              type="button"
              data-testid="load-admin-setup-btn"
              onClick={handleLoadFromCurrentSetup}
              className="glass-liquid-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#3F4F24] dark:text-[#9AC062] cursor-pointer"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              <span>Load From My Current Setup</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label htmlFor="pack-form-id" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
              Pack ID
            </label>
            <input
              id="pack-form-id"
              type="text"
              spellCheck={false}
              autoComplete="off"
              value={packId}
              onChange={(e) => setPackId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
            />
          </div>
          <div>
            <label htmlFor="pack-form-branch" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
              Branch
            </label>
            <input
              id="pack-form-branch"
              type="text"
              spellCheck={false}
              autoComplete="off"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
            />
          </div>
          <div>
            <label htmlFor="pack-form-semester" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
              Semester label
            </label>
            <input
              id="pack-form-semester"
              type="text"
              value={semesterLabel}
              onChange={(e) => setSemesterLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
            />
          </div>
          <div>
            <label htmlFor="pack-form-start" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
              Semester start
            </label>
            <input
              id="pack-form-start"
              type="date"
              value={semesterStart}
              onChange={(e) => setSemesterStart(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
            />
          </div>
          <div>
            <label htmlFor="pack-form-end" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
              Semester end
            </label>
            <input
              id="pack-form-end"
              type="date"
              value={semesterEnd}
              onChange={(e) => setSemesterEnd(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs font-mono-num"
            />
          </div>
          <div>
            <label htmlFor="pack-form-batch" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
              Section / batch (optional)
            </label>
            <input
              id="pack-form-batch"
              type="text"
              spellCheck={false}
              autoComplete="off"
              placeholder="e.g., Batch 2 or W1"
              value={sectionOrBatch}
              onChange={(e) => setSectionOrBatch(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
            />
          </div>
          <div>
            <label htmlFor="pack-form-year" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
              Year
            </label>
            <input
              id="pack-form-year"
              type="text"
              value={yearLabel}
              onChange={(e) => setYearLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pack-form-changelog" className="block text-[11px] font-medium text-[#5C6152] dark:text-[#A5AE98] mb-1">
            Changelog
          </label>
          <input
            id="pack-form-changelog"
            type="text"
            value={changelog}
            onChange={(e) => setChangelog(e.target.value)}
            placeholder="e.g., Moved CSLA102 Lab to Wed 10:00"
            className="w-full px-3.5 py-2 rounded-xl glass-liquid-inset border border-black/[0.08] dark:border-white/[0.12] text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] font-mono-num text-[#5C6152] dark:text-[#A5AE98]">
            {previewSource
              ? `Ready: ${previewSource.subjects?.length || 0} subjects · ${countWeeklySlots(
                  previewSource.timetable
                )} slots · ${previewSource.holidays?.length || 0} holidays · ${
                  Object.keys(previewSource.dayOverrides || {}).length
                } overrides`
              : 'Load from your current setup or pick a published pack ID above.'}
          </p>
          <button
            type="submit"
            disabled={!isOnline || publishing}
            className="glass-jewel-olive inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{publishing ? 'Publishing…' : `Publish v${nextVersionPreview}`}</span>
          </button>
        </div>
      </form>

      {/* 3. Pending Branch Submissions Queue */}
      <div className="glass-liquid-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Inbox className="w-4 h-4 text-[#B5741A] dark:text-[#E2A84B]" />
          <h4 className="text-sm font-semibold text-[#161A11] dark:text-[#F2ECE0]">
            Pending Branch Submissions ({submissions.length})
          </h4>
        </div>

        {submissions.length === 0 ? (
          <p className="text-xs text-[#5C6152] dark:text-[#A5AE98] py-3 text-center glass-liquid-inset rounded-2xl">
            No pending branch submissions right now.
          </p>
        ) : (
          <div className="space-y-2.5">
            {submissions.map((sub) => (
              <div
                key={sub.id}
                className="glass-liquid-inset rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0]">
                    {sub.branch} · {sub.semesterLabel}
                  </p>
                  <p className="text-[11px] text-[#4A5042] dark:text-[#A5AE98]">
                    By {sub.submittedByName || 'Student'} ·{' '}
                    <span className="font-mono-num">
                      {sub.subjects?.length || 0} subjects · {countWeeklySlots(sub.timetable)} slots
                    </span>
                  </p>
                  {sub.note && (
                    <p className="text-[11px] text-[#5C6152] dark:text-[#A5AE98] italic">
                      “{sub.note}”
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={resolvingId === sub.id || !isOnline}
                    onClick={() => handleApproveSubmission(sub)}
                    className="glass-jewel-olive inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Approve &amp; Publish as Official Pack</span>
                  </button>
                  <button
                    type="button"
                    disabled={resolvingId === sub.id || !isOnline}
                    onClick={() => handleDismissSubmission(sub)}
                    className="glass-liquid-pill inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-[#AE422B] dark:text-[#F0806E] disabled:opacity-50 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Dismiss</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* Lazy-Loaded JSON Pack Importer & Live Pack Editor */}
      <Suspense fallback={null}>
        <AnimatePresence>
          {showJsonImporter && (
            <ImportJsonPacksModal
              user={user}
              adminState={adminState}
              existingPacks={packs}
              isOnline={isOnline}
              onClose={() => setShowJsonImporter(false)}
              onShowToast={onShowToast}
              onPublished={() => {
                loadData();
                onPacksChanged?.();
              }}
            />
          )}
          {editingLivePack && (
            <EditLivePackModal
              pack={editingLivePack}
              user={user}
              isOnline={isOnline}
              onClose={() => setEditingLivePack(null)}
              onShowToast={onShowToast}
              onPublished={(saved) => {
                setPacks((prev) => [saved, ...prev.filter((p) => p.packId !== saved.packId)]);
                onPacksChanged?.();
              }}
            />
          )}
        </AnimatePresence>
      </Suspense>
    </div>
  );
}
