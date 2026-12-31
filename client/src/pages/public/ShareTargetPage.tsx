import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Button, Input } from '../../components/primitives';
import { apiClient } from '../../services/api';

/**
 * PWA Share Target receiver (/share-target).
 * When Pabandi is installed to the home screen, sharing a message/URL from
 * WhatsApp or another app lands here so the owner can save it as a guest note
 * or booking inquiry. Never auto-sends outbound messages.
 */
export default function ShareTargetPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialTitle = searchParams.get('title') || '';
  const initialText = searchParams.get('text') || '';
  const initialUrl = searchParams.get('url') || '';

  const [guestName, setGuestName] = useState(initialTitle || '');
  const [note, setNote] = useState([initialText, initialUrl].filter(Boolean).join('\n'));
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  async function saveAsGuestNote(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim() && !guestName.trim()) return;
    setSaving(true);
    setStatusMsg('');
    try {
      await apiClient.post('/crm/clients', {
        name: guestName.trim() || 'WhatsApp Shared Lead',
        notes: note.trim(),
        source: 'whatsapp_share_target',
      });
      setStatusMsg('Saved to your clients & notes. Redirecting to workspace…');
      setTimeout(() => navigate('/contact/salon', { replace: true }), 1200);
    } catch (err: any) {
      setStatusMsg(err?.response?.data?.error || 'Sign in to your business workspace to save shared notes.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#fbf8f3] text-[#0b1b1e] flex items-center justify-center p-4">
      <Helmet>
        <title>Save Shared Note | Pabandi</title>
      </Helmet>

      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-lg space-y-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-teal-700">
            Pabandi Share Target
          </p>
          <h1 className="text-2xl font-bold mt-1">Save shared inquiry or guest note</h1>
          <p className="text-sm text-slate-600 mt-1">
            Review the content shared from your device and save it as a guest note. Pabandi never auto-sends outbound messages.
          </p>
        </div>

        {statusMsg ? (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm text-teal-900" role="status">
            {statusMsg}
          </div>
        ) : null}

        <form onSubmit={saveAsGuestNote} className="space-y-3">
          <Input
            label="Guest / Client name"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="e.g. Ayesha Khan"
          />
          <label className="block text-sm font-medium">
            Shared message / link
            <textarea
              rows={5}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm"
              placeholder="Shared WhatsApp text or booking reference…"
              required
            />
          </label>

          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save guest note'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => navigate('/contact/salon')}>
              Cancel
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
