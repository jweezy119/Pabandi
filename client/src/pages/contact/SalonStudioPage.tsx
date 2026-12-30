import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '../../hooks/useTheme';
import { useBusinessSettings } from '../../hooks/useBusinessSettings';
import { apiClient } from '../../services/api';
import { Button, EmptyState, Sheet, Input } from '../../components/primitives';
import { BusinessSwitcher } from '../../components/BusinessSwitcher';
import InstallPrompt from '../../components/InstallPrompt';
import SalonPillDock from '../../components/salon/SalonPillDock';
import SalonDashboard from '../../components/salon/SalonDashboard';
import SalonCalendar from '../../components/salon/SalonCalendar';
import SalonAddOnsPage from '../../components/salon/SalonAddOnsPage';
import SalonTeamPage from '../../components/salon/SalonTeamPage';
import SalonRecordsPage from '../../components/salon/SalonRecordsPage';
import SalonAppointmentSheet from '../../components/salon/SalonAppointmentSheet';
import { WhatsAppTemplateLibrary } from '../../components/WhatsAppTemplateLibrary';
import { getWaTemplates, type WaTemplate } from './whatsappTemplates';
import '../../components/salon/SalonStudio.css';
import {
  salonModulesFromCustomFields,
  withSalonModules,
  type SalonModuleId,
  type SalonView,
} from '../../components/salon/salonModules';

const today = () => new Date().toISOString().slice(0, 10);

const addDays = (value: string, days: number) => {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const makeRef = () => `SL${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

const formatPkr = (value: number) => `PKR ${Number(value || 0).toLocaleString('en-PK')}`;

const emptyForm = () => ({
  guest_name: '',
  guest_phone: '',
  service: '',
  stylist: '',
  chair: '',
  start_at: today(),
  start_time: '10:00',
  end_at: '',
  end_time: '',
  deposit_amount: '0',
  payment_mode: 'Cash at Salon',
  deposit_mode: 'Online Protected Deposit',
  bridal_priority: false,
  ref_code: makeRef(),
});

const emptyOptional = () => ({
  preferred_stylist: '',
  color_formula: '',
  allergies: '',
  bridal_trial_date: '',
  notes: '',
  rebook_cadence: '',
});

const readStorage = (key: string, fallback: string) => {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

export default function SalonStudioPage() {
  const { theme, toggleTheme } = useTheme();
  const { settings, setSettings } = useBusinessSettings();
  const isLight = theme === 'light';

  const [view, setView] = useState<SalonView>('dashboard');
  const [calendarView, setCalendarView] = useState<'day' | '3day' | 'week' | 'month'>('week');
  const [date, setDate] = useState(today());
  const [simpleMode, setSimpleMode] = useState(() => readStorage('pbn-salon-simple', 'true') !== 'false');
  const [dockMode, setDockMode] = useState<'pill' | 'sidebar'>(() => readStorage('pbn-salon-dock-mode', 'pill') === 'sidebar' ? 'sidebar' : 'pill');
  const [modules, setModules] = useState<string[]>(() => salonModulesFromCustomFields(settings.customFields));

  const [objects, setObjects] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [stylists, setStylists] = useState<any[]>([]);
  const [dashboard, setDashboard] = useState<any>(null);
  const [bridal, setBridal] = useState<any[]>([]);
  const [waitlist, setWaitlist] = useState<any[]>([]);
  const [team, setTeam] = useState<any[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [profileForm, setProfileForm] = useState<any>({});
  const [templates, setTemplates] = useState<WaTemplate[]>(() => getWaTemplates({}));
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [applyOpen, setApplyOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState<any>(null);
  const [form, setForm] = useState(emptyForm);
  const [optional, setOptional] = useState(emptyOptional);
  const [moreDetailsOpen, setMoreDetailsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const appointmentObject = useMemo(() => objects.find((object) => object.pluralName === 'Appointments'), [objects]);
  const applied = objects.length > 0;
  const advanced = !simpleMode;

  const loadCalendar = async () => {
    const start = addDays(today(), -30);
    const end = addDays(today(), 90);
    const [calendarRes, dashboardRes, profileRes, bridalRes, waitlistRes] = await Promise.all([
      apiClient.get('/salon/calendar', { params: { start, end } }),
      apiClient.get('/salon/dashboard'),
      apiClient.get('/salon/profile'),
      apiClient.get('/salon/bridal'),
      apiClient.get('/salon/waitlist'),
    ]);
    const dataOf = (response: any) => response?.data?.data ?? response?.data ?? {};
    setAppointments(dataOf(calendarRes)?.appointments ?? []);
    setStylists(dataOf(calendarRes)?.stylists ?? []);
    setDashboard(dataOf(dashboardRes));
    const loadedProfile = dataOf(profileRes)?.profile ?? {};
    setProfileForm(loadedProfile);
    setTemplates(getWaTemplates(loadedProfile));
    setBridal(dataOf(bridalRes)?.deals ?? []);
    setWaitlist(dataOf(waitlistRes)?.entries ?? []);
  };

  const saveTemplates = async (next: WaTemplate[]) => {
    setTemplates(next);
    try {
      const response = await apiClient.put('/salon/profile', { profile: { ...profileForm, whatsappTemplates: next } });
      const saved = response.data?.data?.profile ?? { ...profileForm, whatsappTemplates: next };
      setProfileForm(saved);
      setMessage('WhatsApp templates saved.');
      await loadCalendar();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not save WhatsApp templates.');
    }
  };

  const loadTeam = async () => {
    setTeamLoading(true);
    setTeamError('');
    try {
      const response = await apiClient.get('/salon/crud/stylists');
      setTeam(response.data?.data?.records ?? []);
    } catch (err: any) {
      setTeam([]);
      setTeamError(err?.response?.data?.error ?? 'Could not load team members.');
    } finally {
      setTeamLoading(false);
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const [objectsRes] = await Promise.all([apiClient.get('/salon/objects')]);
      setObjects(dataOf(objectsRes)?.objects ?? []);
      await loadCalendar();
      await loadTeam();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not load the salon studio.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setModules(salonModulesFromCustomFields(settings.customFields));
  }, [settings.customFields]);

  function dataOf(response: any) {
    return response?.data?.data ?? response?.data ?? {};
  }

  function toggleModule(id: SalonModuleId) {
    const enabled = modules.includes(id);
    const next = enabled ? modules.filter((module) => module !== id) : [...modules, id];
    setModules(next);
    setSettings({ ...settings, customFields: withSalonModules(settings.customFields, next) });
    setMessage(`${id} ${enabled ? 'disabled' : 'enabled'}. The dock updates immediately.`);
  }

  function toggleSimpleMode() {
    setSimpleMode((current) => {
      const next = !current;
      try {
        window.localStorage.setItem('pbn-salon-simple', next ? 'true' : 'false');
      } catch {
        // The session still works if storage is blocked.
      }
      return next;
    });
  }

  function toggleDockMode() {
    setDockMode((current) => {
      const next = current === 'pill' ? 'sidebar' : 'pill';
      try {
        window.localStorage.setItem('pbn-salon-dock-mode', next);
      } catch {
        // Ignore storage failures; the current mode still works.
      }
      return next;
    });
  }

  function openCreate(prefill?: Record<string, string>) {
    setForm((current) => ({
      ...emptyForm(),
      ...(prefill ?? {}),
      start_at: prefill?.start_at ?? current.start_at ?? today(),
      start_time: prefill?.start_time ?? current.start_time ?? '10:00',
      stylist: prefill?.stylist ?? current.stylist ?? '',
      chair: prefill?.chair ?? current.chair ?? '',
    }));
    setOptional(emptyOptional());
    setMoreDetailsOpen(false);
    setCreateOpen(true);
  }

  async function createAppointment() {
    if (!appointmentObject) return;
    setSaving(true);
    try {
      const payload = {
        guest_name: form.guest_name.trim(),
        guest_phone: form.guest_phone.trim(),
        service: form.service.trim(),
        stylist: form.stylist.trim(),
        chair: form.chair.trim(),
        start_at: form.start_at,
        start_time: form.start_time,
        end_at: form.end_at || form.start_at,
        end_time: form.end_time || form.start_time,
        status: 'Deposit Pending',
        deposit_mode: form.deposit_mode,
        deposit_status: form.deposit_mode === 'Cash at Salon' ? 'CASH_AT_SALON' : 'DEPOSIT_PENDING',
        payment_mode: form.payment_mode,
        deposit_amount: form.deposit_mode === 'Cash at Salon' ? 0 : Number(form.deposit_amount) || 0,
        deposit_paid: false,
        preferred_stylist: optional.preferred_stylist.trim(),
        color_formula: optional.color_formula.trim(),
        allergies: optional.allergies.trim(),
        bridal_trial_date: optional.bridal_trial_date,
        notes: optional.notes.trim(),
        rebook_cadence: optional.rebook_cadence.trim(),
        bridal_priority: Boolean(form.bridal_priority),
        ref_code: form.ref_code || makeRef(),
        recovery_status: 'Not applicable',
      };
      await apiClient.post(`/crm/builder/objects/${appointmentObject.id}/records`, { data: payload });
      setCreateOpen(false);
      setMessage('Appointment added. Send the WhatsApp link to lock the deposit.');
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not add the appointment.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCalendarAction(action: string) {
    // Calendar-level actions. Route the real scheduling/team surfaces so the
    // Actions menu is live instead of a "next salon update" stub.
    if (action === 'view-team-member') {
      setView('team');
      setMessage('Opening the Team workspace.');
      return;
    }
    if (action === 'edit-shift' || action === 'add-time-off') {
      setView('team');
      setMessage('Shifts and time-off are managed in the Team workspace.');
      return;
    }
    setMessage('That action is not available yet.');
  }

  async function runAction(action: string, appointment: any) {
    try {
      const response = await apiClient.post(`/salon/appointments/${appointment.id}/action`, { action });
      setDetailsOpen(null);
      if (action === 'cancel') {
        const data = response.data?.data?.data ?? response.data?.data ?? {};
        const link = data.recovery_link ?? data.recoveryLink ?? '';
        setMessage(link ? `Slot released. Recover it: ${link}` : 'Slot released. Use the waitlist to recover it.');
      } else {
        setMessage('Appointment updated.');
      }
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'That action is not available for this role.');
    }
  }

  async function applySuite() {
    try {
      const response = await apiClient.post('/crm/builder/templates/builtin:salon-suite/use');
      const data = response.data?.data ?? {};
      setMessage(`Salon & Beauty suite applied: ${data.objects?.length ?? 7} objects${data.idempotent ? ' (already applied)' : ''}.`);
      setApplyOpen(false);
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not apply the Salon & Beauty suite.');
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await apiClient.put('/salon/profile', { profile: profileForm });
      const saved = response.data?.data?.profile ?? profileForm;
      setProfileForm(saved);
      setMessage('Salon settings saved.');
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not save salon settings.');
    } finally {
      setSaving(false);
    }
  }

  function renderView() {
    if (loading) {
      return (
        <div className="salon-skeleton-list">
          {[0, 1, 2].map((index) => <div key={index} className="salon-skeleton" />)}
        </div>
      );
    }

    if (!applied) {
      return (
        <EmptyState
          icon="💇"
          title="Salon & Beauty suite not applied"
          description="Apply the seven-object blueprint once. It is idempotent, so re-running it will not duplicate Guests, Service Menu, Appointments, Stylists & Chairs, Bridal & Events, Waitlist or Reminders."
          actionText="Apply the suite"
          onAction={applySuite}
        />
      );
    }

    switch (view) {
      case 'calendar':
        return (
          <SalonCalendar
            appointments={appointments}
            stylists={stylists}
            date={date}
            view={calendarView}
            onDateChange={setDate}
            onViewChange={setCalendarView}
            onOpen={setDetailsOpen}
            onAdd={openCreate}
            onAction={handleCalendarAction}
          />
        );
      case 'today':
        return (
          <SalonCalendar
            appointments={appointments}
            stylists={stylists}
            date={date}
            view="day"
            onDateChange={setDate}
            onViewChange={setCalendarView}
            onOpen={setDetailsOpen}
            onAdd={openCreate}
            onAction={handleCalendarAction}
          />
        );
      case 'addons':
        return <SalonAddOnsPage modules={modules} onToggle={toggleModule} />;
      case 'team':
        return (
          <SalonTeamPage
            members={team}
            loading={teamLoading}
            error={teamError}
            onRefresh={loadTeam}
            onMessage={setMessage}
          />
        );
      case 'guests':
      case 'reminders':
        return <SalonRecordsPage kind={view} />;
      case 'bridal':
        return (
          <div className="salon-panel-grid">
            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>Bridal &amp; events</h2>
                  <p className="salon-muted">Inquiry, trial, advance deposit, confirmed, event day, completed.</p>
                </div>
                <span className="salon-pill salon-pill--neutral">{bridal.length} deals</span>
              </div>
              {bridal.length === 0 ? (
                <EmptyState icon="favorite" title="No bridal or event deals" description="Log a bridal trial or event inquiry; the pipeline tracks the full journey." />
              ) : (
                <div className="salon-list">
                  {bridal.map((deal) => (
                    <div key={deal.id} className="salon-list-row">
                      <span className="salon-list-time">{deal.eventDate ?? 'Date TBD'}</span>
                      <span className="salon-list-main">
                        <span className="salon-list-title">{deal.data?.guest_name || 'Bridal guest'}</span>
                        <span className="salon-list-sub">{deal.data?.package_items || 'Package TBD'} · {deal.stage}</span>
                      </span>
                      <span className="salon-pill salon-pill--neutral">{formatPkr(deal.totalPkr)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>Waitlist</h2>
                  <p className="salon-muted">Waiting guests and last-minute openings</p>
                </div>
                <span className="salon-pill salon-pill--neutral">{waitlist.filter((entry) => entry.status === 'Waiting').length} waiting</span>
              </div>
              {waitlist.length === 0 ? (
                <EmptyState icon="pending" title="Waitlist is empty" description="When an appointment is cancelled, release the slot and offer it to the first waiting guest." />
              ) : (
                <div className="salon-list">
                  {waitlist.map((entry) => (
                    <div key={entry.id} className="salon-list-row">
                      <span className="salon-list-time">{entry.preferredWindow ?? 'Window TBD'}</span>
                      <span className="salon-list-main">
                        <span className="salon-list-title">{entry.data?.guest_name || 'Waitlist guest'}</span>
                        <span className="salon-list-sub">{entry.data?.desired_service || 'Service TBD'} · {entry.data?.desired_stylist || 'Any stylist'}</span>
                      </span>
                      <span className={`salon-pill ${entry.status === 'Claimed' ? 'salon-pill--active' : 'salon-pill--neutral'}`}>{entry.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        );
      case 'monetization':
        return (
          <div className="salon-panel-grid">
            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>Pabandi Billing &amp; protected deposits</h2>
                  <p className="salon-muted">Pilot usage, fees and merchant collection details.</p>
                </div>
                <span className="salon-pill salon-pill--neutral">{profileForm.plan ?? 'FREE_TRIAL'}</span>
              </div>
              <div className="salon-mini-list salon-mini-list--bordered">
                <span>Free pilot used</span>
                <span>{profileForm.pilotBookingsUsed ?? 0} / {profileForm.freePilotLimit ?? 3}</span>
                <span>Per-booking fee</span>
                <span>PKR {Number(profileForm.perBookingFeePKR ?? 0).toLocaleString('en-PK')}</span>
                <span>Monthly fee</span>
                <span>PKR {Number(profileForm.monthlyFeePKR ?? 0).toLocaleString('en-PK')}</span>
                <span>Prepaid credits</span>
                <span>{profileForm.prepaidCredits ?? 0}</span>
              </div>
              <Button variant="secondary" onClick={() => setView('settings')}>Open billing settings</Button>
            </section>
            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>Merchant payout</h2>
                  <p className="salon-muted">Raast, IBAN, JazzCash and EasyPaisa for direct-to-merchant deposits.</p>
                </div>
              </div>
              <div className="salon-mini-list">
                <span>Raast</span>
                <span>{profileForm.merchantDeposit?.raastId || '—'}</span>
                <span>IBAN</span>
                <span>{profileForm.merchantDeposit?.iban || '—'}</span>
                <span>JazzCash</span>
                <span>{profileForm.merchantDeposit?.jazzCash || '—'}</span>
                <span>EasyPaisa</span>
                <span>{profileForm.merchantDeposit?.easyPaisa || '—'}</span>
              </div>
              <Button variant="secondary" onClick={() => setView('settings')}>Edit payout details</Button>
            </section>
            <div className="salon-quiet-strip">
              <span>Pabandi never holds or fronts PKR. The guest pays the merchant directly.</span>
            </div>
            <WhatsAppTemplateLibrary
              templates={templates}
              onDraftChange={setTemplates}
              onSave={saveTemplates}
              message={message}
            />
          </div>
        );
      case 'settings':
        return (
          <form onSubmit={saveProfile} className="salon-settings">
            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>Salon profile &amp; payout</h2>
                  <p className="salon-muted">These details are used for protected-deposit receipts and merchant payouts.</p>
                </div>
                <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</Button>
              </div>
              <div className="salon-form-grid">
                <Input label="Plan" value={profileForm.plan ?? 'FREE_TRIAL'} onChange={(event) => setProfileForm((current: any) => ({ ...current, plan: event.target.value }))} />
                <Input label="Billing status" value={profileForm.billingStatus ?? 'PILOT'} onChange={(event) => setProfileForm((current: any) => ({ ...current, billingStatus: event.target.value }))} />
                <Input label="Merchant Raast ID" value={profileForm.merchantDeposit?.raastId ?? ''} onChange={(event) => setProfileForm((current: any) => ({ ...current, merchantDeposit: { ...(current.merchantDeposit ?? {}), raastId: event.target.value } }))} />
                <Input label="Merchant IBAN" value={profileForm.merchantDeposit?.iban ?? ''} onChange={(event) => setProfileForm((current: any) => ({ ...current, merchantDeposit: { ...(current.merchantDeposit ?? {}), iban: event.target.value } }))} />
                <Input label="Merchant JazzCash" value={profileForm.merchantDeposit?.jazzCash ?? ''} onChange={(event) => setProfileForm((current: any) => ({ ...current, merchantDeposit: { ...(current.merchantDeposit ?? {}), jazzCash: event.target.value } }))} />
                <Input label="Merchant EasyPaisa" value={profileForm.merchantDeposit?.easyPaisa ?? ''} onChange={(event) => setProfileForm((current: any) => ({ ...current, merchantDeposit: { ...(current.merchantDeposit ?? {}), easyPaisa: event.target.value } }))} />
                <Input label="Merchant account title" value={profileForm.merchantDeposit?.accountTitle ?? ''} onChange={(event) => setProfileForm((current: any) => ({ ...current, merchantDeposit: { ...(current.merchantDeposit ?? {}), accountTitle: event.target.value } }))} />
                <Input label="Free pilot limit" type="number" value={profileForm.freePilotLimit ?? 3} onChange={(event) => setProfileForm((current: any) => ({ ...current, freePilotLimit: Number(event.target.value) }))} />
                <Input label="Pilot bookings used" type="number" value={profileForm.pilotBookingsUsed ?? 0} onChange={(event) => setProfileForm((current: any) => ({ ...current, pilotBookingsUsed: Number(event.target.value) }))} />
                <Input label="Per-booking fee PKR" type="number" value={profileForm.perBookingFeePKR ?? 0} onChange={(event) => setProfileForm((current: any) => ({ ...current, perBookingFeePKR: Number(event.target.value) }))} />
                <Input label="Monthly fee PKR" type="number" value={profileForm.monthlyFeePKR ?? 0} onChange={(event) => setProfileForm((current: any) => ({ ...current, monthlyFeePKR: Number(event.target.value) }))} />
                <Input label="Prepaid credits" type="number" value={profileForm.prepaidCredits ?? 0} onChange={(event) => setProfileForm((current: any) => ({ ...current, prepaidCredits: Number(event.target.value) }))} />
              </div>
              <div className="salon-quiet-strip">
                <span>Protected Deposits · Verified receipts · Built for humans and AI agents</span>
                <div className="salon-quiet-actions">
                  <Link to="/trust/passports">Trust Passport</Link>
                </div>
              </div>
            </section>

            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>Workspace preferences</h2>
                  <p className="salon-muted">Simple Mode is the default. Advanced adds the deeper metrics and beta modules.</p>
                </div>
                <div className="salon-toggle-stack">
                  <button type="button" className={`salon-toggle ${simpleMode ? 'is-on' : ''}`} onClick={toggleSimpleMode} aria-pressed={simpleMode}>
                    Simple mode
                  </button>
                  <button type="button" className={`salon-toggle ${!simpleMode ? 'is-on' : ''}`} onClick={toggleSimpleMode} aria-pressed={!simpleMode}>
                    Advanced mode
                  </button>
                  <button type="button" className="salon-toggle" onClick={toggleDockMode}>
                    {dockMode === 'pill' ? 'Pill dock' : 'Expanded sidebar'}
                  </button>
                  <button type="button" className="salon-toggle" onClick={toggleTheme}>
                    {isLight ? 'Dark theme' : 'Light theme'}
                  </button>
                </div>
              </div>
            </section>
          </form>
        );
      case 'dashboard':
      default:
        return (
          <SalonDashboard
            appointments={appointments}
            stylists={stylists}
            dashboard={dashboard}
            bridal={bridal}
            waitlist={waitlist}
            advanced={advanced}
            onOpenAppointment={setDetailsOpen}
            onAdd={openCreate}
          />
        );
    }
  }

  return (
    <div className={`salon-studio ${isLight ? 'is-light' : ''}`}>
      <div className="salon-ambient" aria-hidden="true" />
      <SalonPillDock
        mode={dockMode}
        advanced={advanced}
        modules={modules}
        activeView={view}
        onNavigate={setView}
        onToggleSimple={toggleSimpleMode}
        onToggleDockMode={toggleDockMode}
        onToggleTheme={toggleTheme}
        onOpenAdd={() => openCreate()}
      />

      <header className="salon-studio__chrome">
        <div className="salon-studio__brand">
          <span className="salon-studio__mark" aria-hidden="true">💇</span>
          <div>
            <p className="salon-eyebrow">Contact OS · Salon &amp; Beauty</p>
            <p className="salon-studio__title">Salon studio</p>
          </div>
        </div>
        <div className="salon-studio__tools">
          <BusinessSwitcher />
          <span className="salon-pill salon-pill--neutral">{date}</span>
          <Button variant="secondary" onClick={toggleSimpleMode} aria-label={advanced ? 'Simple mode' : 'Advanced / Full CRM'}>{advanced ? 'Simple mode' : 'Advanced / Full CRM'}</Button>
          <Button variant="ghost" onClick={toggleDockMode}>{dockMode === 'pill' ? 'Pill dock' : 'Expanded sidebar'}</Button>
          <Button variant="ghost" onClick={toggleTheme}>{isLight ? 'Dark theme' : 'Light theme'}</Button>
          {advanced ? <Button variant="ghost" onClick={() => setView('monetization')}>Monetization</Button> : null}
          <Button onClick={() => openCreate()}>+ New booking</Button>
        </div>
      </header>

      <main className={`salon-studio__main ${dockMode === 'sidebar' ? 'salon-studio__main--sidebar' : ''}`}>
        {message ? (
          <div className="salon-toast" role="status">
            <span>{message}</span>
            <button type="button" onClick={() => setMessage('')} aria-label="Dismiss message">
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          </div>
        ) : null}
        {renderView()}
      </main>

      <Sheet
        isOpen={applyOpen}
        onClose={() => setApplyOpen(false)}
        title="Apply Salon & Beauty suite"
        description="This creates seven idempotent objects. Re-applying reuses them and will not duplicate records."
      >
        <div className="space-y-3 text-sm text-[var(--pbn-text-muted)]">
          <p>Guests, Service Menu, Appointments, Stylists &amp; Chairs, Bridal &amp; Events, Waitlist and Reminders.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="pbn" onClick={applySuite}>Apply suite</Button>
            <Button variant="secondary" onClick={() => setApplyOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Sheet>

      <Sheet
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New booking"
        description="Start with the essentials. Add colour, allergies, notes or rebook cadence under More details."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="button" onClick={createAppointment} disabled={saving}>{saving ? 'Saving…' : 'Add booking'}</Button>
          </>
        }
      >
        <form
          id="salon-new-booking-form"
          onSubmit={(event) => {
            event.preventDefault();
            void createAppointment();
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Guest name *" value={form.guest_name} onChange={(event) => setForm((current) => ({ ...current, guest_name: event.target.value }))} required />
            <Input label="WhatsApp phone" value={form.guest_phone} onChange={(event) => setForm((current) => ({ ...current, guest_phone: event.target.value }))} placeholder="03001234567" />
            <Input label="Service *" value={form.service} onChange={(event) => setForm((current) => ({ ...current, service: event.target.value }))} required />
            <Input label="Stylist" value={form.stylist} onChange={(event) => setForm((current) => ({ ...current, stylist: event.target.value }))} />
            <Input label="Chair / room" value={form.chair} onChange={(event) => setForm((current) => ({ ...current, chair: event.target.value }))} />
            <Input label="Start date *" type="date" value={form.start_at} onChange={(event) => setForm((current) => ({ ...current, start_at: event.target.value }))} required />
            <Input label="Start time" type="time" value={form.start_time} onChange={(event) => setForm((current) => ({ ...current, start_time: event.target.value }))} />
            <Input label="End date" type="date" value={form.end_at} onChange={(event) => setForm((current) => ({ ...current, end_at: event.target.value }))} />
            <Input label="End time" type="time" value={form.end_time} onChange={(event) => setForm((current) => ({ ...current, end_time: event.target.value }))} />
            <Input label="Deposit PKR" type="number" value={form.deposit_amount} onChange={(event) => setForm((current) => ({ ...current, deposit_amount: event.target.value }))} />
            <Input label="Deposit mode" value={form.deposit_mode} readOnly />
          </div>
          <p className="text-xs text-[var(--pbn-text-muted)]">
            Online Protected Deposit locks the slot with a deposit. Cash at Salon collects at the counter.
          </p>
          <button
            type="button"
            onClick={() => setMoreDetailsOpen((current) => !current)}
            aria-expanded={moreDetailsOpen}
            className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] px-4 text-sm font-semibold text-[var(--pbn-text)]"
          >
            {moreDetailsOpen ? 'Hide details' : 'More details'}
            <span className="material-symbols-outlined">{moreDetailsOpen ? 'expand_less' : 'expand_more'}</span>
          </button>
          {moreDetailsOpen ? (
            <div className="grid gap-3 rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4 sm:grid-cols-2">
              <Input label="Preferred stylist" value={optional.preferred_stylist} onChange={(event) => setOptional((current) => ({ ...current, preferred_stylist: event.target.value }))} />
              <Input label="Color formula / history" value={optional.color_formula} onChange={(event) => setOptional((current) => ({ ...current, color_formula: event.target.value }))} />
              <Input label="Allergies" value={optional.allergies} onChange={(event) => setOptional((current) => ({ ...current, allergies: event.target.value }))} />
              <Input label="Bridal trial / event date" type="date" value={optional.bridal_trial_date} onChange={(event) => setOptional((current) => ({ ...current, bridal_trial_date: event.target.value }))} />
              <Input label="Notes" value={optional.notes} onChange={(event) => setOptional((current) => ({ ...current, notes: event.target.value }))} />
              <Input label="Rebook cadence" value={optional.rebook_cadence} onChange={(event) => setOptional((current) => ({ ...current, rebook_cadence: event.target.value }))} />
              <label className="flex items-center gap-2 text-sm text-[var(--pbn-text-muted)]">
                <input type="checkbox" checked={form.bridal_priority} onChange={(event) => setForm((current) => ({ ...current, bridal_priority: event.target.checked }))} />
                Bridal priority
              </label>
              <Input label="Ref code" value={form.ref_code} onChange={(event) => setForm((current) => ({ ...current, ref_code: event.target.value }))} />
            </div>
          ) : null}
        </form>
      </Sheet>

      <SalonAppointmentSheet
        appointment={detailsOpen}
        onClose={() => setDetailsOpen(null)}
        onAction={runAction}
        onMessage={setMessage}
        salonName={profileForm.accountTitle || profileForm.merchantDeposit?.accountTitle || profileForm.salon_name || ''}
      />

      <InstallPrompt />
    </div>
  );
}