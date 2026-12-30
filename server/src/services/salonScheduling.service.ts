/**
 * Salon Scheduling & Availability Engine
 *
 * Pure conflict-detection and bookable-slot calculation for:
 * - Recurring weekday shifts + breaks + single-date overrides
 * - One-off & weekly-recurring time off / blocked time (stylist, chair, or salon-wide)
 * - Existing appointment overlaps (including service duration + buffer)
 */

export interface ShiftBreak {
  start: string;
  end: string;
  label?: string;
}

export interface ShiftLike {
  id?: string;
  stylistId?: string | null;
  chairId?: string | null;
  dayOfWeek?: number | null; // 0=Sun..6=Sat
  overrideDate?: string | null; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  breaks?: ShiftBreak[] | unknown;
  isOff?: boolean;
}

export interface TimeOffLike {
  id?: string;
  stylistId?: string | null;
  chairId?: string | null;
  startAt: Date | string;
  endAt: Date | string;
  reason?: string | null;
  recurrence?: string | null; // none | weekly | daily
  active?: boolean;
}

export interface AppointmentLike {
  id: string;
  dateKey?: string;
  start_at?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  status?: string | null;
  data?: unknown;
}

export interface SchedulingConflict {
  code: 'SHIFT_UNAVAILABLE' | 'SHIFT_BREAK' | 'TIME_OFF_CONFLICT' | 'APPOINTMENT_OVERLAP' | 'INVALID_TIME_RANGE';
  message: string;
  startTime?: string;
  endTime?: string;
  refId?: string;
}

export function parseTimeToMinutes(time?: string | null): number | null {
  if (!time) return null;
  const m = String(time).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function dayOfWeekForDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
}

export function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function normalizeBreaks(raw: unknown): ShiftBreak[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((b): b is ShiftBreak => Boolean(b && typeof b === 'object' && (b as any).start && (b as any).end))
    .map((b) => ({ start: String(b.start), end: String(b.end), label: b.label ? String(b.label) : undefined }));
}

/**
 * Resolve the effective shift for a given dateKey and optional stylistId / chairId.
 * Precedence:
 *   1. Exact date override matching stylistId (or chairId, or salon-wide)
 *   2. Recurring dayOfWeek matching stylistId (or chairId, or salon-wide)
 * Returns null if NO shifts are configured at all for that target (caller treats as default open 09:00-21:00).
 */
export function resolveEffectiveShift(params: {
  shifts: ShiftLike[];
  dateKey: string;
  stylistId?: string | null;
  chairId?: string | null;
}): ShiftLike | null {
  const { shifts, dateKey, stylistId, chairId } = params;
  if (!shifts.length) return null;
  const dow = dayOfWeekForDateKey(dateKey);

  const scopes: Array<(s: ShiftLike) => boolean> = [];
  if (stylistId) scopes.push((s) => s.stylistId === stylistId);
  if (chairId) scopes.push((s) => !s.stylistId && s.chairId === chairId);
  scopes.push((s) => !s.stylistId && !s.chairId);

  for (const matchesScope of scopes) {
    const scoped = shifts.filter(matchesScope);
    if (!scoped.length) continue;
    const override = scoped.find((s) => s.overrideDate === dateKey);
    if (override) return override;
    const weekday = scoped.find((s) => !s.overrideDate && s.dayOfWeek === dow);
    if (weekday) return weekday;
  }

  return null;
}

/**
 * Project a SalonTimeOff entry onto a specific `dateKey` as minute intervals [startMin, endMin].
 * Supports one-off ranges (single or multi-day) as well as `daily` and `weekly` recurrence.
 */
export function timeOffIntervalsOnDate(
  entry: TimeOffLike,
  dateKey: string,
): Array<{ startMin: number; endMin: number; reason: string; id?: string }> {
  if (entry.active === false) return [];
  const start = new Date(entry.startAt);
  const end = new Date(entry.endAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return [];

  const reason = entry.reason || 'Blocked time';
  const rec = String(entry.recurrence || 'none').toLowerCase();

  if (rec === 'daily' || rec === 'weekly') {
    const targetDow = dayOfWeekForDateKey(dateKey);
    const entryStartDate = start.toISOString().slice(0, 10);
    if (dateKey < entryStartDate) return [];
    if (rec === 'weekly' && start.getUTCDay() !== targetDow) return [];
    const sMin = start.getUTCHours() * 60 + start.getUTCMinutes();
    const eMin = end.getUTCHours() * 60 + end.getUTCMinutes();
    if (eMin <= sMin) return [{ startMin: sMin, endMin: 24 * 60, reason, id: entry.id }];
    return [{ startMin: sMin, endMin: eMin, reason, id: entry.id }];
  }

  const dayStart = new Date(`${dateKey}T00:00:00.000Z`);
  const dayEnd = new Date(`${dateKey}T23:59:59.999Z`);
  if (end <= dayStart || start > dayEnd) return [];

  const clampedStart = start < dayStart ? dayStart : start;
  const clampedEnd = end > dayEnd ? new Date(`${dateKey}T24:00:00.000Z`) : end;
  const startMin = Math.round((clampedStart.getTime() - dayStart.getTime()) / 60000);
  const endMin = Math.min(24 * 60, Math.round((clampedEnd.getTime() - dayStart.getTime()) / 60000));
  if (endMin <= startMin) return [];
  return [{ startMin, endMin, reason, id: entry.id }];
}

function appliesToTarget(
  entry: { stylistId?: string | null; chairId?: string | null },
  stylistId?: string | null,
  chairId?: string | null,
): boolean {
  // Salon-wide block applies to everyone
  if (!entry.stylistId && !entry.chairId) return true;
  if (stylistId && entry.stylistId && entry.stylistId === stylistId) return true;
  if (chairId && entry.chairId && entry.chairId === chairId) return true;
  // If caller didn't specify stylist/chair, only salon-wide applies
  return false;
}

export function checkSchedulingConflicts(params: {
  dateKey: string;
  startTime: string;
  endTime: string;
  bufferMin?: number;
  stylistId?: string | null;
  stylistName?: string | null;
  chairId?: string | null;
  chairName?: string | null;
  excludeAppointmentId?: string | null;
  shifts: ShiftLike[];
  timeOffs: TimeOffLike[];
  appointments: AppointmentLike[];
}): { ok: boolean; conflicts: SchedulingConflict[] } {
  const conflicts: SchedulingConflict[] = [];
  const startMin = parseTimeToMinutes(params.startTime);
  const rawEndMin = parseTimeToMinutes(params.endTime);
  const buffer = Math.max(0, Number(params.bufferMin ?? 0));

  if (startMin === null || rawEndMin === null || rawEndMin <= startMin) {
    return {
      ok: false,
      conflicts: [
        {
          code: 'INVALID_TIME_RANGE',
          message: 'End time must be after start time (HH:MM).',
          startTime: params.startTime,
          endTime: params.endTime,
        },
      ],
    };
  }
  const endMinWithBuffer = rawEndMin + buffer;

  // 1. Shift & break check
  const effectiveShift = resolveEffectiveShift({
    shifts: params.shifts,
    dateKey: params.dateKey,
    stylistId: params.stylistId,
    chairId: params.chairId,
  });

  if (effectiveShift) {
    if (effectiveShift.isOff) {
      conflicts.push({
        code: 'SHIFT_UNAVAILABLE',
        message: `Scheduled day off on ${params.dateKey}.`,
        refId: effectiveShift.id,
      });
    } else {
      const sStart = parseTimeToMinutes(effectiveShift.startTime) ?? 9 * 60;
      const sEnd = parseTimeToMinutes(effectiveShift.endTime) ?? 21 * 60;
      if (startMin < sStart || rawEndMin > sEnd) {
        conflicts.push({
          code: 'SHIFT_UNAVAILABLE',
          message: `Outside working hours (${effectiveShift.startTime}–${effectiveShift.endTime}).`,
          startTime: effectiveShift.startTime,
          endTime: effectiveShift.endTime,
          refId: effectiveShift.id,
        });
      }
      for (const brk of normalizeBreaks(effectiveShift.breaks)) {
        const bStart = parseTimeToMinutes(brk.start);
        const bEnd = parseTimeToMinutes(brk.end);
        if (bStart !== null && bEnd !== null && intervalsOverlap(startMin, rawEndMin, bStart, bEnd)) {
          conflicts.push({
            code: 'SHIFT_BREAK',
            message: `Overlaps scheduled break (${brk.start}–${brk.end}).`,
            startTime: brk.start,
            endTime: brk.end,
            refId: effectiveShift.id,
          });
        }
      }
    }
  }

  // 2. Time Off / Blocked Time check
  for (const off of params.timeOffs) {
    if (!appliesToTarget(off, params.stylistId, params.chairId)) continue;
    const blocks = timeOffIntervalsOnDate(off, params.dateKey);
    for (const block of blocks) {
      if (intervalsOverlap(startMin, rawEndMin, block.startMin, block.endMin)) {
        conflicts.push({
          code: 'TIME_OFF_CONFLICT',
          message: `Blocked time: ${block.reason} (${minutesToTime(block.startMin)}–${minutesToTime(block.endMin)}).`,
          startTime: minutesToTime(block.startMin),
          endTime: minutesToTime(block.endMin),
          refId: block.id,
        });
      }
    }
  }

  // 3. Overlapping appointments (same stylist or same chair)
  const normStylist = (params.stylistName ?? '').trim().toLowerCase();
  const normChair = (params.chairName ?? '').trim().toLowerCase();

  for (const appt of params.appointments) {
    if (params.excludeAppointmentId && appt.id === params.excludeAppointmentId) continue;
    const data = (appt.data && typeof appt.data === 'object' ? appt.data : {}) as Record<string, any>;
    const status = String(appt.status ?? data.status ?? '');
    if (['Cancelled', 'No-Show'].includes(status)) continue;

    const apptDate = appt.dateKey || String(appt.start_at ?? data.start_at ?? '').slice(0, 10);
    if (apptDate !== params.dateKey) continue;

    const apptStart = parseTimeToMinutes(appt.start_time ?? data.start_time);
    const apptEndRaw = parseTimeToMinutes(appt.end_time ?? data.end_time);
    if (apptStart === null) continue;
    const apptBuffer = Math.max(0, Number(data.buffer_min ?? 0));
    const apptEnd = (apptEndRaw !== null && apptEndRaw > apptStart ? apptEndRaw : apptStart + 30) + apptBuffer;

    const sameStylist =
      (params.stylistId && data.stylist_id && String(data.stylist_id) === params.stylistId) ||
      (normStylist && String(data.stylist ?? '').trim().toLowerCase() === normStylist);

    const sameChair =
      (params.chairId && data.chair_id && String(data.chair_id) === params.chairId) ||
      (normChair && String(data.chair ?? '').trim().toLowerCase() === normChair);

    if (!sameStylist && !sameChair) continue;

    if (intervalsOverlap(startMin, endMinWithBuffer, apptStart, apptEnd)) {
      const who = sameStylist ? (data.stylist || 'Stylist') : (data.chair || 'Chair');
      conflicts.push({
        code: 'APPOINTMENT_OVERLAP',
        message: `${who} already has a booking (${minutesToTime(apptStart)}–${minutesToTime(apptEndRaw ?? apptStart + 30)}).`,
        startTime: minutesToTime(apptStart),
        endTime: minutesToTime(apptEndRaw ?? apptStart + 30),
        refId: appt.id,
      });
    }
  }

  return { ok: conflicts.length === 0, conflicts };
}

export function computeAvailableSlots(params: {
  dateKey: string;
  durationMin: number;
  bufferMin?: number;
  stepMin?: number;
  stylistId?: string | null;
  stylistName?: string | null;
  chairId?: string | null;
  chairName?: string | null;
  shifts: ShiftLike[];
  timeOffs: TimeOffLike[];
  appointments: AppointmentLike[];
}): Array<{ startTime: string; endTime: string }> {
  const duration = Math.max(15, Number(params.durationMin || 60));
  const buffer = Math.max(0, Number(params.bufferMin || 0));
  const step = Math.max(15, Number(params.stepMin || 30));

  const effectiveShift = resolveEffectiveShift({
    shifts: params.shifts,
    dateKey: params.dateKey,
    stylistId: params.stylistId,
    chairId: params.chairId,
  });

  if (effectiveShift?.isOff) return [];

  const openMin = parseTimeToMinutes(effectiveShift?.startTime) ?? 9 * 60;
  const closeMin = parseTimeToMinutes(effectiveShift?.endTime) ?? 21 * 60;

  const slots: Array<{ startTime: string; endTime: string }> = [];
  for (let t = openMin; t + duration <= closeMin; t += step) {
    const startTime = minutesToTime(t);
    const endTime = minutesToTime(t + duration);
    const check = checkSchedulingConflicts({
      dateKey: params.dateKey,
      startTime,
      endTime,
      bufferMin: buffer,
      stylistId: params.stylistId,
      stylistName: params.stylistName,
      chairId: params.chairId,
      chairName: params.chairName,
      shifts: params.shifts,
      timeOffs: params.timeOffs,
      appointments: params.appointments,
    });
    if (check.ok) {
      slots.push({ startTime, endTime });
    }
  }
  return slots;
}
