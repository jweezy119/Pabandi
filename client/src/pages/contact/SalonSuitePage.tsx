import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import DashboardLayout from '../../components/DashboardLayout';
import InstallPrompt from '../../components/InstallPrompt';
import { Button, Modal, EmptyState, Input, ClaySelect } from '../../components/primitives';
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
        deposit_status: 'Pending',
        payment_mode: form.payment_mode,
        deposit_amount: Number(form.deposit_amount) || 0,
        deposit_paid: false,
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

  if (loading) {
    return (
      <DashboardLayout osName="Contact OS" osIcon="C" osColor="#C77B9B">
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
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="#C77B9B">
      <div className="mx-auto max-w-7xl p-4 md:p-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B98AA8]">Salon &amp; Beauty</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900 md:text-3xl">Today / Chair Board</h1>
            <p className="mt-1 text-sm text-slate-600">Guests, chairs, protected deposits and waitlist recovery in one calm view.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
              aria-label="Board date"
            />
            <a href="/contact/salon/crud" className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Menu / guests</a>
            <a href="/contact/settings/salon-setup" className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Setup</a>
            <a href="/contact/settings" className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Settings</a>
            <Button onClick={() => setCreateOpen(true)}>New appointment</Button>
            {!applied ? <Button variant="secondary" onClick={() => setApplyOpen(true)}>Apply Salon suite</Button> : null}
          </div>
        </div>

        {message ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            {message}
            <button className="ml-3 text-xs font-semibold text-[#1a73e8]" onClick={() => setMessage('')}>Dismiss</button>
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
                  className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold ${tab === key ? 'border-[#1a73e8] text-[#1a73e8]' : 'border-transparent text-slate-600'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'today' ? (
              <div className="mt-4 space-y-4">
                {grouped.length === 0 ? (
                  <EmptyState
                    icon="🪑"
                    title="No chairs on this date"
                    description="Add an appointment or move the date. Cash-at-salon slots still lock when the guest confirms."
                    actionText="Add appointment"
                    actionLabel="Add"
                    onAction={() => setCreateOpen(true)}
                  />
                ) : (
                  grouped.map(([stylist, items]) => (
                    <section key={stylist} className="rounded-2xl border border-slate-200 bg-white">
                      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                        <h2 className="font-semibold text-slate-900">{stylist}</h2>
                        <span className="text-xs text-slate-500">{items.length} booked</span>
                      </div>
                      <div className="grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-3">
                        {items.map((appointment: any) => (
                          <article key={appointment.id} className="rounded-xl border border-slate-200 p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-slate-900">{appointment.data.guest_name || 'Guest'}</p>
                                <p className="text-sm text-slate-600">{appointment.data.service || 'Service'}</p>
                              </div>
                              <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass(appointment.status)}`}>{appointment.status}</span>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                              <span className="font-semibold">{appointment.start_time || '—'}</span>
                              <span className="text-slate-400">·</span>
                              <span>{appointment.data.stylist || 'TBD stylist'}</span>
                              <span className="text-slate-400">·</span>
                              <span>{appointment.data.chair || 'TBD chair'}</span>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${depositClass(appointment.depositStatus)}`}>
                                {appointment.depositStatus === 'No deposit' ? 'No deposit' : appointment.depositStatus}
                              </span>
                              {appointment.bridal ? <span className="rounded-full border border-fuchsia-200 bg-fuchsia-50 px-2 py-0.5 text-xs font-semibold text-fuchsia-800">Bridal priority</span> : null}
                              {appointment.recoveredByWaitlist ? <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">Recovered by waitlist</span> : null}
                            </div>
                            <div className="mt-3 flex flex-wrap gap-2">
                              <Button size="sm" variant="secondary" onClick={() => setWaOpen(appointment)}>WhatsApp</Button>
                              <Button size="sm" variant="secondary" onClick={() => runAction(appointment.id, 'mark_arrived')}>Arrived</Button>
                              <Button size="sm" variant="secondary" onClick={() => runAction(appointment.id, 'in_chair')}>In chair</Button>
                              {appointment.canManage ? <Button size="sm" variant="secondary" onClick={() => setDepositOpen(appointment)}>Deposit</Button> : null}
                              {appointment.canManage ? <Button size="sm" variant="secondary" onClick={() => setCompleteOpen(appointment)}>Complete + cash</Button> : null}
                              {appointment.canManage ? <Button size="sm" variant="danger" onClick={() => setCancelOpen(appointment)}>Cancel</Button> : null}
                            </div>
                          </article>
                        ))}
                      </div>
                    </section>
                  ))
                )}
              </div>
            ) : null}

            {tab === 'bridal' ? (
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

            {tab === 'waitlist' ? (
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

            {tab === 'monetization' ? (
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

      <Modal isOpen={applyOpen} onClose={() => setApplyOpen(false)} title="Apply Salon & Beauty suite">
        <div className="space-y-3 text-sm text-slate-700">
          <p>This creates seven idempotent objects: Guests, Service Menu, Appointments, Stylists &amp; Chairs, Bridal &amp; Events, Waitlist and Reminders.</p>
          <p>Re-applying reuses existing objects and records; it will not duplicate them.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={applySuite}>Apply suite</Button>
            <Button variant="secondary" onClick={() => setApplyOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="New appointment">
        <form onSubmit={(e) => { e.preventDefault(); createAppointment(); }} className="space-y-3">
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
            <Input label="Deposit PKR" type="number" value={form.deposit_amount} onChange={(e) => updateForm('deposit_amount', e.target.value)} />
            <ClaySelect label="Payment mode" value={form.payment_mode} options={selectOptions(PAYMENT_MODES)} onChange={(value) => updateForm('payment_mode', value)} />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.bridal_priority} onChange={(e) => updateForm('bridal_priority', e.target.checked)} />
              Bridal priority
            </label>
            <Input label="Ref code" value={form.ref_code} onChange={(e) => updateForm('ref_code', e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Add appointment</Button>
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(waOpen)} onClose={() => setWaOpen(null)} title="Send WhatsApp link">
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
      </Modal>

      <Modal isOpen={Boolean(depositOpen)} onClose={() => setDepositOpen(null)} title="Protected deposit details">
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
      </Modal>

      <Modal isOpen={Boolean(cancelOpen)} onClose={() => setCancelOpen(null)} title="Cancel and recover slot">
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
      </Modal>

      <Modal isOpen={Boolean(claimOpen)} onClose={() => setClaimOpen(null)} title="Offer a slot">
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
      </Modal>

      <Modal isOpen={Boolean(completeOpen)} onClose={() => setCompleteOpen(null)} title="Complete & cash receipt">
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
      </Modal>

      <InstallPrompt />
    </DashboardLayout>
  );
}