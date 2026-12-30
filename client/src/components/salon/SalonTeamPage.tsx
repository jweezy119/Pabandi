import { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/api';
import { Button, ClaySelect, EmptyState, Input, Sheet } from '../primitives';

type Member = any;
export type TeamSubTab = 'members' | 'chairs' | 'shifts' | 'time-off';

const ROLE_OPTIONS = ['Owner', 'Coordinator', 'Stylist', 'Staff'];
const CHAIR_TYPES = ['hair', 'makeup', 'skin', 'nails', 'general'];
const WEEKDAYS = [
  { dayOfWeek: 1, label: 'Monday' },
  { dayOfWeek: 2, label: 'Tuesday' },
  { dayOfWeek: 3, label: 'Wednesday' },
  { dayOfWeek: 4, label: 'Thursday' },
  { dayOfWeek: 5, label: 'Friday' },
  { dayOfWeek: 6, label: 'Saturday' },
  { dayOfWeek: 0, label: 'Sunday' },
];

const roleLabel = (role: string) => {
  const value = String(role ?? '').toLowerCase();
  if (value.includes('owner')) return 'Workspace owner';
  if (value.includes('coordinator')) return 'Coordinator';
  if (value.includes('chair') || value.includes('stylist') || value.includes('staff')) return 'Stylist / Staff';
  return 'Stylist / Staff';
};

const roleSelect = (role: string) => {
  const value = String(role ?? '').toLowerCase();
  if (value.includes('owner')) return 'Owner';
  if (value.includes('coordinator')) return 'Coordinator';
  if (value.includes('staff')) return 'Staff';
  return 'Stylist';
};

const initials = (name: string) =>
  String(name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?';

interface WeekRow {
  dayOfWeek: number;
  label: string;
  isOff: boolean;
  startTime: string;
  endTime: string;
  breakStart: string;
  breakEnd: string;
}

const defaultWeek = (): WeekRow[] =>
  WEEKDAYS.map((d) => ({
    dayOfWeek: d.dayOfWeek,
    label: d.label,
    isOff: d.dayOfWeek === 0,
    startTime: '10:00',
    endTime: '20:00',
    breakStart: '13:30',
    breakEnd: '14:15',
  }));

export default function SalonTeamPage({
  members,
  chairs = [],
  shifts = [],
  timeOff = [],
  loading,
  error,
  initialTab = 'members',
  onRefresh,
  onSchedulingRefresh,
  onNavigate,
  onMessage,
}: {
  members: Member[];
  chairs?: any[];
  shifts?: any[];
  timeOff?: any[];
  loading: boolean;
  error: string;
  initialTab?: TeamSubTab;
  onRefresh: () => void;
  onSchedulingRefresh?: () => void;
  onNavigate?: (view: any) => void;
  onMessage: (message: string) => void;
}) {
  const [subTab, setSubTab] = useState<TeamSubTab>(initialTab);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');

  // Member modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [actionMember, setActionMember] = useState<Member | null>(null);

  // Chair modal
  const [chairModalOpen, setChairModalOpen] = useState(false);
  const [editingChair, setEditingChair] = useState<any | null>(null);
  const [chairForm, setChairForm] = useState({ name: '', type: 'hair', capacity: 1, notes: '', active: true });

  // Shifts editor state
  const [shiftTargetStylistId, setShiftTargetStylistId] = useState<string>('');
  const [weekRows, setWeekRows] = useState<WeekRow[]>(defaultWeek);
  const [overrideDate, setOverrideDate] = useState('');
  const [overrideOff, setOverrideOff] = useState(false);
  const [overrideStart, setOverrideStart] = useState('10:00');
  const [overrideEnd, setOverrideEnd] = useState('18:00');

  // Time Off modal
  const [timeOffOpen, setTimeOffOpen] = useState(false);
  const [timeOffForm, setTimeOffForm] = useState({
    stylistId: '',
    chairId: '',
    date: new Date().toISOString().slice(0, 10),
    startTime: '13:00',
    endTime: '15:00',
    reason: 'Personal time off',
    recurrence: 'none',
  });

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  // Populate weekly rows when shifts or selected stylist changes
  useEffect(() => {
    const base = defaultWeek();
    const relevant = shifts.filter(
      (s) => !s.overrideDate && (shiftTargetStylistId ? s.stylistId === shiftTargetStylistId : !s.stylistId && !s.chairId),
    );
    if (relevant.length > 0) {
      setWeekRows(
        base.map((row) => {
          const match = relevant.find((s) => Number(s.dayOfWeek) === row.dayOfWeek);
          if (!match) return row;
          const firstBreak = Array.isArray(match.breaks) && match.breaks[0] ? match.breaks[0] : null;
          return {
            ...row,
            isOff: Boolean(match.isOff),
            startTime: match.startTime || row.startTime,
            endTime: match.endTime || row.endTime,
            breakStart: firstBreak?.start || '',
            breakEnd: firstBreak?.end || '',
          };
        }),
      );
    } else {
      setWeekRows(base);
    }
  }, [shifts, shiftTargetStylistId]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return members.filter((member) => {
      const data = member.data ?? {};
      const matchesQuery =
        !needle ||
        String(data.name ?? '').toLowerCase().includes(needle) ||
        String(data.phone ?? '').includes(needle) ||
        String(data.email ?? '').toLowerCase().includes(needle);
      const matchesRole = roleFilter === 'All' || roleLabel(data.role) === roleFilter;
      return matchesQuery && matchesRole;
    });
  }, [members, query, roleFilter]);

  function openCreate() {
    setEditing(null);
    setForm({
      name: '',
      role: 'Stylist',
      active: true,
      phone: '',
      email: '',
      skills: '',
      chair_room_type: chairs[0]?.name ?? '',
      work_days: 'Mon–Sat',
      hours: '10:00–20:00',
    });
    setModalOpen(true);
  }

  function openEdit(member: Member) {
    setEditing(member);
    setForm({ ...(member.data ?? {}) });
    setModalOpen(true);
  }

  async function saveMember(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: String(form.name ?? '').trim(),
        role: roleSelect(form.role),
        phone: String(form.phone ?? '').trim(),
        email: String(form.email ?? '').trim(),
        skills: String(form.skills ?? '').trim(),
        chair_room_type: String(form.chair_room_type ?? '').trim(),
        work_days: String(form.work_days ?? '').trim(),
        hours: String(form.hours ?? '').trim(),
        active: form.active !== false,
      };
      if (!payload.name) throw new Error('Name is required.');
      if (editing) {
        await apiClient.put(`/salon/crud/stylists/${encodeURIComponent(editing.id)}`, payload);
        onMessage('Team member updated.');
      } else {
        await apiClient.post('/salon/crud/stylists', payload);
        onMessage('Team member added.');
      }
      setModalOpen(false);
      setEditing(null);
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? err?.message ?? 'Could not save this team member.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleMemberActive(member: Member) {
    const nextActive = member.data?.active === false;
    try {
      await apiClient.put(`/salon/crud/stylists/${encodeURIComponent(member.id)}`, { active: nextActive });
      onMessage(`${member.data?.name || 'Member'} ${nextActive ? 'activated' : 'deactivated'}.`);
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not update member status.');
    }
  }

  async function removeMember(member: Member) {
    if (!window.confirm(`Remove ${member.data?.name ?? 'this team member'}? They will lose salon access.`)) return;
    try {
      await apiClient.delete(`/salon/crud/stylists/${encodeURIComponent(member.id)}`);
      onMessage('Team member removed.');
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not remove this team member.');
    }
  }

  async function generateAndCopyClaim(member: Member) {
    try {
      const res = await apiClient.post(`/salon/team/${encodeURIComponent(member.id)}/claim`, {
        phone: member.data?.phone || undefined,
      });
      const link = res.data?.data?.link || member.data?.claim_link || '';
      if (link) {
        await navigator.clipboard?.writeText(link).catch(() => {});
        onMessage(`One-time claim link generated & copied for ${member.data?.name || 'member'}.`);
        await onRefresh();
      } else {
        onMessage('Claim link generated.');
      }
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not generate claim link.');
    }
  }

  // Chairs CRUD
  async function saveChair(e: React.FormEvent) {
    e.preventDefault();
    if (!chairForm.name.trim()) return;
    setSaving(true);
    try {
      if (editingChair) {
        await apiClient.put(`/salon/chairs/${encodeURIComponent(editingChair.id)}`, chairForm);
        onMessage('Chair updated.');
      } else {
        await apiClient.post('/salon/chairs', chairForm);
        onMessage('Chair added.');
      }
      setChairModalOpen(false);
      setEditingChair(null);
      await onSchedulingRefresh?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not save chair.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteChair(chair: any) {
    if (!window.confirm(`Delete chair/room "${chair.name}"?`)) return;
    try {
      await apiClient.delete(`/salon/chairs/${encodeURIComponent(chair.id)}`);
      onMessage('Chair removed.');
      await onSchedulingRefresh?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not delete chair.');
    }
  }

  // Shifts CRUD
  function copyMondayToWeekdays() {
    const mon = weekRows.find((r) => r.dayOfWeek === 1);
    if (!mon) return;
    setWeekRows((rows) =>
      rows.map((r) =>
        r.dayOfWeek >= 1 && r.dayOfWeek <= 5
          ? { ...r, isOff: mon.isOff, startTime: mon.startTime, endTime: mon.endTime, breakStart: mon.breakStart, breakEnd: mon.breakEnd }
          : r,
      ),
    );
    onMessage('Copied Monday hours to Mon–Fri. Click Save weekly hours to apply.');
  }

  async function saveWeeklyShifts() {
    setSaving(true);
    try {
      await apiClient.put('/salon/shifts/bulk', {
        stylistId: shiftTargetStylistId || null,
        days: weekRows.map((r) => ({
          dayOfWeek: r.dayOfWeek,
          isOff: r.isOff,
          startTime: r.startTime,
          endTime: r.endTime,
          breaks: r.breakStart && r.breakEnd ? [{ start: r.breakStart, end: r.breakEnd }] : [],
        })),
      });
      onMessage('Weekly working hours saved. Calendar availability updated.');
      await onSchedulingRefresh?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not save working hours.');
    } finally {
      setSaving(false);
    }
  }

  async function saveDateOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!overrideDate) {
      onMessage('Select an override date.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.post('/salon/shifts', {
        stylistId: shiftTargetStylistId || null,
        overrideDate,
        isOff: overrideOff,
        startTime: overrideStart,
        endTime: overrideEnd,
      });
      setOverrideDate('');
      onMessage('Date override saved.');
      await onSchedulingRefresh?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not save date override.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteShift(id: string) {
    try {
      await apiClient.delete(`/salon/shifts/${encodeURIComponent(id)}`);
      onMessage('Shift override removed.');
      await onSchedulingRefresh?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not delete shift override.');
    }
  }

  // Time Off CRUD
  async function saveTimeOff(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const startAt = `${timeOffForm.date}T${timeOffForm.startTime}:00.000Z`;
      const endAt = `${timeOffForm.date}T${timeOffForm.endTime}:00.000Z`;
      await apiClient.post('/salon/time-off', {
        stylistId: timeOffForm.stylistId || null,
        chairId: timeOffForm.chairId || null,
        startAt,
        endAt,
        reason: timeOffForm.reason.trim() || 'Blocked time',
        recurrence: timeOffForm.recurrence,
      });
      setTimeOffOpen(false);
      onMessage('Blocked time saved. Calendar slots updated.');
      await onSchedulingRefresh?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not save blocked time.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteTimeOff(id: string) {
    try {
      await apiClient.delete(`/salon/time-off/${encodeURIComponent(id)}`);
      onMessage('Blocked time removed.');
      await onSchedulingRefresh?.();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not delete blocked time.');
    }
  }

  const stylistNameById = (id?: string | null) =>
    id ? members.find((m) => m.id === id)?.data?.name ?? 'Stylist' : 'Entire salon';
  const chairNameById = (id?: string | null) =>
    id ? chairs.find((c) => c.id === id)?.name ?? 'Chair' : '';

  const overrides = shifts.filter(
    (s) => Boolean(s.overrideDate) && (shiftTargetStylistId ? s.stylistId === shiftTargetStylistId : !s.stylistId),
  );

  return (
    <div className="salon-team">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Team &amp; Scheduling</p>
          <h1 className="salon-display">People, Chairs &amp; Shifts</h1>
          <p className="salon-subhead">
            Manage stylists, chairs/rooms, recurring working hours, and blocked time. Claim links and phone/PIN are the only sign-in paths.
          </p>
        </div>
        <div className="salon-dashboard__actions">
          {subTab === 'members' ? <Button onClick={openCreate}>+ Add member</Button> : null}
          {subTab === 'chairs' ? (
            <Button onClick={() => { setEditingChair(null); setChairForm({ name: '', type: 'hair', capacity: 1, notes: '', active: true }); setChairModalOpen(true); }}>
              + Add chair / room
            </Button>
          ) : null}
          {subTab === 'time-off' ? <Button onClick={() => setTimeOffOpen(true)}>+ Add blocked time</Button> : null}
        </div>
      </div>

      <div className="salon-tabs" role="tablist" aria-label="Team sections">
        {(
          [
            ['members', `Team members (${members.length})`],
            ['chairs', `Chairs & Rooms (${chairs.length})`],
            ['shifts', 'Shifts & Hours'],
            ['time-off', `Time Off (${timeOff.length})`],
          ] as Array<[TeamSubTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            className={`salon-tab ${subTab === id ? 'is-active' : ''}`}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'members' ? (
        <>
          <div className="salon-pilot-banner">
            <div>
              <strong>First 3 confirmed bookings free</strong>
              <span>Activate the pilot pack to protect deposits while you trial the salon workspace.</span>
            </div>
            <Button variant="secondary" size="sm" onClick={() => onNavigate?.('monetization')}>
              Activate pilot pack
            </Button>
          </div>

          <div className="salon-toolbar">
            <Input
              label="Search team"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name, phone or email"
            />
            <div className="salon-toolbar-select">
              <label className="salon-sr-only" htmlFor="team-role-filter">Filter by role</label>
              <select
                id="team-role-filter"
                className="salon-select"
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value)}
              >
                <option>All</option>
                <option>Workspace owner</option>
                <option>Coordinator</option>
                <option>Stylist / Staff</option>
              </select>
            </div>
          </div>

          {error ? <div className="salon-error">{error}</div> : null}

          {loading ? (
            <div className="salon-skeleton-list">{[0, 1, 2].map((index) => <div key={index} className="salon-skeleton" />)}</div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon="groups"
              title="No team members yet"
              description="Add the first person who can work the salon. Use a one-time claim link or phone/PIN; no Google, Meta or Apple sign-in."
              actionText="Add member"
              onAction={openCreate}
            />
          ) : (
            <div className="salon-table-wrap">
              <table className="salon-table salon-table--team">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Contact</th>
                    <th scope="col">Permission</th>
                    <th scope="col">Chair &amp; skills</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((member) => {
                    const data = member.data ?? {};
                    return (
                      <tr key={member.id}>
                        <td>
                          <div className="salon-person">
                            <span className="salon-avatar" aria-hidden="true">{initials(data.name)}</span>
                            <span>
                              <span className="salon-list-title">{data.name || 'Unnamed team member'}</span>
                              {data.active === false ? <span className="salon-pill salon-pill--neutral">Inactive</span> : null}
                            </span>
                          </div>
                        </td>
                        <td>
                          <span>{data.phone || '—'}</span>
                          {data.email ? <span className="salon-muted">{data.email}</span> : null}
                        </td>
                        <td>
                          <span className="salon-pill salon-pill--neutral">{roleLabel(data.role)}</span>
                        </td>
                        <td>
                          <span>{data.chair_room_type || 'Any chair'} · {data.skills || 'General'}</span>
                          <span className="salon-muted">{data.work_days || 'Mon–Sat'} · {data.hours || '10:00–20:00'}</span>
                        </td>
                        <td>
                          <div className="salon-row-actions">
                            <Button size="sm" variant="secondary" onClick={() => openEdit(member)}>Edit</Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setShiftTargetStylistId(member.id);
                                setSubTab('shifts');
                              }}
                            >
                              Shifts
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => generateAndCopyClaim(member)}>
                              Claim link
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setActionMember(member)} aria-label={`Actions for ${data.name}`}>
                              <span className="material-symbols-outlined" aria-hidden="true">more_horiz</span>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {subTab === 'chairs' ? (
        chairs.length === 0 ? (
          <EmptyState
            icon="chair"
            title="No chairs or rooms yet"
            description="Create hair stations, bridal rooms or facial suites to enable chair-timeline scheduling and conflict checks."
            actionText="Add chair / room"
            onAction={() => { setEditingChair(null); setChairForm({ name: '', type: 'hair', capacity: 1, notes: '', active: true }); setChairModalOpen(true); }}
          />
        ) : (
          <div className="salon-table-wrap">
            <table className="salon-table">
              <thead>
                <tr>
                  <th scope="col">Chair / Room</th>
                  <th scope="col">Type</th>
                  <th scope="col">Capacity</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {chairs.map((chair) => (
                  <tr key={chair.id}>
                    <td><span className="salon-list-title">{chair.name}</span></td>
                    <td><span className="salon-pill salon-pill--neutral">{chair.type}</span></td>
                    <td className="font-mono">{chair.capacity}</td>
                    <td><span className={`salon-pill ${chair.active !== false ? 'salon-pill--active' : 'salon-pill--neutral'}`}>{chair.active !== false ? 'Active' : 'Inactive'}</span></td>
                    <td>
                      <div className="salon-row-actions">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEditingChair(chair);
                            setChairForm({ name: chair.name, type: chair.type || 'general', capacity: chair.capacity || 1, notes: chair.notes || '', active: chair.active !== false });
                            setChairModalOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => deleteChair(chair)}>Delete</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {subTab === 'shifts' ? (
        <div className="space-y-4">
          <section className="salon-card space-y-4">
            <div className="salon-card-heading">
              <div>
                <h2>Weekly working hours</h2>
                <p className="salon-muted">Slots outside these hours or during breaks are automatically blocked on the calendar.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Schedule target"
                  className="salon-select"
                  value={shiftTargetStylistId}
                  onChange={(e) => setShiftTargetStylistId(e.target.value)}
                >
                  <option value="">Default salon hours</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.data?.name || 'Stylist'}</option>
                  ))}
                </select>
                <Button size="sm" variant="secondary" onClick={copyMondayToWeekdays}>Copy Mon to weekdays</Button>
                <Button size="sm" onClick={saveWeeklyShifts} disabled={saving}>{saving ? 'Saving…' : 'Save weekly hours'}</Button>
              </div>
            </div>

            <div className="salon-table-wrap">
              <table className="salon-table">
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">Working</th>
                    <th scope="col">Start</th>
                    <th scope="col">End</th>
                    <th scope="col">Break start</th>
                    <th scope="col">Break end</th>
                  </tr>
                </thead>
                <tbody>
                  {weekRows.map((row) => (
                    <tr key={row.dayOfWeek}>
                      <td className="font-semibold">{row.label}</td>
                      <td>
                        <label className="salon-check">
                          <input
                            type="checkbox"
                            checked={!row.isOff}
                            onChange={(e) =>
                              setWeekRows((prev) =>
                                prev.map((r) => (r.dayOfWeek === row.dayOfWeek ? { ...r, isOff: !e.target.checked } : r)),
                              )
                            }
                          />
                          {row.isOff ? 'Day off' : 'Open'}
                        </label>
                      </td>
                      <td>
                        <input
                          type="time"
                          disabled={row.isOff}
                          value={row.startTime}
                          onChange={(e) =>
                            setWeekRows((prev) =>
                              prev.map((r) => (r.dayOfWeek === row.dayOfWeek ? { ...r, startTime: e.target.value } : r)),
                            )
                          }
                          className="salon-select"
                        />
                      </td>
                      <td>
                        <input
                          type="time"
                          disabled={row.isOff}
                          value={row.endTime}
                          onChange={(e) =>
                            setWeekRows((prev) =>
                              prev.map((r) => (r.dayOfWeek === row.dayOfWeek ? { ...r, endTime: e.target.value } : r)),
                            )
                          }
                          className="salon-select"
                        />
                      </td>
                      <td>
                        <input
                          type="time"
                          disabled={row.isOff}
                          value={row.breakStart}
                          onChange={(e) =>
                            setWeekRows((prev) =>
                              prev.map((r) => (r.dayOfWeek === row.dayOfWeek ? { ...r, breakStart: e.target.value } : r)),
                            )
                          }
                          className="salon-select"
                        />
                      </td>
                      <td>
                        <input
                          type="time"
                          disabled={row.isOff}
                          value={row.breakEnd}
                          onChange={(e) =>
                            setWeekRows((prev) =>
                              prev.map((r) => (r.dayOfWeek === row.dayOfWeek ? { ...r, breakEnd: e.target.value } : r)),
                            )
                          }
                          className="salon-select"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="salon-card space-y-3">
            <div className="salon-card-heading">
              <div>
                <h2>Temporary date override</h2>
                <p className="salon-muted">Override hours or mark a single date off (e.g., Eid, wedding event, extended hours).</p>
              </div>
            </div>
            <form onSubmit={saveDateOverride} className="grid gap-3 sm:grid-cols-5 items-end">
              <Input label="Date" type="date" value={overrideDate} onChange={(e) => setOverrideDate(e.target.value)} required />
              <Input label="Start" type="time" value={overrideStart} onChange={(e) => setOverrideStart(e.target.value)} disabled={overrideOff} />
              <Input label="End" type="time" value={overrideEnd} onChange={(e) => setOverrideEnd(e.target.value)} disabled={overrideOff} />
              <label className="salon-check pb-2">
                <input type="checkbox" checked={overrideOff} onChange={(e) => setOverrideOff(e.target.checked)} />
                Closed / day off
              </label>
              <Button type="submit" disabled={saving}>Add override</Button>
            </form>
            {overrides.length > 0 ? (
              <div className="salon-list">
                {overrides.map((ov) => (
                  <div key={ov.id} className="salon-list-row">
                    <span className="salon-list-time">{ov.overrideDate}</span>
                    <span className="salon-list-main">
                      <span className="salon-list-title">{ov.isOff ? 'Day off' : `${ov.startTime}–${ov.endTime}`}</span>
                      <span className="salon-list-sub">{stylistNameById(ov.stylistId)}</span>
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => deleteShift(ov.id)}>Remove</Button>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {subTab === 'time-off' ? (
        timeOff.length === 0 ? (
          <EmptyState
            icon="event_busy"
            title="No blocked time or time off"
            description="Block lunch breaks, personal time off or room maintenance. Blocked slots appear on the calendar and prevent conflicts."
            actionText="Add blocked time"
            onAction={() => setTimeOffOpen(true)}
          />
        ) : (
          <div className="salon-list">
            {timeOff.map((entry) => (
              <div key={entry.id} className="salon-card flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="salon-list-title">{entry.reason || 'Blocked time'}</span>
                  <p className="salon-muted">
                    {String(entry.startAt).slice(0, 16).replace('T', ' ')} → {String(entry.endAt).slice(0, 16).replace('T', ' ')}
                    {' · '}{stylistNameById(entry.stylistId)}
                    {entry.chairId ? ` · ${chairNameById(entry.chairId)}` : ''}
                    {entry.recurrence && entry.recurrence !== 'none' ? ` · Repeats ${entry.recurrence}` : ''}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => deleteTimeOff(entry.id)}>Remove</Button>
              </div>
            ))}
          </div>
        )
      ) : null}

      {/* Member Create/Edit Sheet */}
      <Sheet
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit team member' : 'Add team member'}
        description="Use a one-time claim link or phone/PIN. No Google, Meta or Apple sign-in."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="salon-team-form" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add member'}</Button>
          </>
        }
      >
        <form id="salon-team-form" onSubmit={saveMember} className="salon-form-grid">
          <Input label="Name *" value={form.name ?? ''} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
          <ClaySelect
            label="Permission role"
            value={roleSelect(form.role)}
            options={ROLE_OPTIONS.map((role) => ({ value: role, label: role }))}
            onChange={(value) => setForm((f) => ({ ...f, role: value }))}
          />
          <Input label="Phone / WhatsApp" value={form.phone ?? ''} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="03001234567" />
          <Input label="Email (optional)" type="email" value={form.email ?? ''} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
          <Input label="Skills / categories" value={form.skills ?? ''} onChange={(e) => setForm((f) => ({ ...f, skills: e.target.value }))} placeholder="Bridal, color, hair" />
          <Input label="Assigned chair / room" value={form.chair_room_type ?? ''} onChange={(e) => setForm((f) => ({ ...f, chair_room_type: e.target.value }))} placeholder={chairs[0]?.name || 'Chair 1'} />
          <Input label="Work days summary" value={form.work_days ?? ''} onChange={(e) => setForm((f) => ({ ...f, work_days: e.target.value }))} placeholder="Mon–Sat" />
          <Input label="Hours summary" value={form.hours ?? ''} onChange={(e) => setForm((f) => ({ ...f, hours: e.target.value }))} placeholder="10:00–20:00" />
          <label className="salon-check">
            <input type="checkbox" checked={form.active !== false} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
            Active / can access salon
          </label>
        </form>
      </Sheet>

      {/* Member Actions Sheet */}
      <Sheet
        isOpen={Boolean(actionMember)}
        onClose={() => setActionMember(null)}
        title="Member actions"
        description={actionMember ? `${actionMember.data?.name ?? 'Team member'} · ${roleLabel(actionMember.data?.role)}` : undefined}
        footer={<Button variant="secondary" onClick={() => setActionMember(null)}>Close</Button>}
      >
        {actionMember ? (
          <div className="salon-action-list">
            <Button onClick={() => { void generateAndCopyClaim(actionMember); setActionMember(null); }}>Generate &amp; copy claim link</Button>
            <Button variant="secondary" onClick={() => { openEdit(actionMember); setActionMember(null); }}>Edit member</Button>
            <Button variant="secondary" onClick={() => { setShiftTargetStylistId(actionMember.id); setSubTab('shifts'); setActionMember(null); }}>Manage shifts &amp; hours</Button>
            <Button variant="secondary" onClick={() => { setTimeOffForm((f) => ({ ...f, stylistId: actionMember.id })); setSubTab('time-off'); setTimeOffOpen(true); setActionMember(null); }}>Add time off</Button>
            <Button variant="secondary" onClick={() => { void toggleMemberActive(actionMember); setActionMember(null); }}>
              {actionMember.data?.active === false ? 'Activate member' : 'Deactivate member'}
            </Button>
            <Button variant="danger" onClick={() => { void removeMember(actionMember); setActionMember(null); }}>Remove member</Button>
          </div>
        ) : null}
      </Sheet>

      {/* Chair Create/Edit Sheet */}
      <Sheet
        isOpen={chairModalOpen}
        onClose={() => setChairModalOpen(false)}
        title={editingChair ? 'Edit chair / room' : 'Add chair / room'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setChairModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="salon-chair-form" disabled={saving}>{saving ? 'Saving…' : 'Save chair'}</Button>
          </>
        }
      >
        <form id="salon-chair-form" onSubmit={saveChair} className="salon-form-grid">
          <Input label="Chair / room name *" value={chairForm.name} onChange={(e) => setChairForm((f) => ({ ...f, name: e.target.value }))} placeholder="Bridal Room 1" required />
          <ClaySelect
            label="Type"
            value={chairForm.type}
            options={CHAIR_TYPES.map((t) => ({ value: t, label: t.charAt(0).toUpperCase() + t.slice(1) }))}
            onChange={(val) => setChairForm((f) => ({ ...f, type: val }))}
          />
          <Input label="Capacity" type="number" value={chairForm.capacity} onChange={(e) => setChairForm((f) => ({ ...f, capacity: Math.max(1, Number(e.target.value)) }))} />
          <Input label="Notes" value={chairForm.notes} onChange={(e) => setChairForm((f) => ({ ...f, notes: e.target.value }))} />
          <label className="salon-check">
            <input type="checkbox" checked={chairForm.active} onChange={(e) => setChairForm((f) => ({ ...f, active: e.target.checked }))} />
            Active
          </label>
        </form>
      </Sheet>

      {/* Time Off / Blocked Time Sheet */}
      <Sheet
        isOpen={timeOffOpen}
        onClose={() => setTimeOffOpen(false)}
        title="Add blocked time / time off"
        description="Removes calendar availability for the chosen stylist, chair, or entire salon."
        footer={
          <>
            <Button variant="secondary" onClick={() => setTimeOffOpen(false)}>Cancel</Button>
            <Button type="submit" form="salon-timeoff-form" disabled={saving}>{saving ? 'Saving…' : 'Block time'}</Button>
          </>
        }
      >
        <form id="salon-timeoff-form" onSubmit={saveTimeOff} className="salon-form-grid">
          <label className="block text-sm font-medium">
            Stylist (optional)
            <select className="salon-select mt-1 w-full" value={timeOffForm.stylistId} onChange={(e) => setTimeOffForm((f) => ({ ...f, stylistId: e.target.value }))}>
              <option value="">Entire salon</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.data?.name || 'Stylist'}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Chair / room (optional)
            <select className="salon-select mt-1 w-full" value={timeOffForm.chairId} onChange={(e) => setTimeOffForm((f) => ({ ...f, chairId: e.target.value }))}>
              <option value="">Any chair</option>
              {chairs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <Input label="Date *" type="date" value={timeOffForm.date} onChange={(e) => setTimeOffForm((f) => ({ ...f, date: e.target.value }))} required />
          <ClaySelect
            label="Recurrence"
            value={timeOffForm.recurrence}
            options={[
              { value: 'none', label: 'One-off' },
              { value: 'weekly', label: 'Weekly' },
              { value: 'daily', label: 'Daily' },
            ]}
            onChange={(val) => setTimeOffForm((f) => ({ ...f, recurrence: val }))}
          />
          <Input label="Start time *" type="time" value={timeOffForm.startTime} onChange={(e) => setTimeOffForm((f) => ({ ...f, startTime: e.target.value }))} required />
          <Input label="End time *" type="time" value={timeOffForm.endTime} onChange={(e) => setTimeOffForm((f) => ({ ...f, endTime: e.target.value }))} required />
          <Input label="Reason" value={timeOffForm.reason} onChange={(e) => setTimeOffForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Lunch break, leave, maintenance" />
        </form>
      </Sheet>
    </div>
  );
}
