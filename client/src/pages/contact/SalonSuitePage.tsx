import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import DashboardLayout from '../../components/DashboardLayout';
import { useTheme } from '../../hooks/useTheme';
import InstallPrompt from '../../components/InstallPrompt';
import { Button, EmptyState, Input, ClaySelect, Sheet } from '../../components/primitives';
import { WhatsAppTemplateLibrary } from '../../components/WhatsAppTemplateLibrary';
import { apiClient } from '../../services/api';
import {
  buildWaTemplateVariables,
  getWaTemplates,
  renderWaTemplate,
  WA_TEMPLATE_KEYS,
  WA_TEMPLATE_LABELS,
  type WaLocale,
  type WaTemplate,
  type WaTemplateKey,
} from './whatsappTemplates';

type Tab = 'today' | 'bridal' | 'waitlist' | 'monetization';

const BRIDAL_STAGES = ['Inquiry', 'Trial', 'Advance Deposit', 'Confirmed', 'Event Day', 'Completed'];
const PAYMENT_MODES = ['Cash at Salon', 'Raast', 'JazzCash', 'EasyPaisa'];

const STAGES: Record<string, string> = {
  Inquiry: '#8A9A7B',
  Trial: '#D9A854',
  'Advance Deposit': '#C97B5A',
  Confirmed: '#B26B4C',
  'Event Day': '#B98AA8',
  Completed: '#5C7A54',
};

const SERVICE_CATEGORIES = [
  { key: 'hair', label: 'Hair', background: '#E6F2FF', color: '#0B4F6C', border: '#B9D9EE' },
  { key: 'color', label: 'Color', background: '#FDE7EF', color: '#8A2346', border: '#F3B9CD' },
  { key: 'facial', label: 'Facial', background: '#DDF7F1', color: '#0B5D57', border: '#A9E4D9' },
  { key: 'makeup', label: 'Makeup', background: '#FFF0DC', color: '#8A4514', border: '#F3D2A8' },
];

const BRIDAL_CATEGORY = {
  key: 'bridal',
  label: 'Bridal',
  background: '#FDE7EF',
  color: '#8A2346',
  border: '#F3B9CD',
};

const categoryForService = (service = '') => {
  const value = service.toLowerCase();
  if (value.includes('color') || value.includes('balayage') || value.includes('highlight')) {
    return SERVICE_CATEGORIES[1];
  }
  if (value.includes('facial') || value.includes('glow') || value.includes('skincare')) {
    return SERVICE_CATEGORIES[2];
  }
  if (value.includes('makeup') || value.includes('party') || value.includes('bridal')) {
    return SERVICE_CATEGORIES[3];
  }
  return SERVICE_CATEGORIES[0];
};

function CategoryPill({ service, bridal = false }: { service?: string; bridal?: boolean }) {
  const category = bridal ? BRIDAL_CATEGORY : categoryForService(service ?? '');
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
      style={{
        background: category.background,
        borderColor: category.border,
        color: category.color,
      }}
      title={`${category.label} service`}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: category.color }} aria-hidden="true" />
      {category.label}
    </span>
  );
}

const formatPkr = (value: number) => `PKR ${Number(value || 0).toLocaleString('en-PK')}`;
const selectOptions = (values: string[]) => values.map((value) => ({ value, label: value }));
const makeRef = () => `SL${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const digits = (value: string) => String(value ?? '').replace(/\D/g, '');
const buildWaMeUrl = (phone: string, message: string) => {
  const number = digits(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : '';
};
const publicMagicUrl = (appointmentId: string) => `${window.location.origin}/b/${appointmentId}`;

const statusClass = (status: string) => {
  if (['Completed', 'Confirmed', 'Paid', 'Confirmed Deposit'].includes(status)) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (['Cancelled', 'No-Show'].includes(status)) return 'bg-rose-50 text-rose-800 border-rose-200';
  if (['Deposit Pending', 'Pending', 'Checked In', 'In Chair', 'Trial', 'Advance Deposit', 'Event Day'].includes(status)) return 'bg-amber-50 text-amber-900 border-amber-200';
  return 'bg-slate-50 text-slate-700 border-slate-200';
};
const depositClass = (badge: string) => {
  if (badge === 'Paid') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (badge === 'Pending') return 'bg-amber-50 text-amber-900 border-amber-200';
  if (badge === 'Cash at Salon') return 'bg-sky-50 text-sky-900 border-sky-200';
  return 'bg-slate-50 text-slate-600 border-slate-200';
};

type DetailsAction = {
  label: string;
  variant: 'pbn' | 'secondary';
  onClick: () => void;
};

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="pbn-type-caption uppercase tracking-wide text-[var(--pbn-text-muted)]">{label}</p>
      <p className="mt-1 text-sm font-medium text-[var(--pbn-text)]">{value}</p>
    </div>
  );
}

function TodayAppointments({ appointments, grouped, onOpen, onAdd }: {
  appointments: any[];
  grouped: Array<[string, any[]]>;
  onOpen: (appointment: any) => void;
  onAdd: () => void;
}) {
  return (
    <div className="mt-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="pbn-type-h2">Today's appointments</h2>
          <p className="pbn-type-meta mt-1 text-[var(--pbn-text-muted)]">
            {appointments.length} booked · tap a card for details, the deposit or the next action.
          </p>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Service categories">
        <span className="pbn-type-caption text-[var(--pbn-text-muted)]">Service color</span>
        {[...SERVICE_CATEGORIES, BRIDAL_CATEGORY].map((category) => (
          <span
            key={category.key}
            className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
            style={{
              background: category.background,
              borderColor: category.border,
              color: category.color,
            }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: category.color }} aria-hidden="true" />
            {category.label}
          </span>
        ))}
      </div>

      {appointments.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon="🪑"
            title="No chairs on this date"
            description="Add an appointment or move the date. Cash-at-salon slots still lock when the guest confirms."
            actionText="Add appointment"
            actionLabel="Add"
            onAction={onAdd}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {grouped.map(([stylist, items]) => (
            <section key={stylist} className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-3">
              <div className="flex items-center justify-between gap-2 px-1 py-2">
                <h3 className="pbn-type-h3">{stylist}</h3>
                <span className="pbn-type-caption text-[var(--pbn-text-muted)]">{items.length} booked</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {items.map((appointment: any) => (
                  <button
                    key={appointment.id}
                    type="button"
                    onClick={() => onOpen(appointment)}
                    className="pbn-glass pbn-touch w-full rounded-2xl p-4 text-left transition-colors hover:border-[var(--pbn-glass-border)] focus-visible:outline-none"
                    aria-label={`Open details for ${appointment.data.guest_name || 'guest'}, ${appointment.data.service || 'service'} at ${appointment.start_time || '—'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-[var(--pbn-text)]">{appointment.data.guest_name || 'Guest'}</p>
                        <p className="truncate text-sm text-[var(--pbn-text-muted)]">{appointment.data.service || 'Service'}</p>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass(appointment.status)}`}>{appointment.status}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[var(--pbn-text)]">
                      <span className="font-mono font-semibold">{appointment.start_time || '—'}</span>
                      <span className="text-[var(--pbn-text-muted)]">·</span>
                      <span>{appointment.data.stylist || 'TBD stylist'}</span>
                      <span className="text-[var(--pbn-text-muted)]">·</span>
                      <span>{appointment.data.chair || 'TBD chair'}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <CategoryPill service={appointment.data.service} bridal={appointment.bridal} />
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${depositClass(appointment.depositStatus)}`}>
                        {appointment.depositStatus === 'No deposit' ? 'No deposit' : appointment.depositStatus}
                      </span>
                      {appointment.bridal ? <span className="rounded-full border border-fuchsia-200 bg-fuchsia-50 px-2 py-0.5 text-xs font-semibold text-fuchsia-800">Bridal priority</span> : null}
                      {appointment.recoveredByWaitlist ? <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">Recovered by waitlist</span> : null}
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--pbn-accent)]">
                      Open details
                      <span className="material-symbols-outlined text-sm">chevron_right</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SalonSuitePage() {
  const [tab, setTab] = useState<Tab>('today');
  const [objects, setObjects] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [deals, setDeals] = useState<any[]>([]);
  const [waitlist, setWaitlist] = useState<any[]>([]);
  const [dashboard, setDashboard] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [applyOpen, setApplyOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [waOpen, setWaOpen] = useState<any>(null);
  const [depositOpen, setDepositOpen] = useState<any>(null);
  const [cancelOpen, setCancelOpen] = useState<any>(null);
  const [claimOpen, setClaimOpen] = useState<any>(null);
  const [completeOpen, setCompleteOpen] = useState<any>(null);
  const [form, setForm] = useState({
    guest_name: '',
    guest_phone: '',
    service: '',
    stylist: '',
    chair: '',
    start_at: new Date().toISOString().slice(0, 10),
    start_time: '10:00',
    end_at: '',
    end_time: '',
    deposit_amount: '0',
    payment_mode: 'Cash at Salon',
    deposit_mode: 'Online Protected Deposit',
    bridal_priority: false,
    ref_code: makeRef(),
  });
  const [profileForm, setProfileForm] = useState<any>({});
  const [templates, setTemplates] = useState<WaTemplate[]>(() => getWaTemplates(null));
  const [waTemplateKey, setWaTemplateKey] = useState<WaTemplateKey>('booking_confirmation');
  const [waLocale, setWaLocale] = useState<WaLocale>('en');
  const [templateSaving, setTemplateSaving] = useState(false);
  const [templateMessage, setTemplateMessage] = useState('');
  const [merchantQr, setMerchantQr] = useState('');
  const [pabandiQr, setPabandiQr] = useState('');
  const [saving, setSaving] = useState(false);
  const [simpleMode, setSimpleMode] = useState(() => {
    try {
      return window.localStorage.getItem('pbn-salon-simple') !== 'false';
    } catch {
      return true;
    }
  });
  const [detailsOpen, setDetailsOpen] = useState<any>(null);
  const [shareAppointment, setShareAppointment] = useState<any>(null);
  const [moreDetailsOpen, setMoreDetailsOpen] = useState(false);
  const [optional, setOptional] = useState({
    preferred_stylist: '',
    color_formula: '',
    allergies: '',
    bridal_trial_date: '',
    notes: '',
    rebook_cadence: '',
  });

  const appointmentObject = useMemo(() => objects.find((o) => o.pluralName === 'Appointments'), [objects]);
  const applied = objects.length > 0;

  const waTemplate = useMemo(
    () =>
      templates.find((item) => item.key === waTemplateKey && item.locale === waLocale)
      ?? templates.find((item) => item.key === 'booking_confirmation' && item.locale === waLocale)
      ?? templates[0],
    [templates, waTemplateKey, waLocale],
  );
  const waPreview = useMemo(
    () =>
      waTemplate
        ? renderWaTemplate(waTemplate, buildWaTemplateVariables(waOpen, profile, publicMagicUrl))
        : { text: '', unknown: [] as string[] },
    [waTemplate, waOpen, profile],
  );

  const merchantQrPayload = useMemo(() => {
    const m = profile?.merchantDeposit ?? {};
    return [m.raastId, m.iban, m.jazzCash, m.easyPaisa].filter(Boolean).join('\n') || 'Add merchant Raast / IBAN / JazzCash / EasyPaisa details in Monetization';
  }, [profile]);
  const pabandiQrPayload = useMemo(() => {
    const p = profile?.pabandiCollection ?? {};
    return [p.accountTitle, p.raastId, p.iban].filter(Boolean).join('\n') || 'Add Pabandi collection details in Monetization';
  }, [profile]);

  const load = async () => {
    setLoading(true);
    try {
      const dataOf = (response: any) => response?.data?.data ?? response?.data ?? {};
      const [objectsRes, boardRes, bridalRes, waitlistRes, dashboardRes, profileRes] = await Promise.all([
        apiClient.get('/salon/objects'),
        apiClient.get('/salon/board', { params: { date } }),
        apiClient.get('/salon/bridal'),
        apiClient.get('/salon/waitlist'),
        apiClient.get('/salon/dashboard'),
        apiClient.get('/salon/profile'),
      ]);
      setObjects(dataOf(objectsRes)?.objects ?? []);
      setAppointments(dataOf(boardRes)?.appointments ?? []);
      setDeals(dataOf(bridalRes)?.deals ?? []);
      setWaitlist(dataOf(waitlistRes)?.entries ?? []);
      setDashboard(dataOf(dashboardRes));
      const loadedProfile = dataOf(profileRes)?.profile ?? {};
      const effectiveTemplates = getWaTemplates(loadedProfile);
      setProfile(loadedProfile);
      setTemplates(effectiveTemplates);
      setProfileForm({ ...loadedProfile, whatsappTemplates: effectiveTemplates });
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not load the salon suite.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [date]);

  useEffect(() => {
    if (!merchantQrPayload || merchantQrPayload.startsWith('Add merchant')) return;
    let active = true;
    QRCode.toDataURL(merchantQrPayload, { width: 260, margin: 1 })
      .then((url) => active && setMerchantQr(url))
      .catch(() => active && setMerchantQr(''));
    return () => {
      active = false;
    };
  }, [merchantQrPayload]);

  useEffect(() => {
    if (!pabandiQrPayload || pabandiQrPayload.startsWith('Add Pabandi')) return;
    let active = true;
    QRCode.toDataURL(pabandiQrPayload, { width: 260, margin: 1 })
      .then((url) => active && setPabandiQr(url))
      .catch(() => active && setPabandiQr(''));
    return () => {
      active = false;
    };
  }, [pabandiQrPayload]);

  async function applySuite() {
    try {
      const res = await apiClient.post('/crm/builder/templates/builtin:salon-suite/use');
      const data = res.data?.data ?? {};
      setMessage(`Salon & Beauty suite applied: ${data.objects?.length ?? 7} objects${data.idempotent ? ' (already applied)' : ''}.`);
      setApplyOpen(false);
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not apply the Salon & Beauty suite.');
    }
  }

  function updateForm(key: string, value: any) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function createAppointment() {
    if (!appointmentObject) return;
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
        deposit_status: form.deposit_mode === 'Cash at Salon' ? 'Cash at Salon' : 'Pending',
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
    }
  }

  async function runAction(id: string, action: string, extra: any = {}) {
    try {
      const response = await apiClient.post(`/salon/appointments/${id}/action`, { action, ...extra });
      if (action === 'cancel') {
        const updated = response.data?.data;
        setMessage(`Slot released. ${updated?.data?.recovery_link ?? 'Use the waitlist to recover it.'}`);
        setCancelOpen((current: any) => current ? { ...current, data: { ...current.data, recovery_status: 'Open', recovery_link: updated?.data?.recovery_link ?? current.data.recovery_link } } : current);
      } else if (action === 'confirm_deposit') {
        setDepositOpen(null);
        setMessage('Deposit confirmed. Slot locked and audit entry written.');
      } else if (action === 'complete') {
        setCompleteOpen(null);
        setMessage('Completed. Billing entry recorded.');
      } else {
        setMessage('Updated.');
      }
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'That action is not available for this role.');
    }
  }

  async function moveBridal(id: string, stage: string) {
    try {
      await apiClient.post(`/salon/bridal/${id}/action`, { action: 'move_stage', stage });
      setMessage(`Bridal deal moved to ${stage}.`);
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not move the bridal deal.');
    }
  }

  async function claimWaitlist(waitlistId: string, appointmentId: string) {
    try {
      await apiClient.post(`/salon/waitlist/${waitlistId}/claim`, { appointmentId });
      setClaimOpen(null);
      setMessage('Slot locked to the waitlist guest.');
      await load();
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not claim the waitlist slot.');
    }
  }

  async function persistProfile(nextProfile: any) {
    const res = await apiClient.put('/salon/profile', { profile: nextProfile });
    const saved = res.data?.data?.profile ?? nextProfile;
    setProfile(saved);
    setProfileForm(saved);
    return saved;
  }

  async function saveProfile(event?: React.FormEvent) {
    event?.preventDefault();
    setSaving(true);
    try {
      await persistProfile(profileForm);
      setMessage('Salon settings saved.');
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not save salon settings.');
    } finally {
      setSaving(false);
    }
  }

  function handleTemplateDraftChange(next: WaTemplate[]) {
    setProfileForm((current: any) => ({ ...current, whatsappTemplates: next }));
  }

  async function handleTemplateSave(next: WaTemplate[]) {
    setTemplateSaving(true);
    setTemplateMessage('');
    try {
      await persistProfile({ ...profileForm, whatsappTemplates: next });
      setTemplates(next);
      setTemplateMessage('WhatsApp templates saved.');
    } catch (err: any) {
      setTemplateMessage(err?.response?.data?.error ?? 'Could not save WhatsApp templates.');
    } finally {
      setTemplateSaving(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(`${label} copied.`);
    } catch {
      setMessage('Copy failed. Select the text manually.');
    }
  }

  async function saveQr(url: string, name: string) {
    if (!url) return;
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setMessage('QR saved. If your phone did not keep it, use Share → Save Image.');
    } catch {
      setMessage('Could not save the QR automatically.');
    }
  }

  async function shareQr(url: string, title: string) {
    if (!url) return;
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const file = new File([blob], `${title}.png`, { type: 'image/png' });
      if (navigator.share) {
        await navigator.share({ title, files: [file] });
      } else {
        await saveQr(url, `${title}.png`);
      }
    } catch {
      setMessage('Sharing is unavailable. Download the QR instead.');
    }
  }

  const grouped = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const appointment of appointments) {
      const key = String(appointment.data.stylist || appointment.data.chair || 'Unassigned');
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(appointment);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [appointments]);

  const openAppointments = appointments.filter((a) => ['Confirmed', 'Deposit Pending', 'Checked In'].includes(a.status));

  const { theme } = useTheme();
  const isLight = theme === 'light';

  const toggleSimpleMode = () => {
    setSimpleMode((current) => {
      const next = !current;
      try {
        window.localStorage.setItem('pbn-salon-simple', next ? 'true' : 'false');
      } catch {
        // The simple view still works for this session if storage is blocked.
      }
      return next;
    });
  };

  const pendingDeposits = appointments.filter(
    (a) => a.depositStatus === 'Pending' || a.depositStatus === 'DEPOSIT_PENDING',
  ).length;
  const shareable = appointments.find((a) => ['Confirmed', 'Deposit Pending', 'Checked In'].includes(a.status)) ?? null;

  const updateOptional = (key: string, value: string) => {
    setOptional((current) => ({ ...current, [key]: value }));
  };

  const getDetailsAction = (appointment: any): DetailsAction => {
    if (!appointment.canManage) {
      return { label: 'Message guest', variant: 'secondary', onClick: () => setWaOpen(appointment) };
    }
    if (appointment.status === 'Deposit Pending') {
      return {
        label: 'Confirm deposit',
        variant: 'pbn',
        onClick: () => {
          setDetailsOpen(null);
          setDepositOpen(appointment);
        },
      };
    }
    if (appointment.status === 'Confirmed') {
      return {
        label: 'Mark arrived',
        variant: 'pbn',
        onClick: () => {
          setDetailsOpen(null);
          runAction(appointment.id, 'mark_arrived');
        },
      };
    }
    if (appointment.status === 'Checked In' || appointment.status === 'In Chair') {
      return {
        label: 'Complete & cash',
        variant: 'pbn',
        onClick: () => {
          setDetailsOpen(null);
          setCompleteOpen(appointment);
        },
      };
    }
    return { label: 'Message guest', variant: 'secondary', onClick: () => setWaOpen(appointment) };
  };

  const detailsAction = detailsOpen ? getDetailsAction(detailsOpen) : null;
  const activeTab: Tab = simpleMode ? 'today' : tab;

  if (loading) {
    return (
      <DashboardLayout
        osName="Contact OS"
        osIcon="C"
        osColor="#C77B9B"
        theme={theme}
        initialThemeMode={theme}
      >
        <div className="p-6 md:p-10">
          <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
          <div className="mt-6 grid gap-3 md:grid-cols-3">
            <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
        osName="Contact OS"
        osIcon="C"
        osColor="#C77B9B"
        theme={theme}
        initialThemeMode={theme}
      >
      <div className={`pbn-simple ${isLight ? 'is-light' : ''}`}>
        <div className="pbn-ambient" aria-hidden="true" />
        <div className="relative mx-auto max-w-7xl p-4 md:p-8">
          <header className="pbn-hero">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--pbn-accent)]">Salon &amp; Beauty</p>
                <h1 className="pbn-type-display mt-1">Today / Chair Board</h1>
                <p className="pbn-type-body mt-2 max-w-2xl text-[var(--pbn-text-muted)]">
                  Guests, chairs, protected deposits and waitlist recovery in one calm view.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="inline-flex min-h-[32px] items-center rounded-full border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] px-3 text-xs font-semibold text-[var(--pbn-text-muted)]">{date}</span>
                  <span className="inline-flex min-h-[32px] items-center rounded-full border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] px-3 text-xs font-semibold text-[var(--pbn-text-muted)]">Rebook streak {dashboard?.rebookStreak ?? 0}</span>
                  <span className="inline-flex min-h-[32px] items-center rounded-full border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] px-3 text-xs font-semibold text-[var(--pbn-text-muted)]">Deposit protected {dashboard?.depositProtectedPct ?? 0}%</span>
                  <span className="inline-flex min-h-[32px] items-center rounded-full border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900">
                    {pendingDeposits} pending deposit{pendingDeposits === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] px-3 text-sm text-[var(--pbn-text)]"
                  aria-label="Board date"
                />
                {applied ? (
                  <>
                    <Button variant="pbn" onClick={() => setCreateOpen(true)}>+ New Booking</Button>
                    <Button variant="secondary" onClick={() => setShareAppointment(shareable)}>Share booking link</Button>
                  </>
                ) : (
                  <Button variant="pbn" onClick={() => setApplyOpen(true)}>Apply suite</Button>
                )}
                <Button variant="ghost" onClick={toggleSimpleMode}>{simpleMode ? 'Advanced / Full CRM' : 'Simple mode'}</Button>
              </div>
            </div>
          </header>

          {message ? (
            <div className="mt-4 rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] px-4 py-3 text-sm text-[var(--pbn-text)]">
              {message}
              <button className="ml-3 text-xs font-semibold text-[var(--pbn-accent)]" onClick={() => setMessage('')}>Dismiss</button>
            </div>
          ) : null}

        {!applied ? (
          <div className="mt-6">
            <EmptyState
              icon="💇"
              title="Salon & Beauty suite not applied"
              description="Apply the seven-object blueprint once. It is idempotent, so re-running it will not duplicate Guests, Service Menu, Appointments, Stylists & Chairs, Bridal & Events, Waitlist or Reminders."
              actionText="Apply the suite"
              actionLabel="Apply"
              onAction={applySuite}
            />
          </div>
        ) : (
          <>
            {!simpleMode ? (
              <>
                <div className="mt-6 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
                  {[
                    ['No-Show Shield', `${dashboard?.noShowShield ?? 0}%`],
                    ['Chair Utilization', `${dashboard?.chairUtilization ?? 0}%`],
                    ['Recovered Revenue', formatPkr(dashboard?.recoveredRevenuePkr ?? 0)],
                    ['Rebook Streak', String(dashboard?.rebookStreak ?? 0)],
                    ['Deposit Protected', `${dashboard?.depositProtectedPct ?? 0}%`],
                    ['Bridal Pipeline', formatPkr(dashboard?.bridalPipelineValue ?? 0)],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-6 flex gap-1 overflow-x-auto border-b border-slate-200">
                                    {([['today', 'Today / Chair'], ['bridal', 'Bridal & Events'], ['waitlist', 'Waitlist'], ['monetization', 'Monetization']] as [Tab, string][]).map(([key, label]) => (
                                      <button
                                        key={key}
                                        onClick={() => setTab(key)}
                                        className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold ${activeTab === key ? 'border-[#1a73e8] text-[#1a73e8]' : 'border-transparent text-slate-600'}`}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                  </div>

                                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] px-4 py-3">
                                    <p className="text-xs text-[var(--pbn-text-muted)]">
                                      Protected Deposits · Verified receipts · Built for humans and AI agents
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                      <Link to="/trust/passports" className="rounded-full border border-[var(--pbn-border)] px-3 py-1.5 text-xs font-semibold text-[var(--pbn-text)] hover:bg-[var(--pbn-surface-hover)]">
                                        Trust Passport
                                      </Link>
                                      <Link to="/contact/money-flow" className="rounded-full border border-[var(--pbn-border)] px-3 py-1.5 text-xs font-semibold text-[var(--pbn-text)] hover:bg-[var(--pbn-surface-hover)]">
                                        Money
                                      </Link>
                                    </div>
                                  </div>
                                </>
            ) : null}

            {activeTab === 'today' ? (
              <TodayAppointments
                appointments={appointments}
                grouped={grouped}
                onOpen={setDetailsOpen}
                onAdd={() => setCreateOpen(true)}
              />
            ) : null}

            {!simpleMode && activeTab === 'bridal' ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {deals.length === 0 ? (
                  <EmptyState icon="👰" title="No bridal or event deals" description="Log a bridal trial or event inquiry; the kanban tracks inquiry → trial → advance deposit → confirmed → event day → completed." />
                ) : (
                  deals.map((deal: any) => (
                    <div key={deal.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{deal.data.guest_name || 'Bridal guest'}</p>
                          <p className="text-sm text-slate-600">{deal.data.event_date ? new Date(deal.data.event_date).toLocaleDateString() : 'Date TBD'}</p>
                          <div className="mt-2">
                            <CategoryPill service={deal.data.package_items} bridal />
                          </div>
                        </div>
                        <span className="rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ borderColor: STAGES[deal.stage] ?? '#cbd5e1', color: STAGES[deal.stage] ?? '#475569' }}>
                          {deal.stage}
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                        <div><p className="text-xs text-slate-500">Total</p><p className="font-semibold">{formatPkr(deal.totalPkr)}</p></div>
                        <div><p className="text-xs text-slate-500">Advance</p><p className="font-semibold">{formatPkr(deal.advanceDeposit)}</p></div>
                        <div><p className="text-xs text-slate-500">Balance</p><p className="font-semibold">{formatPkr(deal.balance)}</p></div>
                      </div>
                      {deal.data.trial_date ? <p className="mt-2 text-xs text-slate-600">Trial: {new Date(deal.data.trial_date).toLocaleDateString()}</p> : null}
                      <div className="mt-3">
                        <ClaySelect
                          label="Pipeline stage"
                          value={deal.stage}
                          options={selectOptions(BRIDAL_STAGES)}
                          onChange={(value) => moveBridal(deal.id, value)}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {!simpleMode && activeTab === 'waitlist' ? (
              <div className="mt-4 space-y-3">
                {waitlist.length === 0 ? (
                  <EmptyState icon="⏳" title="Waitlist is empty" description="When an appointment is cancelled, release the slot and offer it to the first waiting guest. The first claim locks the slot." />
                ) : (
                  waitlist.map((entry: any) => (
                    <div key={entry.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{entry.data.guest_name || 'Waitlist guest'}</p>
                          <p className="text-sm text-slate-600">{entry.data.desired_service || 'Service TBD'} · {entry.data.desired_stylist || 'Any stylist'}</p>
                          <p className="text-xs text-slate-500">{entry.preferredWindow || 'Window TBD'}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${entry.status === 'Claimed' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-900 border-amber-200'}`}>{entry.status}</span>
                          {entry.lastMinute ? <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800">Last-minute</span> : null}
                          <Button size="sm" variant="secondary" onClick={() => setClaimOpen(entry)}>Offer slot</Button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {!simpleMode && activeTab === 'monetization' ? (
              <>
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <form onSubmit={saveProfile} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
                  <h2 className="text-lg font-semibold text-slate-900">Pabandi Billing &amp; protected deposit settings</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input label="Plan" value={profileForm.plan ?? 'FREE_TRIAL'} onChange={(e) => setProfileForm((p: any) => ({ ...p, plan: e.target.value }))} />
                    <Input label="Billing status" value={profileForm.billingStatus ?? 'PILOT'} onChange={(e) => setProfileForm((p: any) => ({ ...p, billingStatus: e.target.value }))} />
                    <Input label="Free pilot limit" type="number" value={profileForm.freePilotLimit ?? 3} onChange={(e) => setProfileForm((p: any) => ({ ...p, freePilotLimit: Number(e.target.value) }))} />
                    <Input label="Pilot bookings used" type="number" value={profileForm.pilotBookingsUsed ?? 0} onChange={(e) => setProfileForm((p: any) => ({ ...p, pilotBookingsUsed: Number(e.target.value) }))} />
                    <Input label="Per-booking fee PKR" type="number" value={profileForm.perBookingFeePKR ?? 0} onChange={(e) => setProfileForm((p: any) => ({ ...p, perBookingFeePKR: Number(e.target.value) }))} />
                    <Input label="Monthly fee PKR" type="number" value={profileForm.monthlyFeePKR ?? 0} onChange={(e) => setProfileForm((p: any) => ({ ...p, monthlyFeePKR: Number(e.target.value) }))} />
                    <Input label="Prepaid credits" type="number" value={profileForm.prepaidCredits ?? 0} onChange={(e) => setProfileForm((p: any) => ({ ...p, prepaidCredits: Number(e.target.value) }))} />
                    <Input label="Recovery fee percent" type="number" value={profileForm.recoveryFeePercent ?? 10} onChange={(e) => setProfileForm((p: any) => ({ ...p, recoveryFeePercent: Number(e.target.value) }))} />
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                    Pilot tracking: {profileForm.pilotBookingsUsed ?? 0} of {profileForm.freePilotLimit ?? 3} free bookings used. Each confirmed/completed appointment is billed once and records a billing entry ID.
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input label="Merchant Raast ID" value={profileForm.merchantDeposit?.raastId ?? ''} onChange={(e) => setProfileForm((p: any) => ({ ...p, merchantDeposit: { ...(p.merchantDeposit ?? {}), raastId: e.target.value } }))} />
                    <Input label="Merchant IBAN" value={profileForm.merchantDeposit?.iban ?? ''} onChange={(e) => setProfileForm((p: any) => ({ ...p, merchantDeposit: { ...(p.merchantDeposit ?? {}), iban: e.target.value } }))} />
                    <Input label="Merchant JazzCash" value={profileForm.merchantDeposit?.jazzCash ?? ''} onChange={(e) => setProfileForm((p: any) => ({ ...p, merchantDeposit: { ...(p.merchantDeposit ?? {}), jazzCash: e.target.value } }))} />
                    <Input label="Merchant EasyPaisa" value={profileForm.merchantDeposit?.easyPaisa ?? ''} onChange={(e) => setProfileForm((p: any) => ({ ...p, merchantDeposit: { ...(p.merchantDeposit ?? {}), easyPaisa: e.target.value } }))} />
                    <Input label="Merchant account title" value={profileForm.merchantDeposit?.accountTitle ?? ''} onChange={(e) => setProfileForm((p: any) => ({ ...p, merchantDeposit: { ...(p.merchantDeposit ?? {}), accountTitle: e.target.value } }))} />
                  </div>
                  <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
                    Pabandi never holds or fronts PKR. These are the merchant’s own collection details; the guest pays the merchant directly.
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input label="Pabandi collection Raast ID" value={profileForm.pabandiCollection?.raastId ?? ''} onChange={(e) => setProfileForm((p: any) => ({ ...p, pabandiCollection: { ...(p.pabandiCollection ?? {}), raastId: e.target.value } }))} />
                    <Input label="Pabandi collection IBAN" value={profileForm.pabandiCollection?.iban ?? ''} onChange={(e) => setProfileForm((p: any) => ({ ...p, pabandiCollection: { ...(p.pabandiCollection ?? {}), iban: e.target.value } }))} />
                    <Input label="Pabandi collection account title" value={profileForm.pabandiCollection?.accountTitle ?? ''} onChange={(e) => setProfileForm((p: any) => ({ ...p, pabandiCollection: { ...(p.pabandiCollection ?? {}), accountTitle: e.target.value } }))} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save billing settings'}</Button>
                    <Button type="button" variant="secondary" onClick={() => setProfileForm((p: any) => ({ ...p, merchantDeposit: { ...(p.merchantDeposit ?? {}) }, pabandiCollection: { ...(p.pabandiCollection ?? {}) } }))}>Refresh</Button>
                  </div>
                </form>

                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <h2 className="text-lg font-semibold text-slate-900">Pabandi collection QR</h2>
                    <p className="mt-1 text-sm text-slate-600">Separate from the merchant deposit QR. Use this for Pabandi service billing, never for a guest’s protected deposit.</p>
                    {pabandiQr ? <img src={pabandiQr} alt="Pabandi collection QR code" className="mt-3 h-48 w-48 rounded-xl border border-slate-200" /> : <div className="mt-3 grid h-48 place-items-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-500">Add collection details to generate QR</div>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => saveQr(pabandiQr, 'pabandi-collection-qr.png')}>Save QR</Button>
                      <Button size="sm" variant="secondary" onClick={() => shareQr(pabandiQr, 'Pabandi collection QR')}>Share QR</Button>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <h2 className="text-lg font-semibold text-slate-900">Monetization summary</h2>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                      <div><p className="text-slate-500">Plan</p><p className="font-semibold">{profileForm.plan ?? 'FREE_TRIAL'}</p></div>
                      <div><p className="text-slate-500">Billing status</p><p className="font-semibold">{profileForm.billingStatus ?? 'PILOT'}</p></div>
                      <div><p className="text-slate-500">Free pilot used</p><p className="font-semibold">{profileForm.pilotBookingsUsed ?? 0} / {profileForm.freePilotLimit ?? 3}</p></div>
                      <div><p className="text-slate-500">Per-booking fee</p><p className="font-semibold">{formatPkr(profileForm.perBookingFeePKR ?? 0)}</p></div>
                      <div><p className="text-slate-500">Monthly fee</p><p className="font-semibold">{formatPkr(profileForm.monthlyFeePKR ?? 0)}</p></div>
                      <div><p className="text-slate-500">Prepaid credits</p><p className="font-semibold">{profileForm.prepaidCredits ?? 0}</p></div>
                      <div><p className="text-slate-500">Recovery fee</p><p className="font-semibold">{profileForm.recoveryFeePercent ?? 10}%</p></div>
                    </div>
                  </div>
                </div>
              </div>

              <WhatsAppTemplateLibrary
                templates={templates}
                onDraftChange={handleTemplateDraftChange}
                onSave={handleTemplateSave}
                saving={templateSaving}
                message={templateMessage}
              />
              </>
            ) : null}
          </>
        )}
      </div>
      </div>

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
            <Button type="button" onClick={() => createAppointment()}>Add booking</Button>
          </>
        }
      >
        <form id="new-booking-form" onSubmit={(e) => { e.preventDefault(); createAppointment(); }} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Guest name *" value={form.guest_name} onChange={(e) => updateForm('guest_name', e.target.value)} required />
            <Input label="WhatsApp phone" value={form.guest_phone} onChange={(e) => updateForm('guest_phone', e.target.value)} placeholder="03001234567" />
            <Input label="Service *" value={form.service} onChange={(e) => updateForm('service', e.target.value)} required />
            <Input label="Stylist" value={form.stylist} onChange={(e) => updateForm('stylist', e.target.value)} />
            <Input label="Chair / room" value={form.chair} onChange={(e) => updateForm('chair', e.target.value)} />
            <Input label="Start date *" type="date" value={form.start_at} onChange={(e) => updateForm('start_at', e.target.value)} required />
            <Input label="Start time" type="time" value={form.start_time} onChange={(e) => updateForm('start_time', e.target.value)} />
            <Input label="End date" type="date" value={form.end_at} onChange={(e) => updateForm('end_at', e.target.value)} />
            <Input label="End time" type="time" value={form.end_time} onChange={(e) => updateForm('end_time', e.target.value)} />
            <ClaySelect label="Deposit mode" value={form.deposit_mode} options={selectOptions(['Online Protected Deposit', 'Cash at Salon'])} onChange={(value) => updateForm('deposit_mode', value)} />
            <Input label="Deposit PKR" type="number" value={form.deposit_amount} onChange={(e) => updateForm('deposit_amount', e.target.value)} />
            <ClaySelect label="Payment mode" value={form.payment_mode} options={selectOptions(PAYMENT_MODES)} onChange={(value) => updateForm('payment_mode', value)} />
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
              <Input label="Preferred stylist" value={optional.preferred_stylist} onChange={(e) => updateOptional('preferred_stylist', e.target.value)} />
              <Input label="Color formula / history" value={optional.color_formula} onChange={(e) => updateOptional('color_formula', e.target.value)} />
              <Input label="Allergies" value={optional.allergies} onChange={(e) => updateOptional('allergies', e.target.value)} />
              <Input label="Bridal trial / event date" type="date" value={optional.bridal_trial_date} onChange={(e) => updateOptional('bridal_trial_date', e.target.value)} />
              <Input label="Notes" value={optional.notes} onChange={(e) => updateOptional('notes', e.target.value)} />
              <Input label="Rebook cadence" value={optional.rebook_cadence} onChange={(e) => updateOptional('rebook_cadence', e.target.value)} />
              <label className="flex items-center gap-2 text-sm text-[var(--pbn-text-muted)]">
                <input type="checkbox" checked={form.bridal_priority} onChange={(e) => updateForm('bridal_priority', e.target.checked)} />
                Bridal priority
              </label>
              <Input label="Ref code" value={form.ref_code} onChange={(e) => updateForm('ref_code', e.target.value)} />
            </div>
          ) : null}
        </form>
      </Sheet>

      <Sheet isOpen={Boolean(waOpen)} onClose={() => setWaOpen(null)} title="Send WhatsApp link">
        {waOpen ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">
              {waOpen.data.guest_name || 'Guest'} · {waOpen.data.service || 'Service'} · {waOpen.start_time || '—'}
            </p>
            <p className="text-sm text-slate-700">Ref code: <span className="font-semibold">{waOpen.refCode || '—'}</span></p>
            <ClaySelect
              label="Message template"
              value={waTemplateKey}
              options={WA_TEMPLATE_KEYS.map((key) => ({ value: key, label: WA_TEMPLATE_LABELS[key] }))}
              onChange={(value) => setWaTemplateKey(value as WaTemplateKey)}
            />
            <ClaySelect
              label="Language"
              value={waLocale}
              options={[{ value: 'en', label: 'English' }, { value: 'ur', label: 'Roman Urdu-friendly' }]}
              onChange={(value) => setWaLocale(value as WaLocale)}
            />
            <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
              <p className="font-semibold">Protected deposit</p>
              <p>{waOpen.depositStatus} · {formatPkr(waOpen.depositAmount)} · {waOpen.paymentMode}</p>
              <p className="mt-1 text-xs text-slate-600">Pabandi never holds or fronts PKR. The guest pays the merchant directly.</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Magic link</p>
              <p className="mt-1 break-all text-xs text-slate-700">{publicMagicUrl(waOpen.id)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => copy(publicMagicUrl(waOpen.id), 'Magic link')}>Copy link</Button>
                <Button size="sm" variant="secondary" onClick={() => copy(String(waOpen.refCode ?? ''), 'Ref code')}>Copy ref code</Button>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Message preview</p>
              <pre className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-700">
                {waPreview.text}
              </pre>
              {waPreview.unknown.length > 0 ? (
                <p className="mt-1 text-xs font-semibold text-rose-700">
                  Unknown variables: {waPreview.unknown.map((name) => `{{${name}}}`).join(', ')}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  const message = waPreview.text;
                  window.open(buildWaMeUrl(waOpen.data.guest_phone ?? '', message), '_blank', 'noopener,noreferrer');
                }}
                disabled={!digits(waOpen.data.guest_phone ?? '') || waPreview.unknown.length > 0}
              >
                Open WhatsApp
              </Button>
              <Button variant="secondary" onClick={() => setDepositOpen(waOpen)}>Show deposit details</Button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet isOpen={Boolean(depositOpen)} onClose={() => setDepositOpen(null)} title="Protected deposit details">
        {depositOpen ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">{depositOpen.data.guest_name || 'Guest'} · {depositOpen.data.service || 'Service'}</p>
            <p className="text-sm text-slate-700">Ref: <span className="font-semibold">{depositOpen.refCode || '—'}</span> · Status: <span className="font-semibold">{depositOpen.depositStatus}</span></p>
            <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
              <p>Merchant Raast / IBAN / JazzCash / EasyPaisa:</p>
              <p className="mt-1 whitespace-pre-line">
                {profile?.merchantDeposit?.raastId ? `Raast: ${profile.merchantDeposit.raastId}\n` : ''}
                {profile?.merchantDeposit?.iban ? `IBAN: ${profile.merchantDeposit.iban}\n` : ''}
                {profile?.merchantDeposit?.jazzCash ? `JazzCash: ${profile.merchantDeposit.jazzCash}\n` : ''}
                {profile?.merchantDeposit?.easyPaisa ? `EasyPaisa: ${profile.merchantDeposit.easyPaisa}\n` : ''}
                Account title: {profile?.merchantDeposit?.accountTitle || '—'}
              </p>
            </div>
            {merchantQr ? <img src={merchantQr} alt="Merchant protected deposit QR code" className="h-48 w-48 rounded-xl border border-slate-200" /> : <div className="grid h-48 place-items-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-500">Add merchant payment details in Monetization</div>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => saveQr(merchantQr, 'merchant-deposit-qr.png')}>Save QR</Button>
              <Button size="sm" variant="secondary" onClick={() => shareQr(merchantQr, 'Merchant deposit QR')}>Share QR</Button>
              <Button size="sm" variant="secondary" onClick={() => copy(profile?.merchantDeposit?.raastId ?? '', 'Raast ID')}>Copy Raast ID</Button>
              <Button size="sm" variant="secondary" onClick={() => copy(depositOpen.refCode ?? '', 'Ref code')}>Copy ref code</Button>
              {depositOpen.canManage && depositOpen.depositStatus !== 'Paid' ? (
                <Button size="sm" onClick={() => runAction(depositOpen.id, 'confirm_deposit', { source: 'merchant_transfer' })}>Confirm deposit received</Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet isOpen={Boolean(cancelOpen)} onClose={() => setCancelOpen(null)} title="Cancel and recover slot">
        {cancelOpen ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">{cancelOpen.data.guest_name || 'Guest'} · {cancelOpen.data.service || 'Service'} · {cancelOpen.start_time || '—'}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={async () => {
                  await runAction(cancelOpen.id, 'cancel');
                  setCancelOpen((current: any) => current ? { ...current, data: { ...current.data, recovery_status: 'Open' } } : current);
                }}
              >
                Cancel &amp; release slot
              </Button>
              <Button variant="secondary" onClick={() => setCancelOpen(null)}>Keep appointment</Button>
            </div>
            {cancelOpen.data.recovery_link ? (
              <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-semibold">Waitlist link</p>
                <p className="mt-1 break-all">{cancelOpen.data.recovery_link}</p>
                <Button size="sm" className="mt-2" variant="secondary" onClick={() => copy(cancelOpen.data.recovery_link, 'Waitlist link')}>Copy waitlist link</Button>
              </div>
            ) : null}
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-900">Offer to a waiting guest</p>
              {waitlist.filter((entry) => entry.status === 'Waiting').length === 0 ? (
                <p className="text-sm text-slate-600">No one is waiting right now. Add a waitlist entry or leave the slot open.</p>
              ) : (
                <div className="space-y-2">
                  {waitlist.filter((entry) => entry.status === 'Waiting').slice(0, 5).map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2 text-sm">
                      <span>{entry.data.guest_name || 'Guest'} · {entry.data.desired_service || 'Service TBD'}</span>
                      <Button size="sm" variant="secondary" onClick={() => claimWaitlist(entry.id, cancelOpen.id)}>Offer</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet isOpen={Boolean(claimOpen)} onClose={() => setClaimOpen(null)} title="Offer a slot">
        {claimOpen ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">{claimOpen.data.guest_name || 'Waitlist guest'} · {claimOpen.data.desired_service || 'Service TBD'}</p>
            <p className="text-sm text-slate-700">Choose an open appointment. The first claim locks the slot.</p>
            <ClaySelect
              label="Appointment"
              value=""
              options={openAppointments.map((a) => ({ value: a.id, label: `${a.start_time || '—'} · ${a.data.guest_name || 'Guest'} · ${a.data.service || 'Service'}` }))}
              onChange={(value) => {
                const selected = openAppointments.find((a) => a.id === value);
                if (selected) claimWaitlist(claimOpen.id, selected.id);
              }}
            />
            <Button variant="secondary" onClick={() => setClaimOpen(null)}>Cancel</Button>
          </div>
        ) : null}
      </Sheet>

      <Sheet isOpen={Boolean(completeOpen)} onClose={() => setCompleteOpen(null)} title="Complete & cash receipt">
        {completeOpen ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">{completeOpen.data.guest_name || 'Guest'} · {completeOpen.data.service || 'Service'} · {formatPkr(completeOpen.depositAmount)} deposit</p>
            <p className="text-sm text-slate-700">This marks the appointment Completed and records the billing entry. Cash-at-salon payments are marked paid at the counter.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => { setCompleteOpen(null); runAction(completeOpen.id, 'complete'); }}>Complete &amp; collect cash</Button>
              <Button variant="secondary" onClick={() => setCompleteOpen(null)}>Cancel</Button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        isOpen={Boolean(detailsOpen)}
        onClose={() => setDetailsOpen(null)}
        title="Appointment details"
        description={detailsOpen ? `${detailsOpen.data.guest_name || 'Guest'} · ${detailsOpen.data.service || 'Service'} · ${detailsOpen.start_time || '—'}` : undefined}
        footer={
          <>
            <div className="relative">
              <details className="relative">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center rounded-xl px-3 text-sm font-semibold text-[var(--pbn-text-muted)]">
                  More
                  <span className="material-symbols-outlined ml-1 text-sm">unfold_more</span>
                </summary>
                <div className="absolute bottom-full right-0 mb-2 w-48 rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-bg-raised)] p-2 shadow-xl">
                  <button
                    type="button"
                    onClick={() => { setDetailsOpen(null); setCancelOpen(detailsOpen); }}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm text-[var(--pbn-text)] hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDetailsOpen(null); setCancelOpen(detailsOpen); }}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm text-[var(--pbn-text)] hover:bg-white/10"
                  >
                    Recover slot
                  </button>
                </div>
              </details>
            </div>
            <Button variant="secondary" onClick={() => setWaOpen(detailsOpen)}>WhatsApp</Button>
            {detailsAction ? <Button variant={detailsAction.variant} onClick={detailsAction.onClick}>{detailsAction.label}</Button> : null}
          </>
        }
      >
        {detailsOpen ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Detail label="Guest" value={detailsOpen.data.guest_name || '—'} />
              <Detail label="WhatsApp" value={detailsOpen.data.guest_phone || '—'} />
              <Detail label="Service" value={detailsOpen.data.service || '—'} />
              <Detail label="Stylist / chair" value={`${detailsOpen.data.stylist || 'TBD'} · ${detailsOpen.data.chair || 'TBD'}`} />
              <Detail label="When" value={`${detailsOpen.start_at || '—'} · ${detailsOpen.start_time || '—'}–${detailsOpen.end_time || '—'}`} />
              <Detail label="Status" value={detailsOpen.status} />
              <Detail label="Deposit" value={`${detailsOpen.depositStatus} · ${formatPkr(detailsOpen.depositAmount)}`} />
              <Detail label="Payment mode" value={detailsOpen.paymentMode || '—'} />
              <Detail label="Ref code" value={detailsOpen.refCode || '—'} />
            </div>
            <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4">
              <p className="pbn-type-caption uppercase tracking-wide text-[var(--pbn-text-muted)]">Protected deposit</p>
              <p className="mt-1 text-sm text-[var(--pbn-text)]">{detailsOpen.depositStatus} · {formatPkr(detailsOpen.depositAmount)} · {detailsOpen.paymentMode}</p>
              <p className="mt-1 text-xs text-[var(--pbn-text-muted)]">Pabandi never holds or fronts PKR. The guest pays the merchant directly.</p>
            </div>
            {detailsOpen.data.notes || detailsOpen.data.color_formula || detailsOpen.data.allergies || detailsOpen.data.preferred_stylist || detailsOpen.data.bridal_trial_date || detailsOpen.data.rebook_cadence ? (
              <div className="rounded-2xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-4">
                <p className="pbn-type-caption uppercase tracking-wide text-[var(--pbn-text-muted)]">More details</p>
                <div className="mt-2 grid gap-2 text-sm text-[var(--pbn-text)]">
                  {detailsOpen.data.preferred_stylist ? <p><span className="text-[var(--pbn-text-muted)]">Preferred stylist:</span> {detailsOpen.data.preferred_stylist}</p> : null}
                  {detailsOpen.data.color_formula ? <p><span className="text-[var(--pbn-text-muted)]">Color formula / history:</span> {detailsOpen.data.color_formula}</p> : null}
                  {detailsOpen.data.allergies ? <p><span className="text-[var(--pbn-text-muted)]">Allergies:</span> {detailsOpen.data.allergies}</p> : null}
                  {detailsOpen.data.bridal_trial_date ? <p><span className="text-[var(--pbn-text-muted)]">Bridal trial / event:</span> {detailsOpen.data.bridal_trial_date}</p> : null}
                  {detailsOpen.data.rebook_cadence ? <p><span className="text-[var(--pbn-text-muted)]">Rebook cadence:</span> {detailsOpen.data.rebook_cadence}</p> : null}
                  {detailsOpen.data.notes ? <p><span className="text-[var(--pbn-text-muted)]">Notes:</span> {detailsOpen.data.notes}</p> : null}
                </div>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setDepositOpen(detailsOpen)}>Payment details</Button>
              <Button variant="secondary" onClick={() => setShareAppointment(detailsOpen)}>Share booking link</Button>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        isOpen={Boolean(shareAppointment)}
        onClose={() => setShareAppointment(null)}
        title="Share booking link"
        description="Send the client their private booking link. They open it to pay the protected deposit."
      >
        {shareAppointment ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--pbn-text-muted)]">
              {shareAppointment.data.guest_name || 'Guest'} · {shareAppointment.data.service || 'Service'} · {shareAppointment.start_time || '—'}
            </p>
            <div className="break-all rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-glass-base)] p-3 font-mono text-xs text-[var(--pbn-text)]">
              {publicMagicUrl(shareAppointment.id)}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => copy(publicMagicUrl(shareAppointment.id), 'Magic link')}>Copy link</Button>
              <Button onClick={() => window.open(buildWaMeUrl(shareAppointment.data.guest_phone ?? '', `Booking link: ${publicMagicUrl(shareAppointment.id)}`), '_blank', 'noopener,noreferrer')}>
                Share on WhatsApp
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-[var(--pbn-text-muted)]">No booking to share yet. Add an appointment first.</p>
        )}
      </Sheet>

      <InstallPrompt />
    </DashboardLayout>
  );
}