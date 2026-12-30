import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTheme } from '../../hooks/useTheme';
import { useBusinessSettings } from '../../hooks/useBusinessSettings';
import { apiClient } from '../../services/api';
import { Button, ClaySelect, EmptyState, Sheet, Input } from '../../components/primitives';
import { BusinessSwitcher } from '../../components/BusinessSwitcher';
import InstallPrompt from '../../components/InstallPrompt';
import SalonPillDock from '../../components/salon/SalonPillDock';
import SalonDashboard from '../../components/salon/SalonDashboard';
import SalonCalendar, { type CalendarViewMode } from '../../components/salon/SalonCalendar';
import SalonAddOnsPage from '../../components/salon/SalonAddOnsPage';
import SalonTeamPage, { type TeamSubTab } from '../../components/salon/SalonTeamPage';
import SalonRecordsPage from '../../components/salon/SalonRecordsPage';
import SalonAppointmentSheet from '../../components/salon/SalonAppointmentSheet';
import SalonServicesPage from '../../components/salon/SalonServicesPage';
import SalonDepositsPanel from '../../components/salon/SalonDepositsPanel';
import SalonBridalWaitlistPage from '../../components/salon/SalonBridalWaitlistPage';
import SalonTrustPassportPanel from '../../components/salon/SalonTrustPassportPanel';
import { WhatsAppTemplateLibrary } from '../../components/WhatsAppTemplateLibrary';
import { getWaTemplates, type WaTemplate } from './whatsappTemplates';
import { formatSalonMoney, resolveSalonRegion } from '../../utils/salonCurrency';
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

const VALID_VIEWS = new Set<SalonView>([
  'dashboard', 'calendar', 'today', 'services', 'deposits', 'bridal',
  'waitlist', 'guests', 'reminders', 'team', 'addons', 'settings', 'monetization', 'trust',
]);

const emptyForm = () => ({
  guest_name: '',
  guest_phone: '',
  service: '',
  stylist: '',
  stylist_id: '',
  chair: '',
  chair_id: '',
  start_at: today(),
  start_time: '10:00',
  end_at: '',
  end_time: '11:00',
  deposit_amount: '0',
  payment_mode: 'Raast',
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

function addMinutesToTime(startTime: string, minutes: number): string {
  const [h, m] = String(startTime || '10:00').split(':').map(Number);
  const total = Math.min(23 * 60 + 45, (Number.isFinite(h) ? h : 10) * 60 + (Number.isFinite(m) ? m : 0) + minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export default function SalonStudioPage() {
  const { theme, toggleTheme } = useTheme();
  const { settings, setSettings } = useBusinessSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const isLight = theme === 'light';

  const initialViewParam = searchParams.get('view') as SalonView | null;
  const [view, setView] = useState<SalonView>(
    initialViewParam && VALID_VIEWS.has(initialViewParam) ? initialViewParam : 'dashboard',
  );
  const [teamTab, setTeamTab] = useState<TeamSubTab>('members');
  const [guestAutoCreate, setGuestAutoCreate] = useState(false);

  const [calendarView, setCalendarView] = useState<CalendarViewMode>('week');
  const [date, setDate] = useState(today());
  const [simpleMode, setSimpleMode] = useState(() => readStorage('pbn-salon-simple', 'true') !== 'false');
  const [dockMode, setDockMode] = useState<'pill' | 'sidebar'>(() =>
    readStorage('pbn-salon-dock-mode', 'pill') === 'sidebar' ? 'sidebar' : 'pill',
  );
  const [modules, setModules] = useState<string[]>(() => salonModulesFromCustomFields(settings.customFields));

  const [objects, setObjects] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [stylists, setStylists] = useState<any[]>([]);
  const [chairs, setChairs] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [timeOff, setTimeOff] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [dashboard, setDashboard] = useState<any>(null);
  const [bridal, setBridal] = useState<any[]>([]);
  const [waitlist, setWaitlist] = useState<any[]>([]);
  const [team, setTeam] = useState<any[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [profileForm, setProfileForm] = useState<any>({});
  const [squareStatus, setSquareStatus] = useState<any>(null);
  const [templates, setTemplates] = useState<WaTemplate[]>(() => getWaTemplates({}));
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [applyOpen, setApplyOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [availableSlots, setAvailableSlots] = useState<Array<{ startTime: string; endTime: string }>>([]);
  const [detailsOpen, setDetailsOpen] = useState<any>(null);
  const [form, setForm] = useState(emptyForm);
  const [optional, setOptional] = useState(emptyOptional);
  const [moreDetailsOpen, setMoreDetailsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const appointmentObject = useMemo(() => objects.find((object) => object.pluralName === 'Appointments'), [objects]);
  const applied = objects.length > 0;
  const advanced = !simpleMode;
  const region = useMemo(() => resolveSalonRegion(profileForm), [profileForm]);
  const { country, currency, isUS, phonePlaceholder } = region;

  function dataOf(response: any) {
    return response?.data?.data ?? response?.data ?? {};
  }

  function navigateView(nextView: SalonView, subTab?: string) {
    setView(nextView);
    if (nextView === 'team' && subTab && ['members', 'chairs', 'shifts', 'time-off'].includes(subTab)) {
      setTeamTab(subTab as TeamSubTab);
    }
    setGuestAutoCreate(nextView === 'guests' && subTab === 'create');
  }

  const loadCalendar = async () => {
    const start = addDays(today(), -30);
    const end = addDays(today(), 90);
    const [calendarRes, dashboardRes, profileRes, bridalRes, waitlistRes, servicesRes] = await Promise.all([
      apiClient.get('/salon/calendar', { params: { start, end } }),
      apiClient.get('/salon/dashboard'),
      apiClient.get('/salon/profile'),
      apiClient.get('/salon/bridal'),
      apiClient.get('/salon/waitlist'),
      apiClient.get('/salon/services').catch(() => ({ data: { data: { services: [] } } })),
    ]);
    const cal = dataOf(calendarRes);
    setAppointments(cal?.appointments ?? []);
    setStylists(cal?.stylists ?? []);
    setChairs(cal?.chairs ?? []);
    setShifts(cal?.shifts ?? []);
    setTimeOff(cal?.timeOff ?? []);
    setDashboard(dataOf(dashboardRes));
    const profilePayload = dataOf(profileRes);
    const loadedProfile = profilePayload?.profile ?? {};
    setProfileForm(loadedProfile);
    setSquareStatus(profilePayload?.squareStatus ?? null);
    setTemplates(getWaTemplates(loadedProfile));
    setBridal(dataOf(bridalRes)?.deals ?? []);
    setWaitlist(dataOf(waitlistRes)?.entries ?? []);
    setServices(dataOf(servicesRes)?.services ?? []);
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
      await Promise.all([loadCalendar(), loadTeam()]);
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

  // Fetch live bookable slots when the New Booking sheet is open
  useEffect(() => {
    if (!createOpen || !form.start_at) return;
    let active = true;
    const matchedSvc = services.find(
      (s) => String(s.data?.service_name ?? '').toLowerCase() === form.service.trim().toLowerCase(),
    );
    const durationMin = Number(matchedSvc?.data?.duration_min ?? 60);
    const bufferMin = Number(matchedSvc?.data?.buffer_min ?? 0);
    apiClient
      .get('/salon/availability', {
        params: {
          date: form.start_at,
          durationMin,
          bufferMin,
          ...(form.stylist_id ? { stylistId: form.stylist_id } : {}),
          ...(form.stylist ? { stylist: form.stylist } : {}),
          ...(form.chair_id ? { chairId: form.chair_id } : {}),
          ...(form.chair ? { chair: form.chair } : {}),
        },
      })
      .then((res) => {
        if (active) setAvailableSlots(res.data?.data?.slots ?? []);
      })
      .catch(() => {
        if (active) setAvailableSlots([]);
      });
    return () => {
      active = false;
    };
  }, [createOpen, form.start_at, form.service, form.stylist, form.stylist_id, form.chair, form.chair_id, services]);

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
        // Ignore storage errors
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
        // Ignore storage errors
      }
      return next;
    });
  }

  function openCreate(prefill?: Record<string, string>) {
    const matchedStylist = prefill?.stylist
      ? stylists.find((s) => s.name === prefill.stylist)
      : null;
    const matchedChair = prefill?.chair
      ? chairs.find((c) => c.name === prefill.chair)
      : null;
    const startTime = prefill?.start_time ?? '10:00';
    setForm({
      ...emptyForm(),
      payment_mode: isUS ? 'Square' : 'Raast',
      ...(prefill ?? {}),
      start_at: prefill?.start_at ?? prefill?.date ?? date ?? today(),
      start_time: startTime,
      end_time: addMinutesToTime(startTime, 60),
      stylist: prefill?.stylist ?? '',
      stylist_id: matchedStylist?.id ?? '',
      chair: prefill?.chair ?? '',
      chair_id: matchedChair?.id ?? '',
    });
    setOptional(emptyOptional());
    setCreateError('');
    setMoreDetailsOpen(false);
    setCreateOpen(true);
  }

  function handleServiceChange(serviceName: string) {
    const matched = services.find((s) => String(s.data?.service_name ?? '') === serviceName);
    const dur = Number(matched?.data?.duration_min ?? 60);
    const price = Number(matched?.data?.price_pkr ?? 0);
    const rule = String(matched?.data?.deposit_rule ?? '');
    let depositAmount = form.deposit_amount;
    if (rule.endsWith('%')) {
      const pct = Number(rule.replace('%', '').trim());
      if (Number.isFinite(pct) && price > 0) depositAmount = String(Math.round((price * pct) / 100));
    } else if (/\d+/.test(rule)) {
      const fixed = Number(rule.replace(/[^\d.]/g, ''));
      if (Number.isFinite(fixed)) depositAmount = String(fixed);
    }
    setForm((current) => ({
      ...current,
      service: serviceName,
      end_time: addMinutesToTime(current.start_time, dur),
      deposit_amount: depositAmount,
      chair: matched?.data?.required_chair_room || current.chair,
    }));
  }

  async function createAppointment() {
    if (!appointmentObject) return;
    setSaving(true);
    setCreateError('');
    try {
      const isCash = form.deposit_mode === 'Cash at Salon';
      const payload = {
        guest_name: form.guest_name.trim(),
        guest_phone: form.guest_phone.trim(),
        service: form.service.trim(),
        stylist: form.stylist.trim(),
        stylist_id: form.stylist_id,
        chair: form.chair.trim(),
        chair_id: form.chair_id,
        start_at: form.start_at,
        start_time: form.start_time,
        end_at: form.end_at || form.start_at,
        end_time: form.end_time || addMinutesToTime(form.start_time, 60),
        status: isCash ? 'Confirmed' : 'Deposit Pending',
        deposit_mode: form.deposit_mode,
        deposit_status: isCash ? 'CASH_AT_SALON' : 'DEPOSIT_PENDING',
        payment_mode: isCash ? 'Cash at Salon' : (form.payment_mode === 'Cash at Salon' ? (isUS ? 'Square' : 'Raast') : form.payment_mode),
        currency,
        deposit_amount: isCash ? 0 : Number(form.deposit_amount) || 0,
        deposit_paid: false,
        preferred_stylist: optional.preferred_stylist.trim(),
        color_formula: optional.color_formula.trim(),
        allergies: optional.allergies.trim(),
        bridal_trial_date: optional.bridal_trial_date,
        notes: optional.notes.trim(),
        rebook_cadence: optional.rebook_cadence.trim(),
        bridal_priority: Boolean(form.bridal_priority),
        ref_code: form.ref_code || makeRef(),
      };
      await apiClient.post('/salon/appointments', payload);
      setCreateOpen(false);
      setMessage(isCash ? 'Appointment added (Cash at Salon).' : 'Appointment added. Share the WhatsApp link to lock the protected deposit.');
      await load();
    } catch (err: any) {
      const msg = err?.response?.data?.error ?? 'Could not add the appointment.';
      setCreateError(msg);
      setMessage(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleCalendarAction(action: string) {
    if (action === 'view-team-member') {
      navigateView('team', 'members');
      return;
    }
    if (action === 'edit-shift') {
      navigateView('team', 'shifts');
      return;
    }
    if (action === 'add-time-off') {
      navigateView('team', 'time-off');
      return;
    }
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
      if (response.data?.data?.squareStatus) {
        setSquareStatus(response.data.data.squareStatus);
      }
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
            chairs={chairs}
            timeOff={timeOff}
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
            chairs={chairs}
            timeOff={timeOff}
            date={date}
            view="day"
            onDateChange={setDate}
            onViewChange={(v) => {
              setCalendarView(v);
              if (v !== 'day') navigateView('calendar');
            }}
            onOpen={setDetailsOpen}
            onAdd={openCreate}
            onAction={handleCalendarAction}
          />
        );
      case 'services':
        return (
          <SalonServicesPage
            chairs={chairs}
            currency={currency}
            onMessage={setMessage}
            onServicesChanged={loadCalendar}
          />
        );
      case 'deposits':
        return (
          <SalonDepositsPanel
            appointments={appointments}
            currency={currency}
            onRefresh={loadCalendar}
            onMessage={setMessage}
            onOpenAppointment={setDetailsOpen}
          />
        );
      case 'bridal':
      case 'waitlist':
        return (
          <SalonBridalWaitlistPage
            mode={view}
            bridal={bridal}
            waitlist={waitlist}
            appointments={appointments}
            services={services}
            stylists={stylists}
            onRefresh={loadCalendar}
            onMessage={setMessage}
          />
        );
      case 'trust':
        return <SalonTrustPassportPanel onMessage={setMessage} />;
      case 'addons':
        return (
          <SalonAddOnsPage
            modules={modules}
            appointments={appointments}
            onToggle={toggleModule}
            onNavigate={(next) => navigateView(next)}
            onMessage={setMessage}
          />
        );
      case 'team':
        return (
          <SalonTeamPage
            members={team}
            chairs={chairs}
            shifts={shifts}
            timeOff={timeOff}
            loading={teamLoading}
            error={teamError}
            initialTab={teamTab}
            onRefresh={loadTeam}
            onSchedulingRefresh={loadCalendar}
            onNavigate={(next) => navigateView(next)}
            onMessage={setMessage}
          />
        );
      case 'guests':
      case 'reminders':
        return (
          <SalonRecordsPage
            kind={view}
            initialCreateOpen={view === 'guests' && guestAutoCreate}
            onBack={() => navigateView('dashboard')}
            onMessage={setMessage}
          />
        );
      case 'monetization':
        return (
          <div className="salon-panel-grid">
            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>Pabandi Billing &amp; protected deposits</h2>
                  <p className="salon-muted">
                    {isUS
                      ? 'USD pilot usage, platform fees and Square card settlement.'
                      : 'Pilot usage, fees and merchant collection details.'}
                  </p>
                </div>
                <span className="salon-pill salon-pill--neutral">{profileForm.plan ?? 'FREE_TRIAL'}</span>
              </div>
              <div className="salon-mini-list salon-mini-list--bordered">
                <span>Free pilot used</span>
                <span>{profileForm.pilotBookingsUsed ?? 0} / {profileForm.freePilotLimit ?? 3}</span>
                <span>Per-booking fee</span>
                <span>
                  {isUS
                    ? formatSalonMoney((Number(profileForm.perBookingFeeCents ?? 150)) / 100, 'USD')
                    : formatSalonMoney(profileForm.perBookingFeePKR ?? 0, 'PKR')}
                </span>
                <span>Monthly fee</span>
                <span>
                  {isUS
                    ? formatSalonMoney((Number(profileForm.monthlyFeeCents ?? 0)) / 100, 'USD')
                    : formatSalonMoney(profileForm.monthlyFeePKR ?? 0, 'PKR')}
                </span>
                <span>Prepaid credits</span>
                <span>
                  {isUS
                    ? formatSalonMoney((Number(profileForm.prepaidCreditsCents ?? 0)) / 100, 'USD')
                    : String(profileForm.prepaidCredits ?? 0)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => navigateView('settings')}>Open billing settings</Button>
                <Button variant="secondary" onClick={() => navigateView('deposits')}>Review pending deposits</Button>
                <Button variant="secondary" onClick={() => navigateView('trust')}>Trust Passport</Button>
              </div>
            </section>
            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>{isUS ? 'Square Payments (USA)' : 'Merchant payout'}</h2>
                  <p className="salon-muted">
                    {isUS
                      ? 'Card, Apple Pay, and Google Pay protected deposits with automatic webhook confirmation.'
                      : 'Raast, IBAN, JazzCash and EasyPaisa for direct-to-merchant deposits.'}
                  </p>
                </div>
              </div>
              {isUS ? (
                <div className="salon-mini-list">
                  <span>Square status</span>
                  <span>
                    {squareStatus?.configured
                      ? squareStatus.mode === 'merchant_oauth'
                        ? 'Connected (Merchant)'
                        : `Connected (${squareStatus.env})`
                      : 'Not configured'}
                  </span>
                  <span>Webhook verification</span>
                  <span>{squareStatus?.webhookSecretConfigured ? 'Signed & active' : 'Pending secret'}</span>
                  <span>Cash at Salon</span>
                  <span>{profileForm.cashAtSalonEnabled !== false ? 'Enabled' : 'Disabled'}</span>
                </div>
              ) : (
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
              )}
              <Button variant="secondary" onClick={() => navigateView('settings')}>
                {isUS ? 'Configure Square & region' : 'Edit payout details'}
              </Button>
            </section>
            <div className="salon-quiet-strip">
              <span>
                {isUS
                  ? 'Square deposits settle directly with automatic confirmation. Cash at Salon collects at the counter.'
                  : 'Pabandi never holds or fronts PKR. The guest pays the merchant directly.'}
              </span>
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
                  <h2>{isUS ? 'US Salon Profile & Square Payments' : 'Salon profile & payout'}</h2>
                  <p className="salon-muted">
                    {isUS
                      ? 'Configure your US salon location, USD pricing, Square card/Apple Pay deposits, and billing.'
                      : 'Direct-to-merchant Raast, IBAN, JazzCash and EasyPaisa details for protected deposits.'}
                  </p>
                </div>
                <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</Button>
              </div>

              <div className="salon-form-grid">
                <ClaySelect
                  label="Business location / Country"
                  value={country}
                  options={[
                    { value: 'US', label: 'United States (USD · Square)' },
                    { value: 'PK', label: 'Pakistan (PKR · Raast / JazzCash / EasyPaisa)' },
                  ]}
                  onChange={(val) =>
                    setProfileForm((current: any) => ({
                      ...current,
                      country: val,
                      currency: val === 'US' ? 'USD' : 'PKR',
                      timezone: val === 'US' ? (current.timezone?.startsWith('America/') ? current.timezone : 'America/New_York') : 'Asia/Karachi',
                    }))
                  }
                />
                <ClaySelect
                  label="Currency"
                  value={currency}
                  options={[
                    { value: 'USD', label: 'USD ($)' },
                    { value: 'PKR', label: 'PKR' },
                  ]}
                  onChange={(val) =>
                    setProfileForm((current: any) => ({
                      ...current,
                      currency: val,
                      country: val === 'USD' ? 'US' : 'PK',
                    }))
                  }
                />

                {isUS ? (
                  <>
                    <Input label="Business legal / display name" value={profileForm.legalName ?? ''} onChange={(e) => setProfileForm((c: any) => ({ ...c, legalName: e.target.value }))} placeholder="Atelier Beauty Studio LLC" />
                    <Input label="Service address" value={profileForm.serviceAddress ?? ''} onChange={(e) => setProfileForm((c: any) => ({ ...c, serviceAddress: e.target.value }))} placeholder="420 Madison Ave, Suite 4B" />
                    <Input label="ZIP code" value={profileForm.zipCode ?? ''} onChange={(e) => setProfileForm((c: any) => ({ ...c, zipCode: e.target.value }))} placeholder="10017" />
                    <ClaySelect
                      label="Timezone"
                      value={profileForm.timezone || 'America/New_York'}
                      options={[
                        { value: 'America/New_York', label: 'Eastern (America/New_York)' },
                        { value: 'America/Chicago', label: 'Central (America/Chicago)' },
                        { value: 'America/Denver', label: 'Mountain (America/Denver)' },
                        { value: 'America/Los_Angeles', label: 'Pacific (America/Los_Angeles)' },
                        { value: 'America/Phoenix', label: 'Arizona (America/Phoenix)' },
                      ]}
                      onChange={(val) => setProfileForm((c: any) => ({ ...c, timezone: val }))}
                    />
                    <Input label="Free pilot limit" type="number" value={profileForm.freePilotLimit ?? 3} onChange={(e) => setProfileForm((c: any) => ({ ...c, freePilotLimit: Number(e.target.value) }))} />
                    <Input label="Per-booking fee (USD)" type="number" step="0.25" value={((Number(profileForm.perBookingFeeCents ?? 150)) / 100).toFixed(2)} onChange={(e) => setProfileForm((c: any) => ({ ...c, perBookingFeeCents: Math.round(Number(e.target.value || 0) * 100) }))} />
                    <Input label="Monthly fee (USD)" type="number" step="1" value={((Number(profileForm.monthlyFeeCents ?? 0)) / 100).toFixed(2)} onChange={(e) => setProfileForm((c: any) => ({ ...c, monthlyFeeCents: Math.round(Number(e.target.value || 0) * 100) }))} />
                    <Input label="Prepaid credits (USD)" type="number" step="1" value={((Number(profileForm.prepaidCreditsCents ?? 0)) / 100).toFixed(2)} onChange={(e) => setProfileForm((c: any) => ({ ...c, prepaidCreditsCents: Math.round(Number(e.target.value || 0) * 100) }))} />
                    <label className="salon-check">
                      <input type="checkbox" checked={profileForm.cashAtSalonEnabled !== false} onChange={(e) => setProfileForm((c: any) => ({ ...c, cashAtSalonEnabled: e.target.checked }))} />
                      Allow Cash at Salon option on booking link
                    </label>
                    {advanced ? (
                      <label className="salon-check">
                        <input type="checkbox" checked={Boolean(profileForm.usdcDepositEnabled)} onChange={(e) => setProfileForm((c: any) => ({ ...c, usdcDepositEnabled: e.target.checked }))} />
                        Offer optional USDC Protected Deposit on booking link
                      </label>
                    ) : null}
                  </>
                ) : (
                  <>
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
                  </>
                )}
              </div>

              {isUS ? (
                <div className="mt-4 rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="salon-eyebrow">Square Payments Status</p>
                    <p className="mt-1 text-sm font-semibold">
                      {squareStatus?.configured
                        ? squareStatus.mode === 'merchant_oauth'
                          ? 'Connected to your Square Merchant account'
                          : `Connected (${squareStatus.env === 'production' ? 'Production' : 'Test / Sandbox mode'})`
                        : 'Square not configured — use Cash at Salon / manual deposit'}
                    </p>
                    <p className="salon-muted text-xs">
                      Webhook signature verification: {squareStatus?.webhookSecretConfigured ? 'Configured' : 'Pending SQUARE_WEBHOOK_SECRET on API'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const target = appointments[0];
                        if (target) window.open(`/b/${target.id}`, '_blank', 'noopener,noreferrer');
                        else openCreate();
                      }}
                    >
                      {appointments.length > 0 ? 'Test Square checkout' : 'Create test booking'}
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="salon-quiet-strip">
                <span>
                  {isUS
                    ? 'Protected Deposits · Square Card & Apple Pay · Instant booking confirmation'
                    : 'Protected Deposits · Verified receipts · Pabandi never holds or fronts PKR'}
                </span>
                <div className="salon-quiet-actions">
                  <button type="button" className="underline" onClick={() => navigateView('trust')}>Salon Trust Passport</button>
                  <Link to="/trust/passports">Open Trust OS</Link>
                </div>
              </div>
            </section>

            <section className="salon-card">
              <div className="salon-card-heading">
                <div>
                  <h2>Workspace preferences</h2>
                  <p className="salon-muted">Simple Mode is the default. Advanced reveals Bridal, Waitlist, Monetization, Billing and Trust Passport.</p>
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
            currency={currency}
            onOpenAppointment={setDetailsOpen}
            onAdd={openCreate}
            onNavigate={(next) => navigateView(next)}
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
        onNavigate={navigateView}
        onToggleSimple={toggleSimpleMode}
        onToggleDockMode={toggleDockMode}
        onToggleTheme={toggleTheme}
        onOpenAdd={() => openCreate()}
      />

      <header className={`salon-studio__chrome ${dockMode === 'sidebar' ? 'salon-studio__chrome--sidebar' : ''}`}>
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
          <Button variant="secondary" onClick={toggleSimpleMode} aria-label={advanced ? 'Simple mode' : 'Advanced / Full CRM'}>
            {advanced ? 'Simple mode' : 'Advanced / Full CRM'}
          </Button>
          <Button variant="ghost" onClick={toggleDockMode}>{dockMode === 'pill' ? 'Pill dock' : 'Expanded sidebar'}</Button>
          <Button variant="ghost" onClick={toggleTheme}>{isLight ? 'Dark theme' : 'Light theme'}</Button>
          {advanced ? <Button variant="ghost" onClick={() => navigateView('monetization')}>Monetization</Button> : null}
          {advanced ? <Button variant="ghost" onClick={() => navigateView('trust')}>Trust Passport</Button> : null}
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
        description="Checked automatically against shifts, time off, chairs and existing bookings."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="button" onClick={createAppointment} disabled={saving}>{saving ? 'Checking & saving…' : 'Add booking'}</Button>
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
          {createError ? <div className="salon-error" role="alert">{createError}</div> : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Guest name *" value={form.guest_name} onChange={(e) => setForm((c) => ({ ...c, guest_name: e.target.value }))} required />
            <Input label={isUS ? 'US Mobile / SMS' : 'WhatsApp phone'} value={form.guest_phone} onChange={(e) => setForm((c) => ({ ...c, guest_phone: e.target.value }))} placeholder={phonePlaceholder} />

            <div>
              <Input
                label="Service *"
                value={form.service}
                onChange={(e) => handleServiceChange(e.target.value)}
                list="salon-service-options"
                placeholder="Haircut, Bridal Makeup…"
                required
              />
              <datalist id="salon-service-options">
                {services.map((s) => (
                  <option key={s.id} value={s.data?.service_name || ''} />
                ))}
              </datalist>
            </div>

            <label className="block text-sm font-medium">
              Stylist
              <select
                className="salon-select mt-1 w-full"
                value={form.stylist}
                onChange={(e) => {
                  const name = e.target.value;
                  const st = stylists.find((s) => s.name === name);
                  setForm((c) => ({ ...c, stylist: name, stylist_id: st?.id ?? '' }));
                }}
              >
                <option value="">Any available stylist</option>
                {stylists.filter((s) => s.active !== false).map((s) => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium">
              Chair / room
              <select
                className="salon-select mt-1 w-full"
                value={form.chair}
                onChange={(e) => {
                  const name = e.target.value;
                  const ch = chairs.find((c) => c.name === name);
                  setForm((c) => ({ ...c, chair: name, chair_id: ch?.id ?? '' }));
                }}
              >
                <option value="">Any chair / room</option>
                {chairs.filter((c) => c.active !== false).map((c) => (
                  <option key={c.id} value={c.name}>{c.name} ({c.type})</option>
                ))}
              </select>
            </label>

            <Input label="Start date *" type="date" value={form.start_at} onChange={(e) => setForm((c) => ({ ...c, start_at: e.target.value }))} required />
            <Input label="Start time" type="time" value={form.start_time} onChange={(e) => setForm((c) => ({ ...c, start_time: e.target.value, end_time: addMinutesToTime(e.target.value, 60) }))} />
            <Input label="End time" type="time" value={form.end_time} onChange={(e) => setForm((c) => ({ ...c, end_time: e.target.value }))} />

            <ClaySelect
              label="Deposit mode"
              value={form.deposit_mode}
              options={[
                { value: 'Online Protected Deposit', label: 'Online Protected Deposit' },
                { value: 'Cash at Salon', label: 'Cash at Salon' },
              ]}
              onChange={(val) =>
                setForm((c) => ({
                  ...c,
                  deposit_mode: val,
                  payment_mode: val === 'Cash at Salon' ? 'Cash at Salon' : (c.payment_mode === 'Cash at Salon' ? 'Raast' : c.payment_mode),
                  deposit_amount: val === 'Cash at Salon' ? '0' : c.deposit_amount,
                }))
              }
            />

            {form.deposit_mode === 'Online Protected Deposit' ? (
              <>
                <Input label={isUS ? 'Deposit USD ($)' : 'Deposit PKR'} type="number" value={form.deposit_amount} onChange={(e) => setForm((c) => ({ ...c, deposit_amount: e.target.value }))} />
                <ClaySelect
                  label="Payment rail"
                  value={isUS ? (form.payment_mode === 'Square' || form.payment_mode === 'USDC' ? form.payment_mode : 'Square') : form.payment_mode}
                  options={
                    isUS
                      ? [
                          { value: 'Square', label: 'Square (Card / Apple Pay / Google Pay)' },
                          ...(profileForm.usdcDepositEnabled ? [{ value: 'USDC', label: 'Protected Deposit via USDC' }] : []),
                        ]
                      : [
                          { value: 'Raast', label: 'Raast / IBAN' },
                          { value: 'JazzCash', label: 'JazzCash' },
                          { value: 'EasyPaisa', label: 'EasyPaisa' },
                        ]
                  }
                  onChange={(val) => setForm((c) => ({ ...c, payment_mode: val }))}
                />
              </>
            ) : null}
          </div>

          {availableSlots.length > 0 ? (
            <div className="rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-3">
              <p className="salon-eyebrow mb-2">Open slots on {form.start_at}</p>
              <div className="flex flex-wrap gap-1.5">
                {availableSlots.slice(0, 12).map((slot) => (
                  <button
                    key={slot.startTime}
                    type="button"
                    onClick={() => setForm((c) => ({ ...c, start_time: slot.startTime, end_time: slot.endTime }))}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-mono ${
                      form.start_time === slot.startTime
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold'
                        : 'border-[var(--pbn-border)] text-[var(--pbn-text)]'
                    }`}
                  >
                    {slot.startTime}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <p className="text-xs text-[var(--pbn-text-muted)]">
            {isUS
              ? 'Online Protected Deposit lets the guest pay via Square (Card / Apple Pay / Google Pay) and locks the slot automatically.'
              : 'Online Protected Deposit sends the guest directly to your Raast / IBAN / JazzCash / EasyPaisa account. Pabandi never holds or fronts PKR.'}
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
              <Input label="Preferred stylist" value={optional.preferred_stylist} onChange={(e) => setOptional((c) => ({ ...c, preferred_stylist: e.target.value }))} />
              <Input label="Color formula / history" value={optional.color_formula} onChange={(e) => setOptional((c) => ({ ...c, color_formula: e.target.value }))} />
              <Input label="Allergies" value={optional.allergies} onChange={(e) => setOptional((c) => ({ ...c, allergies: e.target.value }))} />
              <Input label="Bridal trial / event date" type="date" value={optional.bridal_trial_date} onChange={(e) => setOptional((c) => ({ ...c, bridal_trial_date: e.target.value }))} />
              <Input label="Notes" value={optional.notes} onChange={(e) => setOptional((c) => ({ ...c, notes: e.target.value }))} />
              <Input label="Rebook cadence" value={optional.rebook_cadence} onChange={(e) => setOptional((c) => ({ ...c, rebook_cadence: e.target.value }))} />
              <label className="flex items-center gap-2 text-sm text-[var(--pbn-text-muted)]">
                <input type="checkbox" checked={form.bridal_priority} onChange={(e) => setForm((c) => ({ ...c, bridal_priority: e.target.checked }))} />
                Bridal priority
              </label>
              <Input label="Ref code" value={form.ref_code} onChange={(e) => setForm((c) => ({ ...c, ref_code: e.target.value }))} />
            </div>
          ) : null}
        </form>
      </Sheet>

      <SalonAppointmentSheet
        appointment={detailsOpen}
        onClose={() => setDetailsOpen(null)}
        onAction={runAction}
        onRescheduled={load}
        onMessage={setMessage}
        currency={currency}
        salonName={profileForm.legalName || profileForm.accountTitle || profileForm.merchantDeposit?.accountTitle || profileForm.salon_name || ''}
      />

      <InstallPrompt />
    </div>
  );
}
