import { useCallback, useEffect, useState } from 'react';
import DashboardLayout from '../../../components/DashboardLayout';
import { Button, Card, Input } from '../../../components/primitives';
import { getAuthToken } from '../../../utils/authToken';

const API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` });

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

  const load = useCallback(async () => {
    try {
      const [m, c, inbox, oauth, oauthConfig] = await Promise.all([
        fetch(`${API_BASE}/api/v1/channels/mail`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/calendar`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/${businessId}/messages?channel=EMAIL`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/oauth/accounts`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/channels/oauth/config`, { headers: headers() }),
      ]);
      if (m.ok) setMail((await m.json()).data);
      if (c.ok) setCalendar((await c.json()).data);
      if (inbox.ok) setMessages((await inbox.json()).data || []);
      if (oauth.ok) setOauthAccounts((await oauth.json()).data || []);
      if (oauthConfig.ok) setOauthConfigured(Boolean((await oauthConfig.json()).data?.configured));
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

  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[var(--warm-ink)]">Email & calendar</h1>
          <p className="text-sm text-[var(--soft-stone)]">Bring conversations and meetings onto your client records. Passwords are encrypted at rest.</p>
        </div>
        {error && <p className="text-sm text-[var(--dusty-rose)]">{error}</p>}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[var(--warm-ink)]">📬 Mailbox (IMAP)</h2>
              {mail && <span className="text-xs text-[var(--sage)]">Connected · {mail.email}</span>}
            </div>
            <Input label="Email" value={mailForm.email} onChange={(e: any) => setMailForm({ ...mailForm, email: e.target.value })} />
            <Input label="IMAP host" value={mailForm.imapHost} onChange={(e: any) => setMailForm({ ...mailForm, imapHost: e.target.value })} placeholder="imap.example.com" />
            <div className="grid grid-cols-2 gap-3">
              <Input label="IMAP port" type="number" value={mailForm.imapPort} onChange={(e: any) => setMailForm({ ...mailForm, imapPort: e.target.value })} />
              <Input label="Password / app password" type="password" value={mailForm.imapPassword} onChange={(e: any) => setMailForm({ ...mailForm, imapPassword: e.target.value })} />
            </div>
            <Input label="SMTP host (for sending)" value={mailForm.smtpHost} onChange={(e: any) => setMailForm({ ...mailForm, smtpHost: e.target.value })} />
            <Button variant="primary" disabled={busy || !mailForm.email || !mailForm.imapHost || !mailForm.imapPassword} onClick={() => save('mail', { ...mailForm, businessId })}>
              Save mailbox
            </Button>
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
            <Button variant="primary" disabled={busy || !calForm.calendarUrl || !calForm.username || !calForm.password} onClick={() => save('calendar', { ...calForm, businessId })}>
              Save calendar
            </Button>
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

        <Card className="space-y-3">
          <h2 className="font-bold text-[var(--warm-ink)]">Other providers</h2>
          <p className="text-sm text-[var(--soft-stone)]">
            Any IMAP/CalDAV provider works with an app password in the forms above. You can also push
            inbound email or meetings to <code className="text-xs">{API_BASE}/api/v1/channels/ingest</code>{' '}
            signed with <code className="text-xs">CHANNEL_INGEST_SECRET</code> (HMAC-SHA256 in{' '}
            <code className="text-xs">x-pabandi-signature</code>). No Google account required.
          </p>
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
