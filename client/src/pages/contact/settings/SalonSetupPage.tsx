import { useEffect, useState } from 'react';
import DashboardLayout from '../../../components/DashboardLayout';
import { Card } from '../../../components/primitives/Card';
import { Button } from '../../../components/primitives/Button';
import { Input } from '../../../components/primitives/Input';
import { ClaySelect } from '../../../components/primitives/ClaySelect';
import { apiClient } from '../../../services/api';

const WALLET_PROVIDERS = ['Meezan', 'HBL', 'JazzCash', 'EasyPaisa', 'Raast / Bank', 'Other'];
const DEPOSIT_RULES = ['No deposit', 'PKR deposit at booking', 'PKR deposit 24h before', 'Full payment at booking', 'Flexible'];

type ServiceRow = {
  service_name: string;
  category: string;
  price_pkr: number;
  duration_min: number;
  deposit_rule: string;
  active: boolean;
};

const blankService = (): ServiceRow => ({
  service_name: '',
  category: 'Hair',
  price_pkr: 0,
  duration_min: 30,
  deposit_rule: 'No deposit',
  active: true,
});

export default function SalonSetupPage() {
  const [profile, setProfile] = useState<any>({});
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [claimPhone, setClaimPhone] = useState('');
  const [claimPin, setClaimPin] = useState('');
  const [claimLink, setClaimLink] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimMessage, setClaimMessage] = useState('');

  const merchant = profile?.merchantDeposit ?? {};

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [profileRes, servicesRes] = await Promise.all([
          apiClient.get('/salon/profile'),
          apiClient.get('/salon/services'),
        ]);
        if (!active) return;
        const profileData = profileRes.data?.data?.profile ?? {};
        setProfile(profileData);
        const loaded: ServiceRow[] = (servicesRes.data?.data?.services ?? []).slice(0, 5).map((record: any) => ({
          service_name: String(record.data?.service_name ?? ''),
          category: String(record.data?.category ?? 'Hair'),
          price_pkr: Number(record.data?.price_pkr ?? 0),
          duration_min: Number(record.data?.duration_min ?? 30),
          deposit_rule: String(record.data?.deposit_rule ?? 'No deposit'),
          active: record.data?.active !== false,
        }));
        while (loaded.length < 5) loaded.push(blankService());
        setServices(loaded);
      } catch (err: any) {
        if (active) setMessage(err?.response?.data?.error ?? 'Could not load salon setup.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  function updateMerchant(key: string, value: string) {
    setProfile((prev: any) => ({ ...prev, merchantDeposit: { ...(prev.merchantDeposit ?? {}), [key]: value } }));
  }

  function updateService(index: number, key: keyof ServiceRow, value: any) {
    setServices((prev) => prev.map((item, i) => (i === index ? { ...item, [key]: value } : item)));
  }

  async function generateClaim(event: React.MouseEvent) {
    event.preventDefault();
    setClaimBusy(true);
    setClaimMessage('');
    setClaimLink('');
    try {
      const response = await apiClient.post('/salon/owner-claim', {
        ...(claimPhone ? { phone: claimPhone } : {}),
        ...(claimPin ? { pin: claimPin } : {}),
      });
      const data = response.data?.data;
      if (!data?.link) throw new Error('Could not create the claim link.');
      setClaimLink(data.link);
      setClaimMessage(claimPhone
        ? `One-time link and PIN created. Share both by WhatsApp. The link expires in 20 minutes and can be used once.`
        : 'One-time link created. Send it to the owner by WhatsApp. The link expires in 20 minutes and can be used once.');
    } catch (err: any) {
      setClaimMessage(err?.response?.data?.error ?? 'Could not create the claim link.');
    } finally {
      setClaimBusy(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const trimmed = services.filter((service) => service.service_name.trim());
      if (trimmed.length === 0) throw new Error('Add at least one service.');
      const nextProfile = {
        ...profile,
        merchantDeposit: {
          ...merchant,
          accountTitle: String(merchant.accountTitle ?? '').trim(),
          raastId: String(merchant.raastId ?? '').trim(),
          iban: String(merchant.iban ?? '').trim(),
          jazzCash: String(merchant.jazzCash ?? '').trim(),
          easyPaisa: String(merchant.easyPaisa ?? '').trim(),
          walletProvider: profile.walletProvider ?? 'Raast / Bank',
          walletNumber: String(profile.walletNumber ?? '').trim(),
        },
      };
      const profileRes = await apiClient.put('/salon/profile', { profile: nextProfile });
      const savedProfile = profileRes.data?.data?.profile ?? nextProfile;
      const servicesRes = await apiClient.put('/salon/services', { services: trimmed });
      setProfile(savedProfile);
      setServices((servicesRes.data?.data?.services ?? trimmed).slice(0, 5).map((record: any) => ({
        service_name: String(record.data?.service_name ?? ''),
        category: String(record.data?.category ?? 'Hair'),
        price_pkr: Number(record.data?.price_pkr ?? 0),
        duration_min: Number(record.data?.duration_min ?? 30),
        deposit_rule: String(record.data?.deposit_rule ?? 'No deposit'),
        active: record.data?.active !== false,
      })));
      setSavedAt(new Date().toISOString());
      setMessage('Salon setup saved. New salon appointment magic links are live with these merchant details and services.');
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? 'Could not save salon setup.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
        <div className="max-w-3xl mx-auto p-8 text-sm text-[var(--soft-stone)]">Loading salon setup…</div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3 clay-heading pb-2">
          <div>
            <h1 className="text-2xl font-bold text-[var(--warm-ink)]">Salon &amp; Beauty Setup</h1>
            <p className="text-sm text-[var(--soft-stone)] mt-0.5">One place for merchant payment details and your top services.</p>
          </div>
          <Button type="submit" form="salon-setup-form" disabled={saving}>
            {saving ? 'Saving…' : 'Save setup'}
          </Button>
        </div>

        {message ? (
          <div className={`rounded-xl border p-3 text-sm ${message.includes('saved') ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
            {message}
          </div>
        ) : null}

        {savedAt ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <span className="font-semibold">Live.</span> New salon appointment links use these details at /b/&lt;appointment id&gt;. Existing links keep their current deposit state.
          </div>
        ) : null}

        <form id="salon-setup-form" onSubmit={save} className="space-y-6">
          <Card className="space-y-4">
            <h2 className="text-lg font-bold text-[var(--warm-ink)]">Merchant account</h2>
            <p className="text-sm text-[var(--soft-stone)]">This is the account the guest pays directly. Pabandi never holds or fronts PKR.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Account title" value={merchant.accountTitle ?? ''} onChange={(e) => updateMerchant('accountTitle', e.target.value)} placeholder="Glow Beauty Studio" />
              <ClaySelect label="Account / payment provider" value={profile.walletProvider ?? 'Raast / Bank'} options={WALLET_PROVIDERS.map((value) => ({ value, label: value }))} onChange={(value) => setProfile((prev: any) => ({ ...prev, walletProvider: value }))} />
              <Input label="Raast ID" value={merchant.raastId ?? ''} onChange={(e) => updateMerchant('raastId', e.target.value)} placeholder="0300-1234567" />
              <Input label="IBAN" value={merchant.iban ?? ''} onChange={(e) => updateMerchant('iban', e.target.value)} placeholder="PK36..." />
              <Input label="JazzCash number" value={merchant.jazzCash ?? ''} onChange={(e) => updateMerchant('jazzCash', e.target.value)} placeholder="0300-1234567" />
              <Input label="EasyPaisa number" value={merchant.easyPaisa ?? ''} onChange={(e) => updateMerchant('easyPaisa', e.target.value)} placeholder="0300-1234567" />
              <Input className="sm:col-span-2" label="Mobile number" value={profile.walletNumber ?? ''} onChange={(e) => setProfile((prev: any) => ({ ...prev, walletNumber: e.target.value }))} placeholder="For JazzCash / EasyPaisa / other transfer apps" />
            </div>
          </Card>

          <Card className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--warm-ink)]">Owner claim link</h2>
                <p className="text-sm text-[var(--soft-stone)]">Create a one-time owner login link. It expires in 20 minutes, can be used once, and is tied to this business. No Google, Meta, WhatsApp API or social login is needed.</p>
              </div>
              <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-900">20 min · single use</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3">
              <Input label="Owner phone (optional)" value={claimPhone} onChange={(e) => setClaimPhone(e.target.value)} placeholder="0300-1234567" />
              <Input label="PIN (optional)" value={claimPin} onChange={(e) => setClaimPin(e.target.value)} placeholder="Leave blank to generate" />
              <Button type="button" onClick={generateClaim} disabled={claimBusy} className="self-end">
                {claimBusy ? 'Creating…' : 'Create claim link'}
              </Button>
            </div>
            {claimMessage ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{claimMessage}</div> : null}
            {claimLink ? (
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[var(--soft-stone)]">Claim link</label>
                <textarea readOnly value={claimLink} rows={2} className="w-full rounded-xl border border-[rgba(191,179,163,0.35)] bg-white/60 p-3 text-xs break-all" />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" onClick={() => navigator.clipboard?.writeText(claimLink).then(() => setClaimMessage('Claim link copied.'))}>Copy link</Button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`Owner claim link for ${merchant.accountTitle || 'the salon'}: ${claimLink}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[40px] items-center rounded-xl border border-[rgba(191,179,163,0.4)] px-3 text-sm font-semibold text-[var(--warm-ink)] hover:bg-white/60"
                  >
                    Share on WhatsApp
                  </a>
                </div>
              </div>
            ) : null}
          </Card>

          <Card className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--warm-ink)]">Top 5 services</h2>
                <p className="text-sm text-[var(--soft-stone)]">Price, duration and deposit rule. Save to enable the public booking/magic-link flow.</p>
              </div>
              <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">{services.filter((s) => s.service_name.trim()).length}/5</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-[var(--soft-stone)]">
                    <th className="py-2">Service</th>
                    <th className="py-2">Category</th>
                    <th className="py-2">Price PKR</th>
                    <th className="py-2">Minutes</th>
                    <th className="py-2">Deposit rule</th>
                    <th className="py-2">Active</th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((service, index) => (
                    <tr key={index} className="border-t border-[rgba(191,179,163,0.18)] align-middle">
                      <td className="py-2 pr-2"><Input value={service.service_name} onChange={(e) => updateService(index, 'service_name', e.target.value)} placeholder="Girls haircut" /></td>
                      <td className="py-2 pr-2"><ClaySelect value={service.category} options={['Bridal', 'Party Makeup', 'Hair', 'Color', 'Skin', 'Nails', 'Waxing'].map((v) => ({ value: v, label: v }))} onChange={(value) => updateService(index, 'category', value)} /></td>
                      <td className="py-2 pr-2"><Input type="number" min={0} value={Number(service.price_pkr)} onChange={(e) => updateService(index, 'price_pkr', Number(e.target.value))} /></td>
                      <td className="py-2 pr-2"><Input type="number" min={0} value={Number(service.duration_min)} onChange={(e) => updateService(index, 'duration_min', Number(e.target.value))} /></td>
                      <td className="py-2 pr-2"><ClaySelect value={service.deposit_rule} options={DEPOSIT_RULES.map((v) => ({ value: v, label: v }))} onChange={(value) => updateService(index, 'deposit_rule', value)} /></td>
                      <td className="py-2"><input type="checkbox" checked={service.active} onChange={(e) => updateService(index, 'active', e.target.checked)} className="h-4 w-4" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save setup'}</Button>
            <Button type="button" variant="secondary" onClick={() => setMessage('Changes are only saved when you press Save setup.')}>Undo</Button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}