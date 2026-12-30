import { useMemo, useState } from 'react';
import { Button } from '../primitives';

type Appointment = any;
export type CalendarViewMode = 'day' | '3day' | 'week' | 'month' | 'chairs';

const START_HOUR = 9;
const END_HOUR = 21;
const ROW_HOUR_HEIGHT = 64;

const statusClass = (status: string) => {
  if (['Completed', 'Confirmed', 'Paid', 'Confirmed Deposit'].includes(status)) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }
  if (['Cancelled', 'No-Show'].includes(status)) return 'border-rose-200 bg-rose-50 text-rose-800';
  if (['Deposit Pending', 'Pending', 'Checked In', 'In Chair', 'Trial', 'Advance Deposit', 'Event Day'].includes(status)) {
    return 'border-amber-200 bg-amber-50 text-amber-900';
  }
  return 'border-slate-200 bg-slate-50 text-slate-700';
};

const categoryForService = (service = '') => {
  const value = service.toLowerCase();
  if (value.includes('color') || value.includes('balayage') || value.includes('highlight')) {
    return { label: 'Color', background: '#FDE7EF', color: '#8A2346', border: '#F3B9CD' };
  }
  if (value.includes('facial') || value.includes('glow') || value.includes('skincare')) {
    return { label: 'Facial', background: '#DDF7F1', color: '#0B5D57', border: '#A9E4D9' };
  }
  if (value.includes('makeup') || value.includes('party') || value.includes('bridal')) {
    return { label: 'Makeup', background: '#FFF0DC', color: '#8A4514', border: '#F3D2A8' };
  }
  return { label: 'Hair', background: '#E6F2FF', color: '#0B4F6C', border: '#B9D9EE' };
};

const addDays = (value: string, days: number) => {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const toMinutes = (time?: string | null) => {
  if (!time) return 0;
  const [hours, minutes] = String(time).split(':').map(Number);
  return (Number.isFinite(hours) ? hours : 0) * 60 + (Number.isFinite(minutes) ? minutes : 0);
};

const minutesToLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
};

const today = () => new Date().toISOString().slice(0, 10);

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function monthDays(value: string) {
  const date = new Date(`${value}T00:00:00`);
  const count = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(date.getFullYear(), date.getMonth(), index + 1);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
}

function blockedOnDate(timeOff: any[], dateKey: string, stylistId?: string | null, chairId?: string | null) {
  const dayStart = new Date(`${dateKey}T00:00:00.000Z`).getTime();
  const dayEnd = new Date(`${dateKey}T23:59:59.999Z`).getTime();
  const targetDow = new Date(`${dateKey}T00:00:00.000Z`).getUTCDay();

  return timeOff
    .filter((entry) => {
      if (entry.active === false) return false;
      const matchesTarget =
        (!entry.stylistId && !entry.chairId) ||
        (stylistId && entry.stylistId === stylistId) ||
        (chairId && entry.chairId === chairId);
      if (!matchesTarget) return false;
      const s = new Date(entry.startAt);
      const e = new Date(entry.endAt);
      if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return false;
      if (entry.recurrence === 'daily') return dateKey >= s.toISOString().slice(0, 10);
      if (entry.recurrence === 'weekly') return dateKey >= s.toISOString().slice(0, 10) && s.getUTCDay() === targetDow;
      return e.getTime() > dayStart && s.getTime() <= dayEnd;
    })
    .map((entry) => {
      const s = new Date(entry.startAt);
      const e = new Date(entry.endAt);
      const startMin = s.getUTCHours() * 60 + s.getUTCMinutes();
      const endMin = Math.max(startMin + 30, e.getUTCHours() * 60 + e.getUTCMinutes());
      return { id: entry.id, startMin, endMin, reason: entry.reason || 'Blocked time' };
    });
}

export default function SalonCalendar({
  appointments,
  stylists,
  chairs = [],
  timeOff = [],
  date,
  view,
  onDateChange,
  onViewChange,
  onOpen,
  onAdd,
  onAction,
}: {
  appointments: Appointment[];
  stylists: any[];
  chairs?: any[];
  timeOff?: any[];
  date: string;
  view: CalendarViewMode;
  onDateChange: (date: string) => void;
  onViewChange: (view: CalendarViewMode) => void;
  onOpen: (appointment: Appointment) => void;
  onAdd: (prefill?: Record<string, string>) => void;
  onAction?: (action: string, appointment?: Appointment) => void;
}) {
  const [filterStylist, setFilterStylist] = useState<string>('all');
  const [actionsOpen, setActionsOpen] = useState(false);
  const currentDate = today();

  const days = useMemo(() => {
    if (view === 'month') return monthDays(date);
    if (view === 'day' || view === 'chairs') return [date];
    if (view === '3day') return [date, addDays(date, 1), addDays(date, 2)];
    return Array.from({ length: 7 }, (_, index) => addDays(date, index));
  }, [date, view]);

  const visibleStylists = useMemo(() => {
    const active = stylists.filter((s) => s.active !== false && (filterStylist === 'all' || s.id === filterStylist));
    return active.length > 0 ? active : [{ id: 'unassigned', name: 'Open chair', active: true }];
  }, [filterStylist, stylists]);

  const visibleChairs = useMemo(() => {
    const active = chairs.filter((c) => c.active !== false);
    if (active.length > 0) return active;
    return [{ id: 'default_chair', name: 'Main Chair', type: 'general' }];
  }, [chairs]);

  const appointmentsForDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const day of days) map.set(day, []);
    for (const appointment of appointments) {
      if (filterStylist !== 'all') {
        const s = stylists.find((st) => st.id === filterStylist);
        const match =
          String(appointment.data?.stylist_id ?? '') === filterStylist ||
          (s && String(appointment.data?.stylist ?? '') === String(s.name ?? ''));
        if (!match) continue;
      }
      if (map.has(appointment.dateKey)) map.get(appointment.dateKey)!.push(appointment);
    }
    for (const list of map.values()) {
      list.sort((a, b) => String(a.start_time ?? '00:00').localeCompare(String(b.start_time ?? '00:00')));
    }
    return map;
  }, [appointments, days, filterStylist, stylists]);

  const isMonth = view === 'month';
  const isMultiDay = view === '3day' || view === 'week';
  const isChairs = view === 'chairs';
  const gridHours = Array.from({ length: END_HOUR - START_HOUR }, (_, index) => START_HOUR + index);
  const selectedDay = days.includes(date) ? date : days[0];
  const selectedAppointments = appointmentsForDay.get(selectedDay) ?? [];

  function shift(daysOffset: number) {
    if (view === 'month') {
      const current = new Date(`${date}T00:00:00`);
      current.setMonth(current.getMonth() + (Math.sign(daysOffset) || 1));
      onDateChange(`${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-01`);
      return;
    }
    const step = view === 'day' || view === 'chairs' ? 1 : view === '3day' ? 3 : 7;
    onDateChange(addDays(date, daysOffset * step));
  }

  function openActions(action: string) {
    setActionsOpen(false);
    if (action === 'Add appointment') {
      onAdd({ start_at: selectedDay });
      return;
    }
    if (action === 'Add blocked time' || action === 'Add time off') {
      onAction?.('add-time-off', undefined);
      return;
    }
    if (action === 'Edit shift') {
      onAction?.('edit-shift', undefined);
      return;
    }
    if (action === 'View team member') {
      onAction?.('view-team-member', undefined);
      return;
    }
    if (action === 'Chair timeline') {
      onViewChange(view === 'chairs' ? 'day' : 'chairs');
    }
  }

  const columns = isMultiDay
    ? days.map((d) => ({
        key: d,
        label: new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
        dateKey: d,
        stylistId: filterStylist === 'all' ? null : filterStylist,
        stylistName: filterStylist === 'all' ? '' : (stylists.find((s) => s.id === filterStylist)?.name ?? ''),
        chairId: null as string | null,
        chairName: '',
      }))
    : isChairs
      ? visibleChairs.map((c) => ({
          key: c.id,
          label: `${c.name} (${c.type || 'general'})`,
          dateKey: selectedDay,
          stylistId: null as string | null,
          stylistName: '',
          chairId: c.id,
          chairName: c.name,
        }))
      : visibleStylists.map((s) => ({
          key: s.id,
          label: s.name,
          dateKey: selectedDay,
          stylistId: s.id === 'unassigned' ? null : s.id,
          stylistName: s.id === 'unassigned' ? '' : s.name,
          chairId: null as string | null,
          chairName: '',
        }));

  return (
    <section className="salon-calendar" aria-label="Timeline calendar">
      <div className="salon-calendar__topbar">
        <div className="salon-calendar__dates">
          <button type="button" className="salon-icon-btn" onClick={() => shift(-1)} aria-label="Previous period">
            <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
          </button>
          <button type="button" className="salon-icon-btn" onClick={() => shift(1)} aria-label="Next period">
            <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
          </button>
          <button type="button" className="salon-text-btn" onClick={() => onDateChange(currentDate)}>Today</button>
          <p className="salon-calendar__range">
            {view === 'month'
              ? `${MONTH_NAMES[new Date(`${date}T00:00:00`).getMonth()]} ${new Date(`${date}T00:00:00`).getFullYear()}`
              : `${new Date(`${selectedDay}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`}
          </p>
        </div>

        <div className="salon-calendar__controls">
          <label className="salon-select-label">
            <span className="salon-sr-only">Filter stylist</span>
            <select className="salon-select" value={filterStylist} onChange={(e) => setFilterStylist(e.target.value)} aria-label="Filter by stylist">
              <option value="all">All stylists</option>
              {stylists.filter((s) => s.active !== false).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>

          <label className="salon-select-label">
            <span className="salon-sr-only">View</span>
            <select className="salon-select" value={view} onChange={(event) => onViewChange(event.target.value as CalendarViewMode)} aria-label="Calendar view">
              <option value="day">Day</option>
              <option value="3day">3-day</option>
              <option value="week">Week</option>
              <option value="chairs">Chair timeline</option>
              <option value="month">Month</option>
            </select>
          </label>

          <div className="salon-menu">
            <button type="button" className="salon-secondary-btn" onClick={() => setActionsOpen((value) => !value)} aria-expanded={actionsOpen}>
              <span className="material-symbols-outlined" aria-hidden="true">more_horiz</span>
              Actions
            </button>
            {actionsOpen ? (
              <div className="salon-menu-panel" role="menu" aria-label="Calendar actions">
                <button type="button" role="menuitem" onClick={() => openActions('Add appointment')}>Add appointment</button>
                <button type="button" role="menuitem" onClick={() => openActions('Add blocked time')}>Add blocked time</button>
                <button type="button" role="menuitem" onClick={() => openActions('Edit shift')}>Edit shift</button>
                <button type="button" role="menuitem" onClick={() => openActions('Add time off')}>Add time off</button>
                <button type="button" role="menuitem" onClick={() => openActions('View team member')}>View team member</button>
                <button type="button" role="menuitem" onClick={() => openActions('Chair timeline')}>
                  {view === 'chairs' ? 'Switch to Stylist view' : 'Switch to Chair timeline'}
                </button>
              </div>
            ) : null}
          </div>

          <Button onClick={() => onAdd({ start_at: selectedDay })}>+ Add</Button>
        </div>
      </div>

      {isMonth ? (
        <div className="salon-month-grid">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div key={day} className="salon-month-dow">{day}</div>)}
          {monthDays(date).map((day) => {
            const items = appointments.filter((appointment) => appointment.dateKey === day);
            return (
              <button
                key={day}
                type="button"
                className={`salon-month-cell ${day === currentDate ? 'is-today' : ''} ${items.length > 0 ? 'has-items' : ''}`}
                onClick={() => {
                  onDateChange(day);
                  onViewChange('day');
                }}
              >
                <span className="salon-month-date">{Number(day.slice(8))}</span>
                <span className="salon-month-count">{items.length} booked</span>
                {items.slice(0, 2).map((appointment) => (
                  <span key={appointment.id} className="salon-month-chip" style={{ borderColor: categoryForService(appointment.data?.service).border }}>
                    {appointment.start_time} · {appointment.data?.guest_name || 'Guest'}
                  </span>
                ))}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="salon-calendar__layout">
          <div className="salon-calendar__times" aria-hidden="true">
            <div className="salon-calendar__corner" />
            {gridHours.map((hour) => (
              <div key={hour} className="salon-calendar__hour-label" style={{ height: ROW_HOUR_HEIGHT }}>
                {String(hour).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          <div className="salon-calendar__columns">
            <div className="salon-calendar__stylist-headers" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
              <div className="salon-calendar__corner" />
              {columns.map((col) => (
                <div className="salon-stylist-head" key={col.key}>
                  <span className="salon-avatar" aria-hidden="true">{String(col.label).slice(0, 1).toUpperCase()}</span>
                  <span className="salon-stylist-name">{col.label}</span>
                </div>
              ))}
            </div>

            <div className="salon-calendar__grid" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`, height: (END_HOUR - START_HOUR) * ROW_HOUR_HEIGHT }}>
              {gridHours.map((hour) => (
                <div key={hour} className="salon-calendar__hour-row" style={{ height: ROW_HOUR_HEIGHT }} />
              ))}
              {days.includes(currentDate) ? (
                <div
                  className="salon-current-time"
                  style={{ top: `${Math.max(0, ((toMinutes(new Date().toTimeString().slice(0, 5)) - START_HOUR * 60) / 60) * ROW_HOUR_HEIGHT)}px` }}
                  data-testid="current-time-line"
                >
                  <span>Now</span>
                </div>
              ) : null}

              {columns.map((col) => {
                const colAppointments = (appointmentsForDay.get(col.dateKey) ?? []).filter((appointment) => {
                  if (isMultiDay) return true;
                  if (isChairs) {
                    const ch = String(appointment.data?.chair ?? '');
                    return ch === col.chairName || (!ch && col.key === visibleChairs[0]?.id);
                  }
                  const st = String(appointment.data?.stylist ?? '');
                  return !col.stylistName || st === col.stylistName || (!st && col.key === visibleStylists[0]?.id);
                });
                const colBlocks = blockedOnDate(timeOff, col.dateKey, col.stylistId, col.chairId);

                return (
                  <div className="salon-calendar-col" key={col.key}>
                    {gridHours.map((hour) => (
                      <button
                        key={hour}
                        type="button"
                        className="salon-slot"
                        style={{ top: (hour - START_HOUR) * ROW_HOUR_HEIGHT }}
                        onClick={() =>
                          onAdd({
                            start_at: col.dateKey,
                            start_time: minutesToLabel(hour * 60),
                            ...(col.stylistName ? { stylist: col.stylistName } : {}),
                            ...(col.chairName ? { chair: col.chairName } : {}),
                          })
                        }
                        aria-label={`Add booking on ${col.dateKey} at ${minutesToLabel(hour * 60)}`}
                      />
                    ))}

                    {colBlocks.map((block) => (
                      <button
                        key={`blk_${block.id}_${col.key}`}
                        type="button"
                        onClick={() => onAction?.('add-time-off', undefined)}
                        className="salon-appointment-block"
                        style={{
                          top: Math.max(0, ((block.startMin - START_HOUR * 60) / 60) * ROW_HOUR_HEIGHT),
                          height: Math.max(32, ((block.endMin - block.startMin) / 60) * ROW_HOUR_HEIGHT),
                          background: 'repeating-linear-gradient(45deg, rgba(148,163,184,0.18), rgba(148,163,184,0.18) 6px, rgba(148,163,184,0.08) 6px, rgba(148,163,184,0.08) 12px)',
                          borderColor: '#94A3B8',
                          color: '#334155',
                        }}
                        aria-label={`Blocked time: ${block.reason}`}
                      >
                        <span className="salon-block-time">{minutesToLabel(block.startMin)}–{minutesToLabel(block.endMin)}</span>
                        <span className="salon-block-guest">Blocked · {block.reason}</span>
                      </button>
                    ))}

                    {colAppointments.map((appointment) => {
                      const start = toMinutes(appointment.start_time);
                      const end = Math.max(start + 30, toMinutes(appointment.end_time));
                      const category = categoryForService(appointment.data?.service);
                      return (
                        <button
                          key={appointment.id}
                          type="button"
                          className="salon-appointment-block"
                          style={{
                            top: Math.max(0, ((start - START_HOUR * 60) / 60) * ROW_HOUR_HEIGHT),
                            height: Math.max(38, ((end - start) / 60) * ROW_HOUR_HEIGHT),
                            background: category.background,
                            borderColor: category.border,
                            color: category.color,
                          }}
                          onClick={() => onOpen(appointment)}
                          aria-label={`Open ${appointment.data?.guest_name || 'guest'} ${appointment.data?.service || 'service'} at ${appointment.start_time}`}
                        >
                          <span className="salon-block-time">{appointment.start_time}–{appointment.end_time}</span>
                          <span className="salon-block-guest">{appointment.data?.guest_name || 'Guest'}</span>
                          <span className="salon-block-service">{appointment.data?.service || 'Service'}</span>
                          <span className="salon-block-deposit">{appointment.depositStatus === 'Paid' ? 'Deposit paid' : 'Protected deposit'}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="salon-calendar__mobile-agenda">
        <div className="salon-card-heading">
          <div>
            <h2>{selectedDay} agenda</h2>
            <p className="salon-muted">Tap an appointment for details, or tap an empty row to book.</p>
          </div>
        </div>
        {selectedAppointments.length === 0 ? (
          <div className="salon-empty">
            <p className="salon-empty-title">No chairs booked on this date</p>
            <p className="salon-muted">Add an appointment or move the date.</p>
            <Button size="sm" onClick={() => onAdd({ start_at: selectedDay })}>+ New booking</Button>
          </div>
        ) : (
          <div className="salon-list">
            {selectedAppointments.map((appointment) => (
              <button key={appointment.id} type="button" className="salon-list-row" onClick={() => onOpen(appointment)}>
                <span className="salon-list-time">{appointment.start_time}</span>
                <span className="salon-list-main">
                  <span className="salon-list-title">{appointment.data?.guest_name || 'Guest'}</span>
                  <span className="salon-list-sub">{appointment.data?.service || 'Service'} · {appointment.data?.stylist || 'TBD stylist'}</span>
                </span>
                <span className="salon-deposit-badge">{appointment.depositStatus === 'Paid' ? 'Paid' : 'Protected'}</span>
                <span className={`salon-pill salon-pill--status ${statusClass(appointment.status)}`}>{appointment.status}</span>
              </button>
            ))}
            {gridHours.map((hour) => (
              <button
                key={hour}
                type="button"
                className="salon-agenda-slot"
                onClick={() => onAdd({ start_at: selectedDay, start_time: minutesToLabel(hour * 60) })}
              >
                + {minutesToLabel(hour * 60)} open
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="salon-calendar__legend">
        <span><i className="salon-legend-dot" style={{ background: '#E6F2FF' }} /> Hair</span>
        <span><i className="salon-legend-dot" style={{ background: '#FDE7EF' }} /> Color / Makeup</span>
        <span><i className="salon-legend-dot" style={{ background: '#DDF7F1' }} /> Facial</span>
        <span><i className="salon-legend-dot" style={{ background: '#94A3B8' }} /> Blocked / Time Off</span>
      </div>
    </section>
  );
}
