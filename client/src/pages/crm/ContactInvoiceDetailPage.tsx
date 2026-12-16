import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, ClaySkeletonCard } from '../../components/primitives';
import { InvoiceLineItems } from './components/InvoiceLineItems';
import { TrustPanel } from '../../components/TrustPanel';
import { getAuthToken } from '../../utils/authToken';
import { withBusinessId } from '../../utils/businessContext';
import { TermsRecommendationPanel } from './components/TermsRecommendationPanel';
import { InvoiceLineItemsEditor } from './components/InvoiceLineItemsEditor';

const API_ROOT = `${(import.meta.env.VITE_API_URL || 'https://api.pabandi.com').replace(/\/api\/v1\/?$/, '')}/api/v1`;
const CRM_API = `${API_ROOT}/crm`;
const APP_URL = window.location.origin;

async function invoiceApi(path: string, options: RequestInit = {}) {
  const separator = path.includes('?') ? '&' : '?';
  const url = `${API_ROOT}${path}${separator}${withBusinessId().replace(/^\?/, '')}`;
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}`, ...(options.headers || {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || body.message || 'API error');
  }
  return res.json();
}

/**
 * Every CRM call carries the tenant. The server can fall back to the token, but
 * the pages that read businessId from the store or localStorage do not all
 * agree on whether to append it, and a missing param used to surface as a 500.
 */
async function api(path: string, options: RequestInit = {}) {
  const separator = path.includes('?') ? '&' : '?';
  const url = `${CRM_API}${path}${separator}${withBusinessId().replace(/^\?/, '')}`;
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}`, ...(options.headers || {}) },
  });
  if (!res.ok) throw new Error((await res.json()).error || 'API error');
  return res.json();
}

type Metadata = {
  requireEscrow?: boolean;
  transactionHash?: string;
  currency?: string;
  /**
   * Where the payment link came from. 'square-static-link' is the one that
   * matters: Square is not connected for this business, so the link is a
   * fixed-price page and the amount on it may not match the invoice.
   */
  paymentLinkSource?: string;
  paymentLinkWarning?: string;
};

type RailRouting = {
  reasoning: string;
  paymentScore: number;
  clientCountry: string | null;
  candidates: { railId: string; displayName: string; score: number }[];
  termsRecommendation?: {
    tier: string;
    label: string;
    dueInDays: number;
    requireEscrow: boolean;
    reason: string;
    paymentScore: number;
  };
};

export default function ContactInvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [metadata, setMetadata] = useState<Metadata>({});
  const [notesText, setNotesText] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);
  // A status change that failed. Previously every failure on this page was
  // console.error'd, which nobody reads, so a rejected "Mark Paid" looked exactly
  // like a successful one and the invoice kept whatever status it already had.
  const [statusError, setStatusError] = useState<string | null>(null);
  /** The line editor and the notes editor are one edit mode; this tracks which. */
  /**
   * Which part of the draft is being edited. `isEditing` is the modal state;
   * `editingLines` chooses between the line editor and the notes box, so entering
   * Edit lands on the thing that is actually wrong most often.
   */
  const [editingLines, setEditingLines] = useState(true);
  const [routing, setRouting] = useState<RailRouting | null>(null);

  useEffect(() => {
    if (!id) return;
    const fetchInvoice = async () => {
      try {
        const res = await api(`/invoices/${id}`);
        // The API wraps the row in `{ success, data, routing }`; the page
        // state holds the row itself so the render below stays unchanged.
        const data = res.data || res;
        setInvoice(data);
        setRouting(res.routing || null);

        let parsedMeta = {};
        let text = data.notes || '';
        try {
          const parsed = JSON.parse(data.notes || '{}');
          parsedMeta = parsed.metadata || {};
          text = parsed.text || '';
        } catch { }

        setMetadata(parsedMeta);
        setNotesText(text);
        
        setEditForm({
          notes: text,
          dateDue: new Date(data.dateDue).toISOString().split('T')[0]
        });
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchInvoice();
  }, [id]);

  if (loading) return <div className="p-8"><ClaySkeletonCard /></div>;
  if (!invoice) return <div className="p-8">Invoice not found.</div>;

  const [copiedLink, setCopiedLink] = useState(false);

  const handleSend = async () => {
    setSaving(true);
    setStatusError(null);
    try {
      await invoiceApi(`/invoices/${id}/send`, { method: 'POST' });
      const res = await api(`/invoices/${id}`);
      setInvoice(res.data || res);
      setRouting(res.routing || null);
    } catch (err: any) {
      setStatusError(err?.message || 'Could not send invoice.');
    } finally {
      setSaving(false);
    }
  };

  /**
   * Mark paid, or void.
   *
   * The page had exactly two actions — Edit and Send, both draft-only — so there was
   * no way to record that an invoice had been paid without leaving the CRM, and no
   * way to cancel one that was issued in error. `PATCH /invoices/:id/status` has
   * existed the whole time; it was never called from here.
   *
   * It also re-reads the invoice rather than trusting the local copy. The server
   * stamps `paidAt` only on the first transition to paid, so a second press is a
   * no-op there and must not look like a second payment.
   */
  const setStatus = async (status: string) => {
    setSaving(true);
    setStatusError(null);
    try {
      await api(`/invoices/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const res = await api(`/invoices/${id}`);
      setInvoice(res.data || res);
    } catch (err: any) {
      // Surfaced, not console.error'd. A failed status change leaves the invoice
      // looking paid or unpaid depending on nothing, and the person has no way to tell
      // the request failed.
      setStatusError(err?.message || 'Could not update the invoice status.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    setSaving(true);
    setStatusError(null);
    try {
      await invoiceApi(`/invoices/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      const res = await api(`/invoices/${id}`);
      const data = res.data || res;
      setInvoice(data);
      setRouting(res.routing || null);
      let text = data.notes || '';
      try {
        const parsed = JSON.parse(data.notes || '{}');
        text = parsed.text || '';
      } catch { }
      setNotesText(text);
      setIsEditing(false);
    } catch (err: any) {
      setStatusError(err?.message || 'Could not save invoice changes.');
    } finally {
      setSaving(false);
    }
  };

  const isDraft = invoice.status === 'draft';
  // Voiding is deliberately narrower than "not paid": a sent invoice that is merely
  // unpaid is still a live obligation and deleting the button to say so would be
  // wrong. Once it is void there is nothing to collect and nothing to correct.
  // `invoice` is untyped throughout this file, so `status` is `unknown` here. Cast
  // at this one boundary rather than typing the whole invoice shape, which would fix
  // eight unrelated pre-existing errors as a side effect of this change.
  const invoiceStatus = String(invoice.status ?? '');
  const canVoid = ['sent', 'overdue'].includes(invoiceStatus);
  const paymentLink = `${APP_URL}/pay/${invoice.id}`;

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-12 clay-fade">
      {invoice.client && (
        <TrustPanel passportId={(invoice.client as any).passportId} />
      )}

      {/* Above the action buttons: it says what terms to charge before anyone sends
          the invoice, which is the only moment the advice is worth anything. */}
      <TermsRecommendationPanel invoiceId={id!} />
      <div className="flex items-center justify-between mb-4 clay-heading">
        <h2 className="text-xl font-bold text-[var(--warm-ink)]">Invoice {invoice.number}</h2>
        <div className="flex gap-2">
          {isDraft && !isEditing && (
            <Button variant="secondary" onClick={() => { setIsEditing(true); setEditingLines(true); }}>
              Edit lines &amp; notes
            </Button>
          )}
          {isDraft && (
            <Button variant="primary" onClick={handleSend} disabled={saving}>Send Invoice</Button>
          )}
          {!isDraft && invoiceStatus !== 'paid' && invoiceStatus !== 'void' && (
            <>
              <Button variant="primary" onClick={() => setStatus('paid')} disabled={saving}>
                Mark Paid
              </Button>
              {canVoid && (
                <Button variant="ghost" onClick={() => setStatus('void')} disabled={saving}>
                  Void
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Named failure, next to the buttons that caused it. */}
      {statusError && (
        <p role="alert" className="text-sm" style={{ color: 'var(--dusty-rose)' }}>
          {statusError}
        </p>
      )}

      <div className="bg-white rounded-2xl p-6 border border-[var(--soft-stone)]/30 shadow-sm space-y-6">
        <div className="flex justify-between">
          <div>
            <p className="text-sm text-[var(--soft-stone)]">Client</p>
            <p className="font-medium text-[var(--warm-ink)]">{invoice.client?.name}</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-[var(--soft-stone)]">Status</p>
            <span className="px-2 py-1 bg-[var(--clay)]/10 text-[var(--clay)] rounded font-medium text-xs uppercase">{invoice.status}</span>
          </div>
        </div>

        <div>
          <p className="text-sm text-[var(--soft-stone)]">Due Date</p>
          {isEditing ? (
            <input 
              type="date" 
              value={editForm.dateDue} 
              onChange={e => setEditForm({ ...editForm, dateDue: e.target.value })}
              className="mt-1 px-3 py-2 border rounded"
            />
          ) : (
            <p className="font-medium">{new Date(invoice.dateDue).toLocaleDateString()}</p>
          )}
        </div>

        {/* Line items are editable while the invoice is a draft. `updateInvoice` has
            always accepted them; the edit mode simply never sent them, so a draft
            with the wrong lines could only be deleted and recreated — losing the
            number, the client link and any notes already written. */}
        {isEditing && editingLines ? (
          <InvoiceLineItemsEditor
            items={(invoice.lineItems as any[]) || []}
            saving={saving}
            onCancel={() => setEditingLines(false)}
            onSave={async (lineItems, subtotal) => {
              setSaving(true);
              setStatusError(null);
              try {
                await api(`/invoices/${id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ lineItems, subtotal }),
                });
                const res = await api(`/invoices/${id}`);
                setInvoice(res.data || res);
                setEditingLines(false);
                setIsEditing(false);
              } catch (err: any) {
                setStatusError(err?.message || 'Could not save the line items.');
              } finally {
                setSaving(false);
              }
            }}
          />
        ) : (
          <InvoiceLineItems items={(invoice.lineItems as unknown[]) || []} subtotal={invoice.subtotal as number} />
        )}

        <div>
          <p className="text-sm text-[var(--soft-stone)] mb-1">Notes</p>
          {isEditing ? (
            <textarea 
              value={editForm.notes} 
              onChange={e => setEditForm({ ...editForm, notes: e.target.value })}
              className="w-full px-3 py-2 border rounded"
              rows={3}
            />
          ) : (
            <p className="text-sm bg-gray-50 p-3 rounded">{notesText || 'No notes.'}</p>
          )}
        </div>

        {metadata.requireEscrow && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 font-medium">
            🔒 Escrow Payment Required for this invoice.
          </div>
        )}

        {metadata.transactionHash && (
          <div>
            <p className="text-sm text-[var(--soft-stone)] mb-1">Transaction</p>
            <a 
              href={`https://solscan.io/tx/${metadata.transactionHash}`} 
              target="_blank" 
              rel="noreferrer"
              className="text-[var(--clay)] hover:underline text-sm font-medium"
            >
              View on Solscan ↗
            </a>
          </div>
        )}

        {/* UI State for Freelancer: When paid via Square / Card */}
        {invoice.status === 'paid' && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm space-y-1">
            <div className="flex items-center gap-2 font-bold text-emerald-950">
              <span className="material-symbols-outlined text-[20px] text-emerald-600">bolt</span>
              <span>Payment received in USD. Converted to PKR at 279.50 rate. LP is processing the transfer.</span>
            </div>
            <p className="text-xs text-emerald-700">
              The Liquidity Provider has been dispatched via Telegram (@PabanBot). Net PKR payout is landing directly in your verified Raast account.
            </p>
          </div>
        )}

        {!isDraft && invoice.status !== 'paid' && (
          <div className="pt-4 border-t border-[var(--soft-stone)]/20 space-y-3">
            <p className="text-sm text-[var(--soft-stone)] mb-1">Payment &amp; Magic Link</p>
            <div className="flex gap-2 items-center flex-wrap sm:flex-nowrap">
              <input type="text" readOnly value={paymentLink} className="flex-1 px-3 py-2 bg-gray-50 border rounded text-sm" />
              <Button
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(paymentLink);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 1800);
                }}
              >
                {copiedLink ? 'Copied!' : 'Copy'}
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`Hi ${invoice.client?.name || 'there'}, here is your secure payment link: ${paymentLink}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#25D366] hover:bg-[#20ba59] text-white rounded-lg text-sm font-semibold transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">chat</span>
                Share to WhatsApp
              </a>
            </div>
            {metadata.paymentLinkSource && (
              <p className="text-xs mt-2" style={{ color: 'var(--soft-stone)' }}>
                {metadata.paymentLinkSource === 'square-merchant-link' && 'Priced for this invoice, on your own Square account.'}
                {metadata.paymentLinkSource === 'square-platform-link' && "Priced for this invoice. Processed on Pabandi's Square account — connect your own under Settings → Payment."}
                {metadata.paymentLinkSource === 'square-static-link' && 'Your registered Square link, at its fixed price.'}
              </p>
            )}
            {metadata.paymentLinkWarning && (
              <div className="clay-alert clay-alert--warning mt-3">
                <p className="text-sm" style={{ color: 'var(--warm-ink)' }}>{metadata.paymentLinkWarning}</p>
              </div>
            )}
          </div>
        )}

        {routing && (
          <div className="clay-alert clay-alert--info">
            <div className="flex items-start gap-2">
              <span className="material-symbols-outlined text-[18px] flex-shrink-0 mt-px" style={{ color: 'var(--clay)' }} aria-hidden="true">
                alt_route
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium" style={{ color: 'var(--warm-ink)' }}>
                  {routing.reasoning}
                </p>
                <p className="text-xs mt-1" style={{ color: 'var(--soft-stone)' }}>
                  Client payment score {routing.paymentScore}
                  {routing.clientCountry ? ` · ${routing.clientCountry}` : ''}
                  {routing.candidates.length > 1
                    ? ` · Considered ${routing.candidates.map((c) => c.displayName).join(', ')}`
                    : ''}
                </p>
                {routing.termsRecommendation && (
                  <p className="text-xs mt-1" style={{ color: 'var(--soft-stone)' }}>
                    Recommended terms: {routing.termsRecommendation.label} — {routing.termsRecommendation.reason}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {isEditing && (
          <div className="flex gap-2 pt-4 border-t border-[var(--soft-stone)]/20">
            <Button variant="primary" onClick={handleSaveEdit} disabled={saving}>Save Changes</Button>
            <Button variant="secondary" onClick={() => setIsEditing(false)}>Cancel</Button>
          </div>
        )}
      </div>
    </div>
  );
}
