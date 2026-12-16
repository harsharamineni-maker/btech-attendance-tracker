import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import { formatPrettyDate, getTodayLocal } from './dateUtils';

export const NOTICE_PRIORITIES = [
  { id: 'info', label: 'Info', color: '#3F4F24' },
  { id: 'important', label: 'Important', color: '#B5741A' },
  { id: 'urgent', label: 'Urgent', color: '#AE422B' },
];

export const NOTICE_CATEGORIES = [
  'Schedule',
  'Exam',
  'Holiday',
  'App Update',
  'General',
];

function parseFirestoreMs(val) {
  if (!val) return 0;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function isNoticeExpired(notice, todayIso = getTodayLocal()) {
  if (!notice?.expiresOn || typeof notice.expiresOn !== 'string') return false;
  return todayIso > notice.expiresOn;
}

export function doesNoticeMatchBranch(notice, studentBranchOrContext = '', isAdmin = false) {
  if (isAdmin) return true;
  const ctx =
    studentBranchOrContext && typeof studentBranchOrContext === 'object'
      ? studentBranchOrContext
      : { branch: studentBranchOrContext };

  const audience = String(notice?.targetAudience || 'ALL').trim().toUpperCase();
  const studentCollege = String(ctx.college || '').trim();
  const isVnitStudent = Boolean(
    ctx.isVnitS2027 === true || /vnit|visvesvaraya/i.test(studentCollege)
  );

  if (audience === 'VNIT' || audience === 'VNIT_BRANCH') {
    if (!isVnitStudent) return false;
  }

  const target = (notice?.targetBranch || 'ALL').trim();
  if (!target || target.toUpperCase() === 'ALL') return true;
  const branch = String(ctx.branch || '').trim().toLowerCase();
  if (!branch) return false;
  const targetLower = target.toLowerCase();
  return branch.includes(targetLower) || targetLower.includes(branch);
}

export function formatRelativeTime(ms, nowMs = Date.now()) {
  if (!ms) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays <= 7) return `${diffDays}d ago`;
  const dt = new Date(ms);
  const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
  return formatPrettyDate(iso);
}

function normalizeNoticeDoc(docSnap) {
  const data = docSnap.data() || {};
  const holidaySync =
    data.holidaySync &&
    typeof data.holidaySync === 'object' &&
    data.holidaySync.startDate
      ? {
          label: String(data.holidaySync.label || 'College Holiday').trim(),
          startDate: String(data.holidaySync.startDate),
          endDate: String(data.holidaySync.endDate || data.holidaySync.startDate),
        }
      : null;

  return {
    id: docSnap.id,
    title: String(data.title || '').trim(),
    body: String(data.body || '').trim(),
    priority: ['info', 'important', 'urgent'].includes(data.priority)
      ? data.priority
      : 'info',
    category: NOTICE_CATEGORIES.includes(data.category) ? data.category : 'General',
    targetAudience: ['ALL', 'VNIT', 'VNIT_BRANCH'].includes(
      String(data.targetAudience || '').toUpperCase()
    )
      ? String(data.targetAudience).toUpperCase()
      : 'ALL',
    targetBranch: String(data.targetBranch || 'ALL').trim() || 'ALL',
    pinned: Boolean(data.pinned),
    expiresOn:
      typeof data.expiresOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.expiresOn)
        ? data.expiresOn
        : null,
    holidaySync,
    dayOverrideSync:
      data.dayOverrideSync &&
      typeof data.dayOverrideSync === 'object' &&
      /^\d{4}-\d{2}-\d{2}$/.test(data.dayOverrideSync.date || '') &&
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(data.dayOverrideSync.followDay)
        ? {
            date: String(data.dayOverrideSync.date),
            followDay: String(data.dayOverrideSync.followDay),
            label: String(
              data.dayOverrideSync.label ||
                `Instruction Day (${data.dayOverrideSync.followDay} Timetable)`
            ).trim(),
          }
        : null,
    authorName: String(data.authorName || 'Administrator').trim(),
    createdAtMs: parseFirestoreMs(data.createdAt),
    updatedAtMs: parseFirestoreMs(data.updatedAt),
  };
}

export function subscribeToNotices(onNotices, onError = null) {
  if (!db) {
    onNotices([]);
    return () => {};
  }

  const q = query(
    collection(db, 'notices'),
    orderBy('createdAt', 'desc'),
    limit(25)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map(normalizeNoticeDoc);
      onNotices(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function createNotice(payload) {
  if (!db) throw new Error('Cloud Firestore is not initialized.');
  const docPayload = {
    title: String(payload.title || '').trim().slice(0, 120),
    body: String(payload.body || '').trim(),
    priority: ['info', 'important', 'urgent'].includes(payload.priority)
      ? payload.priority
      : 'info',
    category: NOTICE_CATEGORIES.includes(payload.category)
      ? payload.category
      : 'General',
    targetAudience: ['ALL', 'VNIT', 'VNIT_BRANCH'].includes(
      String(payload.targetAudience || '').toUpperCase()
    )
      ? String(payload.targetAudience).toUpperCase()
      : 'ALL',
    targetBranch: String(payload.targetBranch || 'ALL').trim() || 'ALL',
    pinned: Boolean(payload.pinned),
    expiresOn: payload.expiresOn || null,
    holidaySync:
      payload.holidaySync && payload.holidaySync.startDate
        ? {
            label: String(payload.holidaySync.label || 'College Holiday').trim(),
            startDate: payload.holidaySync.startDate,
            endDate: payload.holidaySync.endDate || payload.holidaySync.startDate,
          }
        : null,
    dayOverrideSync:
      payload.dayOverrideSync &&
      payload.dayOverrideSync.date &&
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(payload.dayOverrideSync.followDay)
        ? {
            date: payload.dayOverrideSync.date,
            followDay: payload.dayOverrideSync.followDay,
            label: String(
              payload.dayOverrideSync.label ||
                `Instruction Day (${payload.dayOverrideSync.followDay} Timetable)`
            ).trim(),
          }
        : null,
    authorName: String(payload.authorName || 'Administrator').trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  return addDoc(collection(db, 'notices'), docPayload);
}

export async function updateNotice(noticeId, patch) {
  if (!db) throw new Error('Cloud Firestore is not initialized.');
  const ref = doc(db, 'notices', noticeId);
  return updateDoc(ref, {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteNotice(noticeId) {
  if (!db) throw new Error('Cloud Firestore is not initialized.');
  return deleteDoc(doc(db, 'notices', noticeId));
}
