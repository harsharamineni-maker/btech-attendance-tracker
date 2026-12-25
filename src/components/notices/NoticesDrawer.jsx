import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell,
  X,
  CheckCheck,
  CalendarPlus,
  Check,
  Pin,
  Undo2,
  CalendarClock,
} from 'lucide-react';
import { formatPrettyDate, getTodayLocal } from '../../utils/dateUtils';
import { stripInlineMarkdown } from '../../utils/formatters';
import ModalPortal from '../ui/ModalPortal';
import {
  formatRelativeTime,
  isNoticeExpired,
} from '../../utils/noticesService';

const TABS = [
  { id: 'active', label: 'Active' },
  { id: 'unread', label: 'Unread' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'archived', label: 'Archived' },
];

const PRIORITY_BORDER = {
  urgent: '#AE422B',
  important: '#B5741A',
  info: '#3F4F24',
};

function renderInlineRichText(segment, keyPrefix) {
  // Parse **bold**, *italic*, and `code` cleanly into React nodes (zero dangerouslySetInnerHTML)
  const tokens = String(segment || '').split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}_${i}`;
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={key} className="font-semibold text-[#161A11] dark:text-[#FAF7F0]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={key} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={key}
          className="px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.10] font-mono-num text-[11px]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={key}>{tok.replace(/\*\*/g, '')}</span>;
  });
}

function renderLinkedText(text) {
  if (!text) return null;
  const parts = String(text).split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s]+$/i.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="underline underline-offset-2 text-[#3F4F24] dark:text-[#A8D16D] hover:text-[#161A11] break-all"
        >
          {part}
        </a>
      );
    }
    return <span key={idx}>{renderInlineRichText(part, `t${idx}`)}</span>;
  });
}

export default function NoticesDrawer({
  isOpen,
  notices = [],
  readNoticeIds = [],
  holidays = [],
  dayOverrides = {},
  onClose,
  onMarkRead,
  onMarkAllRead,
  onSyncHoliday,
  onRemoveSyncedHoliday,
  onSyncDayOverride = null,
  onRemoveSyncedDayOverride = null,
}) {
  const [activeTab, setActiveTab] = useState('active');
  const todayIso = getTodayLocal();
  const readSet = useMemo(() => new Set(readNoticeIds), [readNoticeIds]);

  const { activeNotices, archivedNotices, unreadCount } = useMemo(() => {
    const active = [];
    const archived = [];
    let unread = 0;

    notices.forEach((n) => {
      const expired = isNoticeExpired(n, todayIso);
      if (expired) {
        archived.push(n);
      } else {
        active.push(n);
        if (!readSet.has(n.id)) unread += 1;
      }
    });

    return {
      activeNotices: active,
      archivedNotices: archived,
      unreadCount: unread,
    };
  }, [notices, readSet, todayIso]);

  const displayedNotices = useMemo(() => {
    if (activeTab === 'unread') {
      return activeNotices.filter((n) => !readSet.has(n.id));
    }
    if (activeTab === 'urgent') {
      return activeNotices.filter((n) => n.priority === 'urgent');
    }
    if (activeTab === 'archived') {
      return archivedNotices;
    }
    return activeNotices;
  }, [activeTab, activeNotices, archivedNotices, readSet]);

  const findSyncedHoliday = (notice) => {
    if (!notice?.holidaySync) return null;
    return (
      holidays.find((h) => h.sourceNoticeId === notice.id) ||
      holidays.find(
        (h) =>
          h.startDate === notice.holidaySync.startDate &&
          h.endDate === notice.holidaySync.endDate &&
          h.label.toLowerCase() === notice.holidaySync.label.toLowerCase()
      ) ||
      null
    );
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] flex items-end md:items-stretch justify-center md:justify-end glass-modal-scrim">
            {/* Backdrop click to dismiss */}
            <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />

            <motion.aside
              data-tour="notices-drawer"
              initial={{ opacity: 0, scale: 0.96, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 24 }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="relative z-10 w-full md:max-w-md max-h-[85dvh] md:max-h-none md:h-full lg-sheet glass-liquid-modal rounded-t-[28px] md:rounded-none md:rounded-l-[24px] flex flex-col overflow-hidden"
              aria-label="Notification Center"
            >
            {/* Header */}
            <div className="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
              <span className="w-10 h-1 rounded-full bg-[#161A11]/15" />
            </div>
            <div className="px-5 pt-3 md:pt-5 pb-3.5 border-b border-white/60 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className="w-4 h-4 text-[#3F4F24] shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-display font-medium text-lg text-[#161A11] leading-tight">
                    Notices
                  </h2>
                  <p className="text-[11px] text-[#4A5042]">
                    {unreadCount > 0
                      ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}`
                      : 'All caught up'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onMarkAllRead(activeNotices.map((n) => n.id))}
                    className="glass-liquid-pill inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-[#3F4F24] cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark all read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="glass-liquid-pill w-10 h-10 inline-flex items-center justify-center rounded-full text-[#4A5042] cursor-pointer shrink-0"
                  aria-label="Close notices"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="px-5 py-2.5 border-b border-white/45 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                const count =
                  tab.id === 'active'
                    ? activeNotices.length
                    : tab.id === 'unread'
                    ? unreadCount
                    : tab.id === 'urgent'
                    ? activeNotices.filter((n) => n.priority === 'urgent').length
                    : archivedNotices.length;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[#3A4620] text-[#FCF9F2]'
                        : 'glass-liquid-pill text-[#4A5042] hover:text-[#161A11]'
                    }`}
                  >
                    {tab.label} ({count})
                  </button>
                );
              })}
            </div>

            {/* Notices Feed (Tier 3 cards — zero nested backdrop-filter) */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              {displayedNotices.length === 0 ? (
                <div className="glass-liquid-inset p-8 rounded-2xl text-center space-y-1">
                  <p className="text-sm font-medium text-[#161A11]">
                    No {activeTab} notices
                  </p>
                  <p className="text-xs text-[#4A5042]">
                    {activeTab === 'archived'
                      ? 'Expired notices appear here automatically.'
                      : 'Administrative announcements and holiday updates will appear here in real time.'}
                  </p>
                </div>
              ) : (
                displayedNotices.map((notice) => {
                  const isRead = readSet.has(notice.id);
                  const expired = isNoticeExpired(notice, todayIso);
                  const borderCol = PRIORITY_BORDER[notice.priority] || '#3F4F24';
                  const syncedHol = findSyncedHoliday(notice);
                  const ov = notice.dayOverrideSync;
                  const syncedOverride =
                    ov &&
                    dayOverrides?.[ov.date] &&
                    dayOverrides[ov.date].followDay === ov.followDay
                      ? dayOverrides[ov.date]
                      : null;

                  return (
                    <div
                      key={notice.id}
                      onClick={() => {
                        if (!isRead) onMarkRead(notice.id);
                      }}
                      style={{ borderLeft: `3px solid ${borderCol}` }}
                      className={`glass-liquid-inset rounded-2xl p-3.5 space-y-2 transition-colors cursor-pointer ${
                        !isRead && !expired ? 'ring-1 ring-[#3F4F24]/20' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[11px] text-[#4A5042]">
                            <span
                              className="font-semibold uppercase tracking-wider"
                              style={{ color: borderCol }}
                            >
                              {notice.category}
                            </span>
                            <span>·</span>
                            <span>{formatRelativeTime(notice.createdAtMs)}</span>
                            {notice.pinned && (
                              <Pin className="w-3 h-3 text-[#B5741A]" title="Pinned" />
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-[#161A11] dark:text-[#FAF7F0] mt-0.5 leading-snug">
                            {stripInlineMarkdown(notice.title)}
                          </h3>
                        </div>

                        {!isRead && !expired && (
                          <span
                            className="w-2 h-2 rounded-full shrink-0 mt-1.5"
                            style={{ backgroundColor: borderCol }}
                            title="Unread"
                          />
                        )}
                      </div>

                      {notice.body && (
                        <p className="text-xs text-[#4A5042] leading-relaxed whitespace-pre-line">
                          {renderLinkedText(notice.body)}
                        </p>
                      )}

                      {/* Holiday Calendar Sync Action */}
                      {notice.holidaySync && (
                        <div className="pt-1.5 border-t border-[#161A11]/8 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] text-[#4A5042]">
                            <span className="font-semibold text-[#161A11]">
                              {notice.holidaySync.label}
                            </span>{' '}
                            ·{' '}
                            {notice.holidaySync.startDate === notice.holidaySync.endDate
                              ? formatPrettyDate(notice.holidaySync.startDate, true)
                              : `${formatPrettyDate(
                                  notice.holidaySync.startDate
                                )} – ${formatPrettyDate(notice.holidaySync.endDate, true)}`}
                          </div>

                          {syncedHol ? (
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3F4F24]">
                                <Check className="w-3.5 h-3.5" />
                                Added to Calendar
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRemoveSyncedHoliday(syncedHol.id);
                                }}
                                className="glass-liquid-pill inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold text-[#4A5042] hover:text-[#AE422B] cursor-pointer"
                              >
                                <Undo2 className="w-3 h-3" />
                                Undo
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSyncHoliday(notice);
                                if (!isRead) onMarkRead(notice.id);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#3A4620] text-[#FCF9F2] text-[11px] font-semibold cursor-pointer"
                            >
                              <CalendarPlus className="w-3 h-3" />
                              <span>Add to My Holidays</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Working Saturday / Day-Order Override Sync Action */}
                      {ov && onSyncDayOverride && (
                        <div className="pt-1.5 border-t border-[#161A11]/8 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] text-[#4A5042]">
                            <span className="font-semibold text-[#161A11]">
                              {formatPrettyDate(ov.date, true)}
                            </span>{' '}
                            · Follows <strong>{ov.followDay}</strong>
                          </div>

                          {syncedOverride ? (
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3F4F24]">
                                <Check className="w-3.5 h-3.5" />
                                Applied to Schedule
                              </span>
                              {onRemoveSyncedDayOverride && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveSyncedDayOverride(ov.date);
                                  }}
                                  className="glass-liquid-pill inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold text-[#4A5042] hover:text-[#AE422B] cursor-pointer"
                                >
                                  <Undo2 className="w-3 h-3" />
                                  Undo
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSyncDayOverride(notice);
                                if (!isRead) onMarkRead(notice.id);
                              }}
                              className="glass-jewel-olive inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                            >
                              <CalendarClock className="w-3 h-3" />
                              <span>Apply to My Schedule</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[10px] text-[#7A7E6E]">
                        <span>
                          {notice.targetBranch === 'ALL'
                            ? 'All Branches'
                            : `Target: ${notice.targetBranch}`}
                        </span>
                        {notice.expiresOn && (
                          <span>
                            {expired ? 'Expired' : 'Valid until'}{' '}
                            {formatPrettyDate(notice.expiresOn)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.aside>
        </div>
        </ModalPortal>
      )}
    </AnimatePresence>
  );
}
