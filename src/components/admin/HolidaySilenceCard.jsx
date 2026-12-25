import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarOff, CalendarRange, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { addDays, getDayShort, getTodayLocal } from '../../utils/dateUtils';
import { auth } from '../../firebase';

const EMPTY_CALENDAR = {
  semesterActive: true,
  semesterStartDate: '',
  semesterEndDate: '',
  holidays: [],
  holidayRanges: [],
  dayOverrides: {},
};

function evaluateTodayStatus(cal, todayIso) {
  const wd = getDayShort(todayIso);
  const eff = cal?.dayOverrides?.[todayIso] || wd;
  if (cal?.semesterActive === false) {
    return { silent: true, label: 'Silent Today · Semester paused by admin' };
  }
  if (cal?.semesterStartDate && todayIso < cal.semesterStartDate) {
    return { silent: true, label: `Silent Today · Before semester start (${cal.semesterStartDate})` };
  }
  if (cal?.semesterEndDate && todayIso > cal.semesterEndDate) {
    return { silent: true, label: `Silent Today · Semester ended (${cal.semesterEndDate})` };
  }
  const hit = (cal?.holidays || []).find((h) => h?.date === todayIso);
  if (hit) {
    return { silent: true, label: `Silent Today · ${hit.label || 'Campus Holiday'}` };
  }
  const hitRange = (cal?.holidayRanges || []).find(
    (r) => r?.start && r?.end && r.start <= todayIso && todayIso <= r.end
  );
  if (hitRange) {
    return { silent: true, label: `Silent Today · ${hitRange.label || 'Semester Break'}` };
  }
  if (eff === 'Sun') {
    return { silent: true, label: 'Silent Today · Sunday' };
  }
  return {
    silent: false,
    label: eff !== wd ? `Active Today · Working ${wd} (runs ${eff} schedule)` : 'Active Today · Daily reminders enabled',
  };
}

export default function HolidaySilenceCard({ user = null, isOnline = true, onShowToast = null }) {
  const todayIso = getTodayLocal();
  const tomorrowIso = addDays(todayIso, 1);
  const [calendar, setCalendar] = useState(EMPTY_CALENDAR);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState('');

  const [newHolDate, setNewHolDate] = useState(todayIso);
  const [newHolLabel, setNewHolLabel] = useState('');
  const [newRangeStart, setNewRangeStart] = useState(todayIso);
  const [newRangeEnd, setNewRangeEnd] = useState(addDays(todayIso, 3));
  const [newRangeLabel, setNewRangeLabel] = useState('');

  const getToken = useCallback(async () => {
    const activeUser = user || auth?.currentUser;
    return activeUser?.getIdToken ? await activeUser.getIdToken() : '';
  }, [user]);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const resp = await fetch('/api/admin-calendar', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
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
          setApiError('PREVIEW_MODE');
        } else {
          const msg =
            json?.reason === 'missing_service_account'
              ? 'FIREBASE_SERVICE_ACCOUNT_JSON is missing on server — changes cannot persist to Firestore.'
              : json?.error || json?.reason || `HTTP ${resp.status}`;
          console.error('[HolidaySilenceCard] GET /api/admin-calendar failed:', resp.status, rawText.slice(0, 300));
          setApiError(msg);
        }
      } else {
        setApiError('');
      }
      if (json?.calendar) {
        setCalendar({ ...EMPTY_CALENDAR, ...json.calendar });
      }
    } catch (err) {
      console.error('[HolidaySilenceCard] GET /api/admin-calendar network error:', err);
      setApiError('Could not reach /api/admin-calendar.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const persistCalendar = useCallback(
    async (nextCal, successMsg = 'Academic calendar saved.') => {
      if (!isOnline) {
        onShowToast?.('Offline — reconnect to update campus holidays.', 'error');
        return;
      }
      setSaving(true);
      const prevCal = calendar;
      try {
        const token = await getToken();
        if (!token) {
          setApiError('Missing admin auth token.');
          onShowToast?.('Missing admin auth token.', 'error');
          return;
        }
        const resp = await fetch('/api/admin-calendar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(nextCal),
        });
        const rawText = await resp.text();
        let json = null;
        try {
          json = JSON.parse(rawText);
        } catch {
          json = null;
        }
        if (resp.ok && json?.ok) {
          setApiError('');
          setCalendar({ ...EMPTY_CALENDAR, ...(json.calendar || nextCal) });
          onShowToast?.(successMsg);
        } else {
          setCalendar(prevCal);
          const isPreviewHtml = !json && /^\s*<!doctype|^\s*<html/i.test(rawText);
          if (isPreviewHtml) {
            setApiError('PREVIEW_MODE');
            onShowToast?.('Preview mode · API inactive — deploy to save global holidays.');
          } else {
            const msg =
              json?.reason === 'missing_service_account'
                ? 'Server missing FIREBASE_SERVICE_ACCOUNT_JSON — could not save to Firestore.'
                : json?.error || json?.reason || `HTTP ${resp.status}`;
            console.error('[HolidaySilenceCard] POST /api/admin-calendar failed:', resp.status, rawText.slice(0, 300));
            setApiError(msg);
            onShowToast?.(msg, 'error');
          }
        }
      } catch (err) {
        setCalendar(prevCal);
        console.error('[HolidaySilenceCard] POST /api/admin-calendar network error:', err);
        setApiError('Could not reach /api/admin-calendar.');
        onShowToast?.('Could not reach /api/admin-calendar.', 'error');
      } finally {
        setSaving(false);
      }
    },
    [calendar, getToken, isOnline, onShowToast]
  );

  const todayStatus = useMemo(() => evaluateTodayStatus(calendar, todayIso), [calendar, todayIso]);

  const handleQuickHoliday = (dateIso, fallbackLabel) => {
    const exists = (calendar.holidays || []).some((h) => h.date === dateIso);
    if (exists) {
      const next = {
        ...calendar,
        holidays: calendar.holidays.filter((h) => h.date !== dateIso),
      };
      persistCalendar(next, `Removed holiday on ${dateIso}.`);
    } else {
      const next = {
        ...calendar,
        holidays: [...(calendar.holidays || []), { date: dateIso, label: fallbackLabel }].sort((a, b) =>
          a.date.localeCompare(b.date)
        ),
      };
      persistCalendar(next, `Marked ${dateIso} as campus holiday.`);
    }
  };

  const handleAddHoliday = () => {
    if (!newHolDate) return;
    const label = newHolLabel.trim() || 'Campus Holiday';
    const next = {
      ...calendar,
      holidays: [
        ...(calendar.holidays || []).filter((h) => h.date !== newHolDate),
        { date: newHolDate, label },
      ].sort((a, b) => a.date.localeCompare(b.date)),
    };
    setNewHolLabel('');
    persistCalendar(next, `Added holiday: ${label}`);
  };

  const handleAddRange = () => {
    if (!newRangeStart || !newRangeEnd || newRangeEnd < newRangeStart) {
      onShowToast?.('Range end date must be on or after start date.', 'error');
      return;
    }
    const label = newRangeLabel.trim() || 'Semester Break';
    const next = {
      ...calendar,
      holidayRanges: [
        ...(calendar.holidayRanges || []),
        { start: newRangeStart, end: newRangeEnd, label },
      ].sort((a, b) => a.start.localeCompare(b.start)),
    };
    setNewRangeLabel('');
    persistCalendar(next, `Added break range: ${label}`);
  };

  const todayIsHoliday = (calendar.holidays || []).some((h) => h.date === todayIso);
  const tomorrowIsHoliday = (calendar.holidays || []).some((h) => h.date === tomorrowIso);

  return (
    <div className="glass-liquid-card rounded-3xl p-4 sm:p-5 space-y-4">
      {/* Header + Live Today Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CalendarOff className="w-4 h-4 text-[#3F4F24] dark:text-[#9AC062]" />
            <h3 className="font-display font-medium text-lg text-[#161A11] dark:text-[#F2ECE0]">
              Holiday &amp; Semester Silence
            </h3>
          </div>
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              todayStatus.silent
                ? 'bg-[#C98A2E]/14 text-[#87530E] dark:text-[#F3CA7E] border-[#C98A2E]/35'
                : 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>{loading ? 'Checking calendar…' : todayStatus.label}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleQuickHoliday(todayIso, 'Today — Campus Holiday')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
              todayIsHoliday ? 'glass-jewel-olive' : 'glass-liquid-pill text-[#2E3B18]'
            }`}
          >
            {todayIsHoliday ? 'Unmark Today' : 'Mark Today Holiday'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleQuickHoliday(tomorrowIso, 'Tomorrow — Campus Holiday')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
              tomorrowIsHoliday ? 'glass-jewel-olive' : 'glass-liquid-pill text-[#2E3B18]'
            }`}
          >
            {tomorrowIsHoliday ? 'Unmark Tomorrow' : 'Mark Tomorrow Holiday'}
          </button>
        </div>
      </div>

      {/* Neutral preview status or real API error banner */}
      {apiError === 'PREVIEW_MODE' ? (
        <div className="px-3 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.07] dark:border-white/[0.10] text-[11px] font-medium text-[#4A5042] dark:text-[#A5AE98]">
          Preview mode · API inactive — deploy on Vercel or run with local API middleware to edit global holiday silence.
        </div>
      ) : apiError ? (
        <div className="px-3 py-2 rounded-xl bg-[#AE422B]/12 border border-[#AE422B]/35 text-[11px] font-medium text-[#872E1B] dark:text-[#F29C89]">
          {apiError}
        </div>
      ) : null}

      {/* Semester Pause Toggle + Start/End Dates */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 glass-liquid-inset rounded-2xl p-3.5">
        <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[#161A11] dark:text-[#F2ECE0] cursor-pointer md:border-r md:border-[#E4DAC7]/70 md:pr-3">
          <span>
            Daily Reminders Active
            <span className="block text-[10px] font-normal text-[#5C6152]">
              {calendar.semesterActive ? 'Sending on working days' : 'Globally paused'}
            </span>
          </span>
          <input
            type="checkbox"
            checked={Boolean(calendar.semesterActive)}
            disabled={saving}
            onChange={(e) =>
              persistCalendar(
                { ...calendar, semesterActive: e.target.checked },
                e.target.checked ? 'Daily reminders resumed.' : 'Daily reminders paused globally.'
              )
            }
          />
        </label>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-[#5C6152] shrink-0">Start</span>
          <input
            type="date"
            value={calendar.semesterStartDate || ''}
            disabled={saving}
            onChange={(e) =>
              persistCalendar(
                { ...calendar, semesterStartDate: e.target.value },
                'Updated semester start date.'
              )
            }
            className="w-full glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs font-mono-num"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-[#5C6152] shrink-0">End</span>
          <input
            type="date"
            value={calendar.semesterEndDate || ''}
            disabled={saving}
            onChange={(e) =>
              persistCalendar(
                { ...calendar, semesterEndDate: e.target.value },
                'Updated semester end date.'
              )
            }
            className="w-full glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs font-mono-num"
          />
        </div>
      </div>

      {/* Add Single Holiday + Multi-Day Break Range */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="glass-liquid-inset rounded-2xl p-3 space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6152]">
            Single Campus Holidays ({calendar.holidays?.length || 0})
          </p>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
            <input
              type="date"
              value={newHolDate}
              onChange={(e) => setNewHolDate(e.target.value)}
              className="glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs font-mono-num shrink-0"
            />
            <input
              type="text"
              placeholder="Label (e.g. Republic Day)"
              value={newHolLabel}
              onChange={(e) => setNewHolLabel(e.target.value)}
              className="flex-1 min-w-[120px] glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleAddHoliday}
              className="glass-jewel-olive px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
          {calendar.holidays?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {calendar.holidays.map((h) => (
                <span
                  key={h.date}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] glass-liquid-pill text-[#2E3B18]"
                >
                  <span className="font-mono-num font-semibold">{h.date}</span>
                  <span className="truncate max-w-[110px]">{h.label}</span>
                  <button
                    type="button"
                    aria-label={`Remove holiday ${h.date}`}
                    onClick={() =>
                      persistCalendar(
                        {
                          ...calendar,
                          holidays: calendar.holidays.filter((x) => x.date !== h.date),
                        },
                        `Removed ${h.label}.`
                      )
                    }
                    className="text-[#AE422B] hover:opacity-80 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="glass-liquid-inset rounded-2xl p-3 space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6152] inline-flex items-center gap-1">
            <CalendarRange className="w-3 h-3" />
            <span>Break / Exam Ranges ({calendar.holidayRanges?.length || 0})</span>
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="date"
              value={newRangeStart}
              onChange={(e) => setNewRangeStart(e.target.value)}
              className="glass-liquid-pill px-2 py-1.5 rounded-xl text-[11px] font-mono-num"
            />
            <span className="text-[11px] text-[#5C6152]">→</span>
            <input
              type="date"
              value={newRangeEnd}
              min={newRangeStart}
              onChange={(e) => setNewRangeEnd(e.target.value)}
              className="glass-liquid-pill px-2 py-1.5 rounded-xl text-[11px] font-mono-num"
            />
            <input
              type="text"
              placeholder="Label (e.g. Winter Recess)"
              value={newRangeLabel}
              onChange={(e) => setNewRangeLabel(e.target.value)}
              className="flex-1 min-w-[120px] glass-liquid-pill px-2.5 py-1.5 rounded-xl text-xs"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleAddRange}
              className="glass-jewel-olive px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
          {calendar.holidayRanges?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {calendar.holidayRanges.map((r, idx) => (
                <span
                  key={`${r.start}-${r.end}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] glass-liquid-pill text-[#2E3B18]"
                >
                  <span className="font-mono-num font-semibold">
                    {r.start}→{r.end}
                  </span>
                  <span className="truncate max-w-[100px]">{r.label}</span>
                  <button
                    type="button"
                    aria-label={`Remove break ${r.label}`}
                    onClick={() =>
                      persistCalendar(
                        {
                          ...calendar,
                          holidayRanges: calendar.holidayRanges.filter((_, i) => i !== idx),
                        },
                        `Removed ${r.label}.`
                      )
                    }
                    className="text-[#AE422B] hover:opacity-80 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
