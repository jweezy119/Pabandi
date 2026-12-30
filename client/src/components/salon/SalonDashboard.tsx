import { useMemo } from 'react';
import { Button, EmptyState } from '../primitives';
import { formatSalonMoney, type SalonCurrency } from '../../utils/salonCurrency';

type Appointment = any;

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

function startOfDay(value: string) {
  return new Date(`${value}T00:00:00`);
}

function addDays(value: string, days: number) {
  const date = startOfDay(value);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function monthKey(value: string) {
  return value.slice(0, 7);
}


function statusPill(status: string) {
  return (
    <span className={`salon-pill salon-pill--status ${statusClass(status)}`}>
      {status}
    </span>
  );
}

function categoryPill(service: string, bridal = false) {
  const category = bridal
    ? { label: 'Bridal', background: '#FDE7EF', color: '#8A2346', border: '#F3B9CD' }
    : categoryForService(service);
  return (
    <span
      className="salon-category-pill"
      style={{ background: category.background, borderColor: category.border, color: category.color }}
    >
      <span className="salon-category-dot" style={{ background: category.color }} aria-hidden="true" />
      {category.label}
    </span>
  );
}

function depositBadge(appointment: Appointment) {
  const status = String(appointment.depositStatus ?? '');
  if (status === 'Paid' || status === 'Confirmed' || appointment.deposit_paid) {
    return <span className="salon-deposit-badge salon-deposit-badge--paid">Paid</span>;
  }
  if (status === 'Cash at Salon') {
    return <span className="salon-deposit-badge">Cash at salon</span>;
  }
  return <span className="salon-deposit-badge salon-deposit-badge--pending">Protected deposit</span>;
}

function StatCard({ label, value, note, children }: { label: string; value: string; note?: string; children?: React.ReactNode }) {
  return (
    <section className="salon-card salon-stat">
      <div className="salon-card-heading">
        <h2>{label}</h2>
        {note ? <span className="salon-muted">{note}</span> : null}
      </div>
      <p className="salon-stat-value">{value}</p>
      {children}
    </section>
  );
}

export default function SalonDashboard({
  appointments,
  stylists,
  dashboard,
  bridal,
  waitlist,
  advanced,
  currency = 'PKR',
  onOpenAppointment,
  onAdd,
  onNavigate,
}: {
  appointments: Appointment[];
  stylists: any[];
  dashboard: any;
  bridal: any[];
  waitlist: any[];
  advanced: boolean;
  currency?: SalonCurrency;
  onOpenAppointment: (appointment: Appointment) => void;
  onAdd: (prefill?: Record<string, string>) => void;
  onNavigate?: (view: any) => void;
}) {
  const formatMoney = (value: number) => formatSalonMoney(value, currency);
  const today = new Date().toISOString().slice(0, 10);
  const last7Start = addDays(today, -6);
  const next7End = addDays(today, 7);

  const last7 = useMemo(
    () => appointments.filter((appointment) => appointment.dateKey >= last7Start && appointment.dateKey <= today),
    [appointments, last7Start, today],
  );
  const next7 = useMemo(
    () => appointments.filter((appointment) => appointment.dateKey >= today && appointment.dateKey <= next7End),
    [appointments, today, next7End],
  );
  const upcoming = useMemo(
    () => [...next7].sort((a, b) => String(a.start_time ?? '00:00').localeCompare(String(b.start_time ?? '00:00'))),
    [next7],
  );
  const activity = useMemo(
    () => [...appointments].sort((a, b) => String(b.dateKey ?? '').localeCompare(String(a.dateKey ?? '')) || String(b.start_time ?? '').localeCompare(String(a.start_time ?? ''))),
    [appointments],
  );

  const last7Revenue = last7
    .filter((appointment) => !['Cancelled', 'No-Show'].includes(appointment.status))
    .reduce((sum, appointment) => sum + Number(appointment.depositAmount ?? 0), 0);
  const pendingDeposits = last7.filter((appointment) => ['Pending', 'DEPOSIT_PENDING'].includes(String(appointment.depositStatus))).length;
  const paidDeposits = last7.filter((appointment) => ['Paid', 'Confirmed'].includes(String(appointment.depositStatus)) || appointment.deposit_paid).length;

  const daily = useMemo(() => {
    const map = new Map<string, number>();
    for (let index = 0; index < 7; index += 1) {
      const day = addDays(today, index - 6);
      map.set(day, 0);
    }
    for (const appointment of last7) {
      if (['Cancelled', 'No-Show'].includes(appointment.status)) continue;
      map.set(appointment.dateKey, (map.get(appointment.dateKey) ?? 0) + Number(appointment.depositAmount ?? 0));
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [last7, today]);

  const maxDaily = Math.max(1, ...daily.map(([, value]) => value));

  const topServices = useMemo(() => {
    const thisMonth = monthKey(today);
    const lastMonth = monthKey(addDays(today, -30));
    const map = new Map<string, { thisMonth: number; lastMonth: number; count: number }>();
    for (const appointment of appointments) {
      const key = String(appointment.data?.service ?? appointment.data?.service ?? 'Service');
      const entry = map.get(key) ?? { thisMonth: 0, lastMonth: 0, count: 0 };
      if (monthKey(appointment.dateKey) === thisMonth) entry.thisMonth += Number(appointment.depositAmount ?? 0);
      if (monthKey(appointment.dateKey) === lastMonth) entry.lastMonth += Number(appointment.depositAmount ?? 0);
      entry.count += 1;
      map.set(key, entry);
    }
    return Array.from(map.entries())
      .map(([service, values]) => ({ service, ...values }))
      .sort((a, b) => b.thisMonth - a.thisMonth)
      .slice(0, 6);
  }, [appointments, today]);

  const topTeam = useMemo(() => {
    const thisMonth = monthKey(today);
    const lastMonth = monthKey(addDays(today, -30));
    const map = new Map<string, { thisMonth: number; lastMonth: number; count: number }>();
    for (const appointment of appointments) {
      const stylist = String(appointment.data?.stylist ?? appointment.data?.chair ?? 'Unassigned');
      const entry = map.get(stylist) ?? { thisMonth: 0, lastMonth: 0, count: 0 };
      if (monthKey(appointment.dateKey) === thisMonth) entry.thisMonth += Number(appointment.depositAmount ?? 0);
      if (monthKey(appointment.dateKey) === lastMonth) entry.lastMonth += Number(appointment.depositAmount ?? 0);
      entry.count += 1;
      map.set(stylist, entry);
    }
    return Array.from(map.entries())
      .map(([name, values]) => ({ name, ...values }))
      .sort((a, b) => b.thisMonth - a.thisMonth)
      .slice(0, 5);
  }, [appointments, today]);

  const topTeamMember = topTeam[0];
  const activeStylists = stylists.filter((stylist) => stylist.active !== false);
  const bridalPipeline = bridal.filter((deal) => !['Completed', 'Event Day'].includes(deal.stage)).length;
  const waitlistCount = waitlist.filter((entry) => entry.status === 'Waiting').length;

  return (
    <div className="salon-dashboard">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Salon &amp; Beauty</p>
          <h1 className="salon-display">Today / Chair Board</h1>
          <p className="salon-subhead">
            Today’s studio · Protected deposits, chair time and the next guest in one calm view.
          </p>
        </div>
        <div className="salon-dashboard__actions">
          <Button variant="secondary" onClick={() => onNavigate?.('calendar')}>View chair board</Button>
          {pendingDeposits > 0 ? (
            <Button variant="secondary" onClick={() => onNavigate?.('deposits')}>Review deposits ({pendingDeposits})</Button>
          ) : null}
          <Button onClick={() => onAdd()}>+ New booking</Button>
        </div>
      </div>

      <div className="salon-kpis">
        <StatCard label="Protected deposits · 7 days" value={formatMoney(last7Revenue)} note={`${last7.length} appointments`}>
          <div className="salon-bars" aria-label="Protected deposits by day for the last seven days">
            {daily.map(([day, value]) => (
              <div key={day} className="salon-bar-col">
                <span
                  className="salon-bar"
                  style={{ height: `${Math.max(4, (value / maxDaily) * 100)}%` }}
                  title={`${day}: ${formatMoney(value)}`}
                />
                <span className="salon-bar-label">{day.slice(8)}</span>
              </div>
            ))}
          </div>
        </StatCard>
        <StatCard label="Pending deposits" value={String(pendingDeposits)} note={`${paidDeposits} paid`}>
          <div className="salon-mini-list">
            <span>Last 7 days</span>
            <span>{next7.length} upcoming</span>
          </div>
        </StatCard>
        <StatCard label="Chair utilization" value={`${dashboard?.chairUtilization ?? 0}%`} note={`${activeStylists.length} active stylists/chairs`} />
        <StatCard label="Bridal pipeline" value={String(bridalPipeline)} note={`${formatMoney(dashboard?.bridalPipelineValue ?? 0)} in open deals`} />
        {advanced ? (
          <StatCard label="No-Show Shield" value={`${dashboard?.noShowShield ?? 0}%`} note="Deposit and confirmation risk" />
        ) : null}
      </div>

      <div className="salon-grid salon-grid--2">
        <section className="salon-card">
          <div className="salon-card-heading">
            <div>
              <h2>Upcoming appointments</h2>
              <p className="salon-muted">Next 7 days · tap for details</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => onAdd()}>Add</Button>
          </div>
          {upcoming.length === 0 ? (
            <div className="salon-empty">
              <p className="salon-empty-title">Your schedule is empty — make some appointments.</p>
              <p className="salon-muted">Add a booking and the protected deposit can be shared by WhatsApp.</p>
              <Button size="sm" onClick={() => onAdd()}>+ New booking</Button>
            </div>
          ) : (
            <div className="salon-list">
              {upcoming.slice(0, 8).map((appointment) => (
                <button key={appointment.id} type="button" className="salon-list-row" aria-label={`Open details for ${appointment.data?.guest_name || 'Guest'}`} onClick={() => onOpenAppointment(appointment)}>
                  <span className="salon-list-time">{appointment.start_time || '—'}</span>
                  <span className="salon-list-main">
                    <span className="salon-list-title">{appointment.data?.guest_name || 'Guest'}</span>
                    <span className="salon-list-sub">
                      {appointment.data?.service || 'Service'} · {appointment.data?.stylist || 'TBD stylist'}
                    </span>
                  </span>
                  <span className="salon-list-right">
                    {categoryPill(appointment.data?.service, appointment.bridal)}
                    {depositBadge(appointment)}
                  </span>
                  {statusPill(appointment.status)}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="salon-card">
          <div className="salon-card-heading">
            <div>
              <h2>Appointments activity</h2>
              <p className="salon-muted">Recent bookings and status changes</p>
            </div>
            <span className="salon-pill salon-pill--neutral">{activity.length} total</span>
          </div>
          {activity.length === 0 ? (
            <EmptyState
              icon="event_note"
              title="No appointments yet"
              description="When a booking is added, it will appear here with its guest, service, stylist and status."
            />
          ) : (
            <div className="salon-list">
              {activity.slice(0, 8).map((appointment) => (
                <button key={appointment.id} type="button" className="salon-list-row" aria-label={`Open details for ${appointment.data?.guest_name || 'Guest'}`} onClick={() => onOpenAppointment(appointment)}>
                  <span className="salon-list-time">{appointment.dateKey || '—'}</span>
                  <span className="salon-list-main">
                    <span className="salon-list-title">{appointment.data?.guest_name || 'Guest'} · {appointment.data?.service || 'Service'}</span>
                    <span className="salon-list-sub">{appointment.data?.stylist || 'TBD stylist'} · {appointment.start_time || '—'}</span>
                  </span>
                  {statusPill(appointment.status)}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="salon-card">
          <div className="salon-card-heading">
            <div>
              <h2>Top services</h2>
              <p className="salon-muted">This month vs last month · {currency}</p>
            </div>
          </div>
          {topServices.length === 0 ? (
            <p className="salon-muted salon-empty-inline">No completed services yet.</p>
          ) : (
            <div className="salon-table-wrap">
              <table className="salon-table">
                <thead>
                  <tr><th scope="col">Service</th><th scope="col">This month</th><th scope="col">Last month</th></tr>
                </thead>
                <tbody>
                  {topServices.map((row) => (
                    <tr key={row.service}>
                      <td>{row.service}</td>
                      <td>{formatMoney(row.thisMonth)}</td>
                      <td>{formatMoney(row.lastMonth)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="salon-card">
          <div className="salon-card-heading">
            <div>
              <h2>Top team member</h2>
              <p className="salon-muted">This month vs last month · {currency}</p>
            </div>
            {topTeamMember ? <span className="salon-pill salon-pill--neutral">{topTeamMember.count} bookings</span> : null}
          </div>
          {topTeamMember ? (
            <div className="salon-team-top">
              <div className="salon-avatar salon-avatar--lg" aria-hidden="true">
                {topTeamMember.name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <p className="salon-list-title">{topTeamMember.name}</p>
                <p className="salon-muted">
                  {formatMoney(topTeamMember.thisMonth)} this month · {formatMoney(topTeamMember.lastMonth)} last month
                </p>
              </div>
            </div>
          ) : (
            <p className="salon-muted salon-empty-inline">Add appointments to see stylist performance.</p>
          )}
          <div className="salon-mini-list salon-mini-list--bordered">
            <span>Bridal pipeline</span>
            <span>{bridalPipeline} open</span>
            <span>Waitlist</span>
            <span>{waitlistCount} waiting</span>
          </div>
        </section>
      </div>

      <div className="salon-quiet-strip">
        <span>
          {currency === 'USD'
            ? 'Protected Deposits · Square Card & Apple Pay · Instant slot confirmation'
            : 'Protected Deposits · Verified receipts · Pabandi never holds or fronts PKR'}
        </span>
        <div className="salon-quiet-actions">
          <button type="button" className="underline" onClick={() => onNavigate?.('deposits')}>Deposit queue</button>
          {advanced ? (
            <button type="button" className="underline" onClick={() => onNavigate?.('trust')}>Trust Passport</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}