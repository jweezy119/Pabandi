import { useCallback, useEffect, useState } from 'react';
import DashboardLayout from '../../../components/DashboardLayout';
import { Button, Card, Input } from '../../../components/primitives';
import { getAuthToken } from '../../../utils/authToken';

const API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';
function authHeaders() {
  const token = getAuthToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}
const headers = authHeaders;

const PROVIDER_PRESETS: Record<string, { label: string; imapHost: string; imapPort: string; smtpHost: string; smtpPort: string; appPassword: string }> = {
  gmail: {
    label: 'Gmail', imapHost: 'imap.gmail.com', imapPort: '993',
    smtpHost: 'smtp.gmail.com', smtpPort: '465', appPassword: 'app-password',
  },
  outlook: {
    label: 'Outlook / Microsoft', imapHost: 'outlook.office365.com', imapPort: '993',
    smtpHost: 'smtp.office365.com', smtpPort: '587', appPassword: 'app-password',
  },
  zoho: {
    label: 'Zoho', imapHost: 'imap.zoho.com', imapPort: '993',
    smtpHost: 'smtp.zoho.com', smtpPort: '465', appPassword: 'app-password',
  },
  yahoo: {
    label: 'Yahoo', imapHost: 'imap.mail.yahoo.com', imapPort: '993',
    smtpHost: 'smtp.mail.yahoo.com', smtpPort: '465', appPassword: 'app-password',
  },
  custom: {
    label: 'Custom', imapHost: '', imapPort: '993',
    smtpHost: '', smtpPort: '587', appPassword: '',
  },
};

const HMAC_EXAMPLE = `# 1) Build the exact raw body your server received (do not re-stringify it).
BODY='{"businessId":"business_123","customerId":"client_456","channel":"EMAIL","body":"Hello from Zapier"}'

# 2) Create a current Unix timestamp (seconds).
TS=$(date +%s)

# 3) Sign "timestamp.rawBody" — the timestamp is part of the signed string.
SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$CHANNEL_INGEST_SECRET" -hex | awk '{print $2}')

# 4) Send it. Headers must match the signature.
curl -X POST https://api.pabandi.com/api/v1/channels/ingest \\
  -H 'Content-Type: application/json' \\
  -H "x-pabandi-signature: $SIG" \\
  -H "x-pabandi-timestamp: $TS" \\
  -d "$BODY"`;

export function ChannelsSettingsPage() {
  const [mail, setMail] = useState<any>(null);
  const [calendar, setCalendar] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [oauthAccounts, setOauthAccounts] = useState<any[]>([]);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const businessId = localStorage.getItem('businessId') || '';

  const [mailForm, setMailForm] = useState({
    email: '', imapHost: '', imapPort: '993', imapPassword: '',
    smtpHost: '', smtpPort: '587', smtpPassword: '',
  });
  const [calForm, setCalForm] = useState({ name: 'Calendar', calendarUrl: '', username: '', password: '' });
  const [provider, setProvider] = useState('gmail');
  const [secret, setSecret] = useState<string | null>(null);
  const [hasSecret, setHasSecret] = useState(false);
  const [secretRotatedAt, setSecretRotatedAt] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [assets, setAssets] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const [m, c, inbox, oauth, oauthConfig, secretInfo, ingestDeliveries, settings] = await Promise.all([
        fetch(`${API_BASE}/api/v1/channels/mail`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/calendar`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/${businessId}/messages?channel=EMAIL`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/oauth/accounts`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/oauth/config`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/ingest/secret`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/ingest/deliveries`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/settings/business`, { headers: headers() }),
      ]);
      if (m.ok) setMail((await m.json()).data);
      if (c.ok) setCalendar((await c.json()).data);
      if (inbox.ok) setMessages((await inbox.json()).data || []);
      if (oauth.ok) setOauthAccounts((await oauth.json()).data || []);
      if (oauthConfig.ok) setOauthConfigured(Boolean((await oauthConfig.json()).data?.configured));
      if (secretInfo.ok) {
        const info = (await secretInfo.json()).data || {};
        setHasSecret(Boolean(info.hasSecret));
        setSecretRotatedAt(info.rotatedAt ? new Date(info.rotatedAt).toLocaleString() : null);
      }
      if (ingestDeliveries.ok) setDeliveries((await ingestDeliveries.json()).data || []);
      if (settings.ok) setAssets((await settings.json()).data || null);
    } catch {
      setError('Could not load channel settings.');
    }
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);

  const save = async (path: string, body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/channels/${path}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
      if (!res.ok) throw new Error(String(res.status));
      await load();
    } catch {
      setError('Could not save. Check the details and try again.');
    } finally { setBusy(false); }
  };

  const sync = async () => {
    setBusy(true);
    try {
      await fetch(`${API_BASE}/api/v1/channels/sync`, {
        method: 'POST', headers: headers(), body: JSON.stringify({ businessId }),
      });
      await load();
    } catch { setError('Sync failed.'); } finally { setBusy(false); }
  };

  const applyPreset = (next: string) => {
    setProvider(next);
    const preset = PROVIDER_PRESETS[next];
    if (!preset) return;
    setMailForm((prev) => ({
      ...prev,
      imapHost: preset.imapHost || prev.imapHost,
      imapPort: preset.imapPort || prev.imapPort,
      smtpHost: preset.smtpHost || prev.smtpHost,
      smtpPort: preset.smtpPort || prev.smtpPort,
    }));
  };

  const rotateSecret = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/channels/ingest/secret`, {
        method: 'POST', headers: headers(), body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      setSecret(body.data?.secret || null);
      setHasSecret(true);
      setSecretRotatedAt(new Date().toLocaleString());
      setTestResult('Secret rotated. The old secret no longer signs requests.');
      await load();
    } catch {
      setError('Could not rotate the ingest secret.');
    } finally { setBusy(false); }
  };

  const sendTest = async () => {
    setBusy(true);
    setError(null);
    setTestResult(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/channels/ingest/test`, {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ channel: 'EMAIL', body: 'This is a Pabandi test webhook.' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || String(res.status));
      setTestResult('Test webhook accepted. Check the delivery log below.');
      await load();
    } catch (err: any) {
      setTestResult(`Test failed: ${err?.message || 'unknown error'}`);
    } finally { setBusy(false); }
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 2200);
    } catch {
      setError('Could not copy. Select the text and copy it manually.');
    }
  };

  const mailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mailForm.email)
    && Boolean(mailForm.imapHost)
    && Boolean(mailForm.imapPassword);
  const calValid = Boolean(calForm.calendarUrl)
    && /^https:\/\//i.test(calForm.calendarUrl)
    && Boolean(calForm.username)
    && Boolean(calForm.password);
  const setupConnected = [
    Boolean(assets?.logoUrl || assets?.name),
    Boolean(assets?.website || assets?.domain),
    Boolean(mail || calendar),
    hasSecret,
    Boolean(assets?.paymentConnected),
    Boolean(assets?.smsConnected || assets?.whatsappConnected),
  ].filter(Boolean).length;

  const openSetupItem = (href: string) => {
    if (href.startsWith('#')) {
      document.getElementById('webhook-ingest')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.location.href = href;
    }
  };

  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[var(--warm-ink)]">Email & calendar</h1>
          <p className="text-sm text-[var(--soft-stone)]">Bring conversations and meetings onto your client records. Passwords are encrypted at rest.</p>
        </div>
        {error && <p className="text-sm text-[var(--dusty-rose)]">{error}</p>}

        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-[var(--warm-ink)]">Company Setup / Assets</h2>
              <p className="text-xs text-[var(--soft-stone)]">Everything a new customer might ask you to connect. Tap anything not connected yet.</p>
            </div>
            <span className="rounded-full bg-[var(--warm-sand)] px-3 py-1 text-xs font-bold text-[var(--warm-ink)]">
              {setupConnected} of 6 connected
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[
              { label: 'Logo & brand', detail: 'Upload a logo and set your display name', connected: Boolean(assets?.logoUrl || assets?.name), href: '/contact/settings/profile', icon: 'image' },
              { label: 'Website / domain', detail: 'The domain customers see in invoices', connected: Boolean(assets?.website || assets?.domain), href: '/contact/settings/profile', icon: 'public' },
              { label: 'Email & calendar', detail: 'Inbound mail and meetings on client records', connected: Boolean(mail || calendar), href: '/contact/settings/channels', icon: 'mail' },
              { label: 'Webhook ingest', detail: 'Signed URL and secret for other tools', connected: hasSecret, href: '#webhook-ingest', icon: 'webhook' },
              { label: 'Payment keys / status', detail: 'Deposit and invoicing setup', connected: Boolean(assets?.paymentConnected), href: '/contact/settings/payment', icon: 'payments' },
              { label: 'SMS / WhatsApp status', detail: 'Notifications and delivery status', connected: Boolean(assets?.smsConnected || assets?.whatsappConnected), href: '/contact/settings/channels', icon: 'sms' },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => openSetupItem(item.href)}
                className="flex items-center gap-3 rounded-xl border border-[var(--warm-sand)] bg-[var(--cream)] p-3 text-left transition-colors hover:border-[var(--clay)]"
              >
                <span className="material-symbols-outlined text-[var(--clay)]">{item.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-[var(--warm-ink)]">{item.label}</span>
                  <span className="block text-xs text-[var(--soft-stone)]">{item.detail}</span>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${item.connected ? 'bg-[var(--sage)]/15 text-[var(--sage)]' : 'bg-[var(--warm-sand)] text-[var(--soft-stone)]'}`}>
                  {item.connected ? 'Connected' : 'Not connected'}
                </span>
              </button>
            ))}
          </div>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[var(--warm-ink)]">📬 Mailbox (IMAP)</h2>
              {mail && <span className="text-xs text-[var(--sage)]">Connected · {mail.email}</span>}
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--warm-ink)]">Provider</span>
              <select
                value={provider}
                onChange={(e) => applyPreset(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[var(--pab-input-border)] bg-[var(--pab-input-bg)] px-3 text-[var(--warm-ink)]"
              >
                {Object.entries(PROVIDER_PRESETS).map(([key, preset]) => (
                  <option key={key} value={key}>{preset.label}</option>
                ))}
              </select>
            </label>
            {PROVIDER_PRESETS[provider]?.appPassword === 'app-password' && (
              <div className="rounded-xl bg-[var(--warm-sand)]/60 p-3 text-xs leading-relaxed text-[var(--soft-stone)]">
                <strong className="text-[var(--warm-ink)]">App password needed.</strong>{' '}
                {provider === 'gmail'
                  ? 'Enable 2-Step Verification, then create an App Password at Google Account → Security. Use that 16-character password here; your normal Google password will not work.'
                  : provider === 'outlook'
                    ? 'Use an app password created in Microsoft 365 / Outlook security settings if your admin allows it, or OAuth connect below. SMTP/IMAP must be enabled by your administrator.'
                    : 'Create an app password in your provider’s security settings. Use it here instead of your main account password.'}
              </div>
            )}
            <Input label="Email" value={mailForm.email} onChange={(e: any) => setMailForm({ ...mailForm, email: e.target.value })} placeholder="you@example.com" />
            <Input label="IMAP host" value={mailForm.imapHost} onChange={(e: any) => setMailForm({ ...mailForm, imapHost: e.target.value })} placeholder={PROVIDER_PRESETS[provider]?.imapHost || 'imap.example.com'} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="IMAP port" type="number" value={mailForm.imapPort} onChange={(e: any) => setMailForm({ ...mailForm, imapPort: e.target.value })} />
              <Input label="Password / app password" type="password" value={mailForm.imapPassword} onChange={(e: any) => setMailForm({ ...mailForm, imapPassword: e.target.value })} autoComplete="new-password" />
            </div>
            <Input label="SMTP host (for sending)" value={mailForm.smtpHost} onChange={(e: any) => setMailForm({ ...mailForm, smtpHost: e.target.value })} placeholder={PROVIDER_PRESETS[provider]?.smtpHost || 'smtp.example.com'} />
            <Input label="SMTP port" type="number" value={mailForm.smtpPort} onChange={(e: any) => setMailForm({ ...mailForm, smtpPort: e.target.value })} />
            <Button variant="primary" disabled={busy || !mailValid} onClick={() => save('mail', { ...mailForm, businessId })}>
              {busy ? 'Saving…' : 'Save mailbox'}
            </Button>
            {!mailValid && <p className="text-xs text-[var(--soft-stone)]">Add a valid email, IMAP host and app password to save.</p>}
            {mail?.lastError && <p className="text-xs text-[var(--dusty-rose)]">Last error: {mail.lastError}</p>}
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[var(--warm-ink)]">📅 Calendar (CalDAV)</h2>
              {calendar && <span className="text-xs text-[var(--sage)]">Connected · {calendar.name}</span>}
            </div>
            <Input label="Name" value={calForm.name} onChange={(e: any) => setCalForm({ ...calForm, name: e.target.value })} />
            <Input label="Calendar URL" value={calForm.calendarUrl} onChange={(e: any) => setCalForm({ ...calForm, calendarUrl: e.target.value })} placeholder="https://…/caldav/…/" />
            <Input label="Username" value={calForm.username} onChange={(e: any) => setCalForm({ ...calForm, username: e.target.value })} />
            <Input label="Password / app password" type="password" value={calForm.password} onChange={(e: any) => setCalForm({ ...calForm, password: e.target.value })} />
            <Button variant="primary" disabled={busy || !calValid} onClick={() => save('calendar', { ...calForm, businessId })}>
              {busy ? 'Saving…' : 'Save calendar'}
            </Button>
            {!calValid && <p className="text-xs text-[var(--soft-stone)]">Use an https CalDAV URL, your username and app password.</p>}
            {calendar?.lastError && <p className="text-xs text-[var(--dusty-rose)]">Last error: {calendar.lastError}</p>}
          </Card>
        </div>

        {oauthConfigured && (
        <Card className="space-y-3">
          <h2 className="font-bold text-[var(--warm-ink)]">One-tap Google connect</h2>
          <p className="text-sm text-[var(--soft-stone)]">No app passwords. Gmail and Calendar tokens are encrypted at rest.</p>
          <div className="flex flex-wrap gap-2">
            {(['google_gmail', 'google_calendar'] as const).map((provider) => (
              <a
                key={provider}
                href={`${API_BASE}/api/v1/channels/oauth/${provider}/start?businessId=${encodeURIComponent(businessId)}`}
                className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--clay)] px-4 text-sm font-semibold text-[var(--pab-on-accent)]"
              >
                Connect {provider === 'google_gmail' ? 'Gmail' : 'Google Calendar'}
              </a>
            ))}
          </div>
          {oauthAccounts.length > 0 && (
            <div className="space-y-1">
              {oauthAccounts.map((account) => (
                <div key={account.id} className="flex items-center justify-between rounded-xl bg-[var(--cream)] p-3 text-sm">
                  <span className="text-[var(--warm-ink)]">
                    {account.provider === 'google_gmail' ? 'Gmail' : 'Calendar'} · {account.email || 'Connected'}
                    {account.lastError ? ` · ${account.lastError}` : ''}
                  </span>
                  <button
                    onClick={async () => {
                      await fetch(`${API_BASE}/api/v1/channels/oauth/${account.id}`, { method: 'DELETE', headers: headers() });
                      await load();
                    }}
                    className="min-h-[40px] min-w-[40px] text-[var(--dusty-rose)]"
                    aria-label="Disconnect"
                  >✕</button>
                </div>
              ))}
            </div>
          )}
        </Card>
        )}

        <Card className="space-y-3" id="webhook-ingest">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-[var(--warm-ink)]">Webhook &amp; Inbound Ingest</h2>
              <p className="text-sm text-[var(--soft-stone)]">
                Send inbound email or meetings from Zapier, Make, n8n or your own worker. Requests are signed with HMAC-SHA256.
              </p>
            </div>
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${hasSecret ? 'bg-[var(--sage)]/15 text-[var(--sage)]' : 'bg-[var(--warm-sand)] text-[var(--soft-stone)]'}`}>
              {hasSecret ? 'Secret active' : 'No secret yet'}
            </span>
          </div>

          <div className="rounded-xl border border-[var(--warm-sand)] bg-[var(--cream)] p-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--soft-stone)]">Ingest URL</p>
            <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="min-w-0 flex-1 break-all rounded-lg bg-[var(--warm-sand)] px-3 py-2 text-xs text-[var(--warm-ink)]">
                {API_BASE}/api/v1/channels/ingest
              </code>
              <Button variant="secondary" size="sm" onClick={() => copyText(`${API_BASE}/api/v1/channels/ingest`, 'url')}>
                {copied === 'url' ? 'Copied' : 'Copy URL'}
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--warm-sand)] bg-[var(--cream)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--soft-stone)]">CHANNEL_INGEST_SECRET</p>
                <p className="mt-1 text-xs text-[var(--soft-stone)]">
                  {hasSecret ? `Last rotated ${secretRotatedAt || 'recently'}. Shown only when generated or rotated.` : 'Generate a per-business secret. Keep it private; anyone with it can sign events.'}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={rotateSecret} disabled={busy}>
                {busy ? 'Working…' : hasSecret ? 'Rotate secret' : 'Generate secret'}
              </Button>
            </div>
            {secret ? (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-[var(--warm-ink)] px-3 py-2 font-mono text-xs text-[var(--cream)]">{secret}</code>
                <Button variant="secondary" size="sm" onClick={() => copyText(secret, 'secret')}>
                  {copied === 'secret' ? 'Copied' : 'Copy secret'}
                </Button>
              </div>
            ) : hasSecret ? (
              <p className="mt-3 text-xs text-[var(--soft-stone)]">
                Secret is stored encrypted. Generate/rotate again to reveal a new value once; update your sender immediately.
              </p>
            ) : (
              <p className="mt-3 text-xs text-[var(--soft-stone)]">No secret yet. Generate one, then copy it and use it in the example below.</p>
            )}
          </div>

          <div className="rounded-xl border border-[var(--warm-sand)] bg-[var(--cream)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--soft-stone)]">Copyable HMAC-SHA256 example</p>
              <Button variant="ghost" size="sm" onClick={() => copyText(HMAC_EXAMPLE, 'hmac')}>
                {copied === 'hmac' ? 'Copied' : 'Copy example'}
              </Button>
            </div>
            <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-[var(--warm-ink)] p-3 text-[11px] leading-relaxed text-[var(--cream)]">{HMAC_EXAMPLE}</pre>
            <p className="mt-2 text-xs text-[var(--soft-stone)]">
              Headers: <code>Content-Type: application/json</code>, <code>x-pabandi-signature: &lt;hex hmac-sha256&gt;</code>, <code>x-pabandi-timestamp: &lt;unix seconds&gt;</code>.
              Sign <code>timestamp.rawBody</code> exactly as sent; do not re-stringify the body after parsing.
              Pabandi accepts timestamps within ±5 minutes of the server clock.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button variant="primary" onClick={sendTest} disabled={busy || !hasSecret}>
              {busy ? 'Sending…' : 'Send test webhook'}
            </Button>
            {!hasSecret && <span className="text-xs text-[var(--soft-stone)]">Generate a secret before sending a test.</span>}
            {testResult && <span className="text-xs text-[var(--soft-stone)]">{testResult}</span>}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--warm-ink)]">Recent deliveries</h3>
              <Button variant="ghost" size="sm" onClick={load}>Refresh</Button>
            </div>
            {deliveries.length === 0 && <p className="text-sm text-[var(--soft-stone)]">No deliveries yet.</p>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--warm-sand)] text-xs uppercase tracking-wider text-[var(--soft-stone)]">
                    <th className="py-2">Time</th>
                    <th className="py-2">Source</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Response / error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--warm-sand)]/60">
                  {deliveries.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 text-xs text-[var(--soft-stone)]">{new Date(d.createdAt).toLocaleString()}</td>
                      <td className="py-2 text-xs">{d.source === 'test' ? 'Test' : 'Webhook'}</td>
                      <td className={`py-2 text-xs font-bold ${d.status === 'DELIVERED' ? 'text-[var(--sage)]' : 'text-[var(--dusty-rose)]'}`}>{d.status}</td>
                      <td className="py-2 text-xs text-[var(--soft-stone)]">
                        {d.httpStatus ? `HTTP ${d.httpStatus} · ` : ''}{d.responseText || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-[var(--warm-ink)]">Recent email</h2>
            <Button variant="secondary" size="sm" onClick={sync} disabled={busy}>{busy ? 'Syncing…' : 'Sync now'}</Button>
          </div>
          {messages.length === 0 && <p className="text-sm text-[var(--soft-stone)]">No messages yet.</p>}
          {messages.slice(0, 10).map((m) => (
            <div key={m.id} className="rounded-xl bg-[var(--cream)] p-3">
              <p className="text-sm font-semibold text-[var(--warm-ink)]">{m.content.split('\n')[0]}</p>
              <p className="text-xs text-[var(--soft-stone)]">{m.direction} · {m.status} · {new Date(m.createdAt).toLocaleString()}</p>
            </div>
          ))}
        </Card>
      </div>
    </DashboardLayout>
  );
}
