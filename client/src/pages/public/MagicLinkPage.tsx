import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { useParams, Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { appendWaAttribution, buildWaMeUrl, buildWaShareUrl } from '../../lib/whatsapp';
import {
  ShieldCheck,
  CheckCircle2,
  Copy,
  Check,
  CreditCard,
  ArrowRight,
  ExternalLink,
  Lock,
  Smartphone,
  Wrench,
  Camera,
  Bot,
  Sparkles,
  AlertTriangle,
  X,
} from 'lucide-react';
import { PabandiCheckoutModal } from '../../components/PabandiCheckoutModal';
import { ZkTrustBadge } from '../../components/ZkTrustBadge';
import { categoryForService } from '../../components/salon/SalonShowcase';
import { API_HOST } from '../../utils/apiHost';
import '../../styles/pbn-tokens.css';
import './SalonMagicPage.css';

interface DviPhoto {
  kind: 'before' | 'after' | 'inspection';
  url: string;
  label?: string;
  uploadedAt?: string;
}

interface EstimateItem {
  description: string;
  partName?: string;
  partCost: number;
  laborHours: number;
  laborRate: number;
  total?: number;
}

interface MagicLinkData {
  type: 'invoice' | 'booking' | 'business_direct' | 'repair_order' | 'salon_appointment';
  id: string;
  number?: string;
  title: string;
  description: string;
  amount: number;
  totalAmount?: number;
  depositAmount?: number;
  amountPaid?: number;
  remainingBalanceUsd?: number;
  finalPaid?: boolean;
  pickedUpAt?: string | null;
  odometerIn?: number | null;
  odometerOut?: number | null;
  obdCodes?: string[];
  obdExplanation?: string | null;
  taxRatePct?: number;
  shopSuppliesFee?: number;
  returnOldParts?: boolean;
  customerConsent?: {
    authorizedAt?: string;
    authorizedTotalUsd?: number;
    returnOldParts?: boolean;
  } | null;
  currency: string;
  usdAmount: number;
  pkrAmount: number;
  rate: number;
  status: string;
  isPaid: boolean;
  paidAt?: string;
  lpDispatched?: boolean;
  platformFeeUsd?: number;
  netUsdc?: number;
  isBookedByAgent?: boolean;
  fairPriceVerified?: boolean;
  fairPriceReport?: {
    passed?: boolean;
    badge?: string;
    summary?: string;
    maxVariancePct?: number;
  } | null;
  itemizedEstimate?: {
    items?: EstimateItem[];
    partsSubtotal?: number;
    laborSubtotal?: number;
    subtotal?: number;
    shopSuppliesFee?: number;
    taxRatePct?: number;
    taxAmount?: number;
    grandTotal?: number;
    depositAmount?: number;
    changeOrderReason?: string;
  } | null;
  dviPhotos?: DviPhoto[];
  visionProofHash?: string | null;
  visionProofReport?: {
    verified?: boolean;
    summary?: string;
    provider?: string;
  } | null;
  vehicle?: {
    id: string;
    vin: string;
    year?: number | null;
    make?: string | null;
    model?: string | null;
    licensePlate?: string | null;
  } | null;
  business: {
    id: string;
    name: string;
    logoUrl?: string | null;
    slug?: string | null;
    trustScore: number;
    fairPriceScore?: number;
    communicationScore?: number;
    isVerified: boolean;
    verificationStatus?: string;
  };
  client?: {
    id?: string;
    name: string;
    email?: string;
    phone?: string;
  } | null;
  guest?: { name?: string; phone?: string } | null;
  stylist?: string;
  when?: string;
  refCode?: string;
  protectedDeposit?: boolean;
  salon?: {
    guestName?: string;
    stylist?: string;
    when?: string;
    depositStatus?: string;
  country?: 'US' | 'PK';
  squareConfigured?: boolean;
  squareEnv?: 'sandbox' | 'production';
  squareNote?: string;
  squarePaymentId?: string | null;
  squareReceiptUrl?: string | null;
  cashAtSalonEnabled?: boolean;
  usdcDepositEnabled?: boolean;
  chair?: string;
  smsShareUrl?: string | null;
    paymentMode?: string;
    depositAmount?: number;
    refCode?: string;
    merchantDeposit?: {
      raastId?: string | null;
      iban?: string | null;
      jazzCash?: string | null;
      easyPaisa?: string | null;
      walletProvider?: string | null;
      walletNumber?: string | null;
      accountTitle?: string | null;
    };
    protectedDeposit?: boolean;
    pabandiHoldsFunds?: boolean;
  };
  merchantDeposit?: {
    raastId?: string | null;
    iban?: string | null;
    jazzCash?: string | null;
    easyPaisa?: string | null;
    walletProvider?: string | null;
    walletNumber?: string | null;
    accountTitle?: string | null;
  };
  whatsappShareText: string;
  whatsappShareUrl: string;
}

const REPAIR_STEPS = [
  { key: 'CHECKED_IN', label: 'Checked In' },
  { key: 'INSPECTING', label: 'Inspecting' },
  { key: 'NEEDS_APPROVAL', label: 'Needs Approval' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'READY', label: 'Ready' },
  { key: 'COMPLETED', label: 'Completed' },
] as const;

function stepIndexFor(status: string, finalPaid = false): number {
  if (finalPaid) return REPAIR_STEPS.length - 1;
  const normalized = status === 'PENDING_MANUAL_REVIEW' ? 'NEEDS_APPROVAL' : status;
  const idx = REPAIR_STEPS.findIndex((s) => s.key === normalized);
  return idx >= 0 ? idx : 0;
}

export default function MagicLinkPage() {
  const params = useParams();
  const id = params.id || params.bookingId || params.invoiceId;

  const [data, setData] = useState<MagicLinkData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutStage, setCheckoutStage] = useState<'deposit' | 'balance'>('deposit');
  const [returnOldParts, setReturnOldParts] = useState(false);
  const [consentAgreed, setConsentAgreed] = useState(true);
  const [pickupConfirming, setPickupConfirming] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setError('Invalid link: missing transaction reference.');
      setLoading(false);
      return;
    }
    fetchMagicData(id);
  }, [id]);

  const fetchMagicData = async (targetId: string, silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_HOST}/api/v1/public/magic/${targetId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setData(json.data);
          setLoading(false);
          return;
        }
      }

      const invRes = await fetch(`${API_HOST}/api/v1/public/invoices/${targetId}`);
      if (invRes.ok) {
        const inv = await invRes.json();
        const usd = Number(inv.subtotal) || 0;
        setData({
          type: 'invoice',
          id: inv.id,
          number: inv.number,
          title: inv.number ? `Invoice #${inv.number}` : 'Professional Invoice',
          description: inv.notes || 'Professional Services via Pabandi',
          amount: usd,
          currency: inv.currency || 'USD',
          usdAmount: usd,
          pkrAmount: Math.round(usd * 279.5),
          rate: 279.5,
          status: inv.status,
          isPaid: inv.status.toLowerCase() === 'paid',
          paidAt: inv.paidAt,
          business: {
            id: inv.business?.id || 'biz_direct',
            name: inv.business?.name || 'Pabandi Merchant',
            logoUrl: inv.business?.logoUrl,
            trustScore: inv.business?.trustScore ?? 70,
            isVerified: inv.business?.verificationStatus === 'VERIFIED',
            verificationStatus: inv.business?.verificationStatus ?? 'INCOMPLETE',
          },
          client: { name: inv.clientName || 'Client' },
          whatsappShareText: `Hi ${inv.clientName || 'there'}, here is your secure payment link: https://pabandi.com/pay/${inv.id}`,
          whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(`Hi ${inv.clientName || 'there'}, here is your secure payment link: https://pabandi.com/pay/${inv.id}`)}`,
        });
        setLoading(false);
        return;
      }

      setError(`Could not find a repair order, invoice, or booking for reference "${targetId}".`);
    } catch (e: any) {
      setError(e.message || 'Failed to load secure link.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      /* ignore */
    }
  };

  if (loading) {
    return (
      <div className="pg-root flex items-center justify-center p-4">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 rounded-full border-2 border-[#e08a63] border-t-transparent animate-spin mx-auto" />
          <p className="text-xs font-mono" style={{ color: 'var(--pg-muted)' }}>
            Loading Pabandi secure tracker…
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="pg-root flex items-center justify-center p-4">
        <div className="pg-glass max-w-md w-full p-8 text-center space-y-4">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto"
            style={{ background: 'rgba(240,180,106,0.12)', border: '1px solid rgba(240,180,106,0.3)', color: 'var(--pg-amber)' }}
          >
            <ShieldCheck size={28} />
          </div>
          <h2 className="text-xl font-bold" style={{ fontFamily: 'var(--pg-display)' }}>
            Link Not Found
          </h2>
          <p className="text-xs" style={{ color: 'var(--pg-muted)' }}>
            {error || 'This link is invalid or has expired.'}
          </p>
          <Link to="/" className="pg-btn pg-btn-primary inline-flex">
            Back to Pabandi →
          </Link>
        </div>
      </div>
    );
  }

  const handleApproveAndOpenCheckout = async (stage: 'deposit' | 'balance') => {
    if (!data) return;
    setCheckoutStage(stage);
    if (data.type === 'repair_order' && stage === 'deposit') {
      try {
        await fetch(`${API_HOST}/api/v1/public/magic/${data.id}/consent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            returnOldParts,
            customerSignatureName: data.client?.name || 'Vehicle Owner',
          }),
        });
      } catch {
        /* non-blocking */
      }
    }
    setCheckoutOpen(true);
  };

  const handleConfirmZeroBalancePickup = async () => {
    if (!data) return;
    setPickupConfirming(true);
    try {
      const res = await fetch(`${API_HOST}/api/v1/public/magic/${data.id}/confirm-pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: 'Customer confirmed pickup via Magic Link' }),
      });
      if (res.ok) {
        await fetchMagicData(data.id);
      }
    } finally {
      setPickupConfirming(false);
    }
  };

  const isRepairOrder = data.type === 'repair_order';
  const activeStepIdx = isRepairOrder ? stepIndexFor(data.status, Boolean(data.finalPaid || data.pickedUpAt)) : 0;
  const estimateItems = data.itemizedEstimate?.items ?? [];
  const dviPhotos = data.dviPhotos ?? [];
  const overallTrust = Math.round(data.business.trustScore ?? 85);
  const fairPriceScore = Math.round(data.business.fairPriceScore ?? 88);
  const commScore = Math.round(data.business.communicationScore ?? 90);
  const remainingBalanceUsd = Number(data.remainingBalanceUsd ?? 0);
  const readyForFinalSettlement = isRepairOrder && data.status === 'READY' && !data.finalPaid;
  const needsApproval = isRepairOrder && data.status === 'NEEDS_APPROVAL' && !data.isPaid;
  const pendingReview = isRepairOrder && data.status === 'PENDING_MANUAL_REVIEW';
  const isSalonAppointment = data.type === 'salon_appointment';

  if (isSalonAppointment) {
    return (
      <SalonAppointmentPage
        data={data}
        onRefresh={() => {
          if (id) void fetchMagicData(id, true);
        }}
      />
    );
  }

  return (
    <div className="pg-root pb-16">
      <div className="pg-grid-bg" aria-hidden="true" />
      <div className="pg-aurora a1" aria-hidden="true" />
      <div className="pg-aurora a2" aria-hidden="true" />

      <div className="max-w-lg mx-auto px-4 pt-5 space-y-4 relative z-10">
        {/* Top Brand Bar */}
        <div className="flex items-center justify-between pb-1">
          <Link to="/" className="pg-logo">
            <span className="pg-logo-mark">◈</span>
            <span className="text-sm font-bold">Pabandi</span>
          </Link>

          <div
            className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold"
            style={{
              background: 'rgba(94, 227, 154, 0.12)',
              border: '1px solid rgba(94, 227, 154, 0.35)',
              color: 'var(--pg-green)',
            }}
          >
            <Lock size={11} />
            <span>Protected Deposit</span>
          </div>
        </div>

        {/* PROMINENT TOP TRUST BADGE: Pabandi Verified Trust Score */}
        <div
          className="pg-glass p-4 sm:p-5 space-y-3"
          style={{
            borderColor: 'rgba(94, 227, 154, 0.3)',
            background: 'linear-gradient(135deg, rgba(94,227,154,0.08), rgba(255,255,255,0.03))',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {data.business.logoUrl ? (
                <img
                  src={data.business.logoUrl}
                  alt={data.business.name}
                  className="w-12 h-12 rounded-2xl object-cover border border-white/15 shrink-0"
                />
              ) : (
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center text-lg font-bold shrink-0"
                  style={{
                    background: 'linear-gradient(135deg, rgba(224,138,99,0.3), rgba(124,140,255,0.25))',
                    border: '1px solid rgba(255,255,255,0.14)',
                    color: '#fff',
                  }}
                >
                  {isRepairOrder ? <Wrench size={20} /> : data.business.name.charAt(0)}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-bold text-base text-white truncate" style={{ fontFamily: 'var(--pg-display)' }}>
                    {data.business.name}
                  </h1>
                  {data.business.verificationStatus === 'VERIFIED' && <CheckCircle2 size={15} style={{ color: 'var(--pg-green)' }} className="shrink-0" />}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold"
                    style={{
                      background: 'rgba(94, 227, 154, 0.16)',
                      color: 'var(--pg-green)',
                      border: '1px solid rgba(94, 227, 154, 0.35)',
                    }}
                  >
                    <ShieldCheck size={12} />
                    Pabandi Verified Trust Score · {overallTrust}/100
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={handleCopy}
              title="Copy Magic Link"
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors"
              style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid var(--pg-line-strong)', color: 'var(--pg-muted)' }}
            >
              {copiedLink ? <Check size={16} style={{ color: 'var(--pg-green)' }} /> : <Copy size={16} />}
            </button>
          </div>

          {/* Sub-scores: Fair Price + Communication + FairPriceVerified stamp */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="px-3 py-2 rounded-xl" style={{ background: 'rgba(7,9,18,0.45)', border: '1px solid var(--pg-line)' }}>
              <span className="block text-[10px] font-mono uppercase" style={{ color: 'var(--pg-dim)' }}>
                Fair Price Score
              </span>
              <span className="text-sm font-bold" style={{ color: 'var(--pg-green)' }}>
                {fairPriceScore} / 100
              </span>
            </div>
            <div className="px-3 py-2 rounded-xl" style={{ background: 'rgba(7,9,18,0.45)', border: '1px solid var(--pg-line)' }}>
              <span className="block text-[10px] font-mono uppercase" style={{ color: 'var(--pg-dim)' }}>
                Communication Score
              </span>
              <span className="text-sm font-bold" style={{ color: 'var(--pg-teal)' }}>
                {commScore} / 100
              </span>
            </div>
          </div>

          {!isRepairOrder && (
            <div className="pt-1">
              <ZkTrustBadge
                score={data.business.trustScore}
                disputeRate={0.0}
                subjectName={data.business.name}
                subjectId={data.business.id}
                variant="compact"
              />
            </div>
          )}
        </div>

        {/* LIVE 5-STEP AUTO REPAIR TRACKER */}
        {isRepairOrder && (
          <div className="pg-glass p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--pg-muted)' }}>
                Live Bay Progress
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {data.isBookedByAgent && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold"
                    style={{ background: 'rgba(124,140,255,0.16)', color: '#c4cbff', border: '1px solid rgba(124,140,255,0.35)' }}
                  >
                    <Bot size={11} />
                    Booked by AI Agent
                  </span>
                )}
                {data.fairPriceVerified && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold"
                    style={{ background: 'rgba(94,227,154,0.15)', color: 'var(--pg-green)', border: '1px solid rgba(94,227,154,0.35)' }}
                  >
                    <Sparkles size={11} />
                    FairPriceVerified
                  </span>
                )}
              </div>
            </div>

            {/* 6-step horizontal tracker */}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {REPAIR_STEPS.map((step, i) => {
                const isCompleted = i < activeStepIdx;
                const isCurrent = i === activeStepIdx;
                return (
                  <div key={step.key} className="flex flex-col items-center text-center gap-1.5">
                    <div
                      className="w-full h-1.5 rounded-full transition-all"
                      style={{
                        background: isCompleted
                          ? 'var(--pg-green)'
                          : isCurrent
                          ? 'var(--pg-clay)'
                          : 'rgba(255,255,255,0.1)',
                        boxShadow: isCurrent ? '0 0 12px rgba(224,138,99,0.75)' : 'none',
                      }}
                    />
                    <span
                      className="text-[10px] leading-tight font-medium"
                      style={{
                        color: isCurrent ? '#fff' : isCompleted ? 'var(--pg-green)' : 'var(--pg-dim)',
                        fontWeight: isCurrent ? 700 : 500,
                      }}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {pendingReview && (
              <div
                className="p-3 rounded-xl flex items-start gap-2.5 text-xs"
                style={{ background: 'rgba(240,180,106,0.12)', border: '1px solid rgba(240,180,106,0.35)', color: '#fde68a' }}
              >
                <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                <div>
                  <strong className="block">Estimate Under Pabandi Fair-Price Review</strong>
                  <span style={{ color: 'var(--pg-muted)' }}>
                    Labor hours exceeded regional averages by &gt;20%. A Pabandi Coordinator is verifying this quote to protect you before deposit approval.
                  </span>
                </div>
              </div>
            )}

            {/* Vehicle Card + Mileage & Plain-English OBD-II Diagnostics */}
            {data.vehicle && (
              <div
                className="p-3.5 rounded-xl space-y-2"
                style={{ background: 'rgba(7,9,18,0.5)', border: '1px solid var(--pg-line)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[10px] font-mono uppercase" style={{ color: 'var(--pg-dim)' }}>
                      Vehicle
                    </span>
                    <span className="font-bold text-sm text-white">
                      {[data.vehicle.year, data.vehicle.make, data.vehicle.model].filter(Boolean).join(' ') || 'Vehicle on Lift'}
                    </span>
                    <span className="block text-[11px] font-mono mt-0.5" style={{ color: 'var(--pg-muted)' }}>
                      VIN: {data.vehicle.vin}
                      {data.vehicle.licensePlate ? ` · Plate ${data.vehicle.licensePlate}` : ''}
                    </span>
                  </div>
                  {(data.odometerIn != null || data.odometerOut != null) && (
                    <div className="text-right font-mono text-[11px]" style={{ color: 'var(--pg-muted)' }}>
                      {data.odometerIn != null && <span className="block">In: {data.odometerIn.toLocaleString()} mi</span>}
                      {data.odometerOut != null && <span className="block text-white">Out: {data.odometerOut.toLocaleString()} mi</span>}
                    </div>
                  )}
                </div>

                {data.obdCodes && data.obdCodes.length > 0 && (
                  <div
                    className="p-2.5 rounded-lg text-xs space-y-1"
                    style={{ background: 'rgba(124,140,255,0.1)', border: '1px solid rgba(124,140,255,0.28)' }}
                  >
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#c4cbff] uppercase">
                      <Wrench size={11} />
                      <span>OBD-II Plain-English Diagnostic ({data.obdCodes.join(', ')})</span>
                    </div>
                    {data.obdExplanation && (
                      <p className="m-0 text-[11px] leading-relaxed" style={{ color: 'var(--pg-muted)' }}>
                        {data.obdExplanation}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* DVI PHOTOS & VISION PROOF-OF-WORK */}
        {isRepairOrder && (
          <div className="pg-glass p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera size={15} style={{ color: 'var(--pg-clay)' }} />
                <span className="text-xs font-bold text-white">Digital Vehicle Inspection (DVI) Photos</span>
              </div>
              {data.visionProofHash && (
                <span
                  className="text-[10px] font-mono px-2 py-0.5 rounded-md"
                  style={{ background: 'rgba(94,227,154,0.14)', color: 'var(--pg-green)', border: '1px solid rgba(94,227,154,0.3)' }}
                >
                  AI Proof #{data.visionProofHash.slice(0, 8)}
                </span>
              )}
            </div>

            {dviPhotos.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                {dviPhotos.map((photo, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setLightboxUrl(photo.url)}
                    className="group relative rounded-xl overflow-hidden text-left border border-white/10 bg-black/30 aspect-[4/3]"
                  >
                    <img src={photo.url} alt={photo.label || photo.kind} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                    <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase bg-black/75 text-white">
                      {photo.label || photo.kind}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div
                className="p-4 rounded-xl text-center text-xs"
                style={{ background: 'rgba(7,9,18,0.45)', border: '1px dashed var(--pg-line-strong)', color: 'var(--pg-muted)' }}
              >
                Mechanic inspection &amp; Before/After photos will appear here live as soon as uploaded.
              </div>
            )}
          </div>
        )}

        {/* MAIN ESTIMATE / PAYMENT CARD */}
        <div className="pg-glass p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'var(--pg-dim)' }}>
              {isRepairOrder ? 'Repair Order & Estimate' : data.type === 'invoice' ? 'Invoice Item' : 'Service Booking'}
            </span>
            <h2 className="text-lg font-bold text-white" style={{ fontFamily: 'var(--pg-display)' }}>
              {data.title}
            </h2>
            <p className="text-xs m-0" style={{ color: 'var(--pg-muted)' }}>
              {data.description}
            </p>
          </div>

          {/* Itemized Repair Estimate Breakdown */}
          {isRepairOrder && estimateItems.length > 0 && (
            <div className="space-y-2 pt-1">
              {estimateItems.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl flex items-center justify-between gap-3 text-xs"
                  style={{ background: 'rgba(7,9,18,0.45)', border: '1px solid var(--pg-line)' }}
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white m-0 truncate">{item.description}</p>
                    <p className="text-[11px] font-mono m-0 mt-0.5" style={{ color: 'var(--pg-dim)' }}>
                      Parts ${Number(item.partCost || 0).toFixed(2)} · Labor {item.laborHours}h @ ${item.laborRate}/hr
                    </p>
                  </div>
                  <span className="font-mono font-bold text-white shrink-0">
                    ${Number(item.total ?? item.partCost + item.laborHours * item.laborRate).toFixed(2)}
                  </span>
                </div>
              ))}

              {/* US State BAR Tax & Shop Supplies Summary */}
              {((data.itemizedEstimate?.shopSuppliesFee ?? 0) > 0 || (data.itemizedEstimate?.taxAmount ?? 0) > 0) && (
                <div
                  className="p-3 rounded-xl space-y-1 text-[11px] font-mono"
                  style={{ background: 'rgba(7,9,18,0.35)', border: '1px solid var(--pg-line)', color: 'var(--pg-muted)' }}
                >
                  {(data.itemizedEstimate?.partsSubtotal ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span>Parts Subtotal</span>
                      <span>${Number(data.itemizedEstimate?.partsSubtotal).toFixed(2)}</span>
                    </div>
                  )}
                  {(data.itemizedEstimate?.laborSubtotal ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span>Labor Subtotal</span>
                      <span>${Number(data.itemizedEstimate?.laborSubtotal).toFixed(2)}</span>
                    </div>
                  )}
                  {(data.itemizedEstimate?.shopSuppliesFee ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span>Shop Supplies / EPA Fee</span>
                      <span>${Number(data.itemizedEstimate?.shopSuppliesFee).toFixed(2)}</span>
                    </div>
                  )}
                  {(data.itemizedEstimate?.taxAmount ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span>Sales Tax ({data.itemizedEstimate?.taxRatePct ?? data.taxRatePct ?? 0}%)</span>
                      <span>${Number(data.itemizedEstimate?.taxAmount).toFixed(2)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Price Box */}
          <div
            className="p-4 rounded-2xl flex items-center justify-between"
            style={{ background: 'rgba(7,9,18,0.65)', border: '1px solid var(--pg-line-strong)' }}
          >
            <div>
              <span className="text-[10px] font-mono uppercase block" style={{ color: 'var(--pg-dim)' }}>
                {readyForFinalSettlement
                  ? 'Final Pickup Balance Due'
                  : isRepairOrder
                  ? 'Protected Deposit Due Now'
                  : 'Total Due'}
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-2xl font-black text-white tracking-tight" style={{ fontFamily: 'var(--pg-display)' }}>
                  {isRepairOrder || data.currency === 'USD'
                    ? `$${(readyForFinalSettlement ? remainingBalanceUsd : data.usdAmount).toFixed(2)}`
                    : `Rs. ${data.pkrAmount.toLocaleString()}`}
                </span>
                <span className="text-xs font-mono font-bold" style={{ color: 'var(--pg-clay)' }}>
                  {isRepairOrder ? 'USD' : data.currency}
                </span>
              </div>
            </div>

            <div className="text-right">
              {isRepairOrder && data.totalAmount ? (
                <>
                  <span className="text-[10px] font-mono block" style={{ color: 'var(--pg-dim)' }}>
                    Full Estimate
                  </span>
                  <span className="text-sm font-bold font-mono text-white">
                    ${Number(data.totalAmount).toFixed(2)} USD
                  </span>
                  <span className="block text-[10px] font-mono" style={{ color: 'var(--pg-green)' }}>
                    {(data.amountPaid ?? 0) > 0
                      ? `$${Number(data.amountPaid).toFixed(2)} paid with your protected deposit`
                      : 'Balance on pickup'}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[10px] font-mono block" style={{ color: 'var(--pg-dim)' }}>
                    Guaranteed Rate
                  </span>
                  <span className="text-sm font-bold font-mono text-white">${data.usdAmount.toFixed(2)} USD</span>
                </>
              )}
            </div>
          </div>

          {/* Paid / Pickup Release / 1-Tap Approval CTA */}
          {isRepairOrder && data.finalPaid ? (
            <div
              className="p-4 rounded-2xl text-center space-y-2"
              style={{ background: 'rgba(94,227,154,0.12)', border: '1px solid rgba(94,227,154,0.4)' }}
            >
              <CheckCircle2 size={30} style={{ color: 'var(--pg-green)' }} className="mx-auto" />
              <h3 className="font-bold text-sm text-white m-0">Paid in Full · Protected Deposit Released</h3>
              <p className="text-xs m-0" style={{ color: 'var(--pg-muted)' }}>
                Your vehicle repair &amp; photo proof are permanently recorded in your Pabandi Service History.
              </p>
            </div>
          ) : readyForFinalSettlement ? (
            <div className="space-y-2.5 pt-1">
              {remainingBalanceUsd > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleApproveAndOpenCheckout('balance')}
                  className="pg-btn pg-btn-primary pg-btn-lg w-full"
                >
                  <CreditCard size={18} />
                  <span>Pay Final Balance &amp; Pick Up (${remainingBalanceUsd.toFixed(2)})</span>
                  <ArrowRight size={17} />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={pickupConfirming}
                  onClick={() => void handleConfirmZeroBalancePickup()}
                  className="pg-btn pg-btn-primary pg-btn-lg w-full"
                >
                  <CheckCircle2 size={18} />
                  <span>{pickupConfirming ? 'Confirming Pickup…' : 'Confirm Vehicle Pickup'}</span>
                </button>
              )}
            </div>
          ) : data.isPaid ? (
            <div
              className="p-4 rounded-2xl text-center space-y-2"
              style={{ background: 'rgba(94,227,154,0.1)', border: '1px solid rgba(94,227,154,0.35)' }}
            >
              <CheckCircle2 size={28} style={{ color: 'var(--pg-green)' }} className="mx-auto" />
              <h3 className="font-bold text-sm text-white m-0">Deposit Funded &amp; Repair In Progress</h3>
              <p className="text-xs m-0" style={{ color: 'var(--pg-muted)' }}>
                Your deposit is held safely until pickup. We&apos;ll text you as soon as your vehicle is READY for pickup.
              </p>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              {isRepairOrder && (
                <div
                  className="p-3 rounded-xl space-y-2 text-xs"
                  style={{ background: 'rgba(7,9,18,0.45)', border: '1px solid var(--pg-line)' }}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentAgreed}
                      onChange={(e) => setConsentAgreed(e.target.checked)}
                      className="mt-0.5 accent-[#e08a63]"
                    />
                    <span style={{ color: 'var(--pg-muted)' }}>
                      I authorize {data.business.name} to perform the itemized repairs above up to{' '}
                      <strong className="text-white">${Number(data.totalAmount || data.usdAmount).toFixed(2)} USD</strong>.
                    </span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={returnOldParts}
                      onChange={(e) => setReturnOldParts(e.target.checked)}
                      className="accent-[#e08a63]"
                    />
                    <span style={{ color: 'var(--pg-dim)' }}>
                      Save and return my replaced old parts at pickup (US BAR consumer right)
                    </span>
                  </label>
                </div>
              )}

              <button
                type="button"
                disabled={pendingReview || (isRepairOrder && !consentAgreed)}
                onClick={() => void handleApproveAndOpenCheckout('deposit')}
                className="pg-btn pg-btn-primary pg-btn-lg w-full"
              >
                <CreditCard size={18} />
                <span>
                  {needsApproval || isRepairOrder
                    ? `Approve & Pay Deposit via Apple Pay / Card ($${data.usdAmount.toFixed(2)})`
                    : `Pay Now • $${data.usdAmount.toFixed(2)} USD`}
                </span>
                <ArrowRight size={17} />
              </button>

              <a
                href={data.whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pg-btn pg-btn-ghost w-full text-xs"
              >
                <Smartphone size={15} />
                <span>Share Tracking Link</span>
              </a>
            </div>
          )}

          {/* Security Micro-Copy */}
          <div
            className="pt-3 border-t flex items-center justify-between text-[10px] font-mono"
            style={{ borderColor: 'var(--pg-line)', color: 'var(--pg-dim)' }}
          >
            <div className="flex items-center gap-1.5">
              <ShieldCheck size={13} style={{ color: 'var(--pg-green)' }} />
              <span>Zero login required</span>
            </div>
            <span>Apple Pay · Card · Square</span>
          </div>
        </div>

        {/* Public Trust Passport Footer Link */}
        <div className="pg-glass-subtle p-4 text-center space-y-1">
          <p className="text-xs m-0" style={{ color: 'var(--pg-muted)' }}>
            Verify this shop&apos;s on-chain reputation &amp; history
          </p>
          <Link
            to={data.business.slug ? `/trust/${data.business.slug}` : `/trust/${data.business.id}`}
            className="inline-flex items-center gap-1 text-xs font-bold font-mono hover:underline"
            style={{ color: 'var(--pg-clay)' }}
          >
            <span>View Public Trust Passport</span>
            <ExternalLink size={12} />
          </Link>
        </div>
      </div>

      {/* Photo Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/10 text-white flex items-center justify-center"
            aria-label="Close photo"
          >
            <X size={20} />
          </button>
          <img src={lightboxUrl} alt="DVI inspection" className="max-w-full max-h-[85dvh] rounded-2xl border border-white/15" />
        </div>
      )}

      {/* Square / Apple Pay Checkout Modal */}
      <PabandiCheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title={
          isRepairOrder && checkoutStage === 'balance'
            ? `${data.title} — Final Pickup Balance`
            : data.title
        }
        subtitle={`To: ${data.business.name}`}
        amount={isRepairOrder && checkoutStage === 'balance' ? remainingBalanceUsd : data.usdAmount}
        currency={isRepairOrder ? 'USD' : data.currency}
        referenceId={data.id}
        squareNote={
          isRepairOrder
            ? checkoutStage === 'balance'
              ? `pabandi:repair_order:${data.id}:balance`
              : `pabandi:repair_order:${data.id}`
            : data.type === 'invoice'
            ? `pabandi:invoice:${data.id}:${data.number || '1'}`
            : `pabandi:booking:${data.id}`
        }
        customerEmail={data.client?.email || ''}
        initialRail="square"
        onSuccess={() => {
          setCheckoutOpen(false);
          if (id) {
            void fetchMagicData(id);
          }
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  isPaid: true,
                  finalPaid: prev.type === 'repair_order' && checkoutStage === 'balance' ? true : prev.finalPaid,
                  status:
                    prev.type === 'repair_order' && checkoutStage === 'deposit' && prev.status === 'NEEDS_APPROVAL'
                      ? 'IN_PROGRESS'
                      : prev.status,
                }
              : null
          );
        }}
      />
    </div>
  );
}

function SalonAppointmentPage({ data, onRefresh }: { data: MagicLinkData; onRefresh?: () => void }) {
  const [qr, setQr] = useState('');
  const [refCode, setRefCode] = useState(data.refCode ?? '');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutRail, setCheckoutRail] = useState<'square' | 'solana'>('square');
  const [localPaid, setLocalPaid] = useState(Boolean(data.isPaid));
  const [verifyingReturn, setVerifyingReturn] = useState(false);
  const [localCash, setLocalCash] = useState(
    ['CASH_AT_SALON', 'Cash at Salon'].includes(String(data.depositStatus ?? '')),
  );

  const isUS = data.country === 'US' || String(data.currency ?? '').toUpperCase() === 'USD';
  const depositAmount = Number(data.depositAmount ?? data.amount ?? 0);
  const isPaid = localPaid || Boolean(data.isPaid);

  const verifySquarePayment = async () => {
    setVerifyingReturn(true);
    setMessage('Confirming your Square payment…');
    try {
      const resp = await fetch(`${API_HOST}/api/v1/square-checkout/verify-salon-return/${encodeURIComponent(data.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await resp.json().catch(() => null);
      if (resp.ok && json?.settled) {
        setLocalPaid(true);
        setMessage('Protected deposit confirmed! Your appointment slot is locked.');
        onRefresh?.();
      } else {
        setMessage(json?.message || json?.error || 'Payment not confirmed yet. If you just paid, tap Check payment status again in a moment.');
      }
    } catch {
      setMessage('Could not reach Square verification right now. Please try again.');
    } finally {
      setVerifyingReturn(false);
    }
  };

  useEffect(() => {
    if (!isUS || isPaid || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('square_return') === '1') {
      void verifySquarePayment();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUS, isPaid, data.id]);
  const amountLabel = isUS
    ? `$${depositAmount.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(depositAmount) ? 0 : 2, maximumFractionDigits: 2 })}`
    : `PKR ${depositAmount.toLocaleString()}`;

  useEffect(() => {
    if (isUS) return;
    const m = data.merchantDeposit ?? {};
    const payload = [m.raastId, m.iban, m.jazzCash, m.easyPaisa, m.walletNumber].filter(Boolean).join('\n');
    if (!payload) return;
    let active = true;
    QRCode.toDataURL(payload, { width: 300, margin: 1 })
      .then((url) => active && setQr(url))
      .catch(() => active && setQr(''));
    return () => {
      active = false;
    };
  }, [isUS, data.merchantDeposit?.raastId, data.merchantDeposit?.iban, data.merchantDeposit?.jazzCash, data.merchantDeposit?.easyPaisa, data.merchantDeposit?.walletNumber]);

  async function selectCashAtSalon() {
    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetch(`${API_HOST}/api/v1/public/magic/${data.id}/salon-deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'cash_at_salon' }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok || !json?.success) {
        setMessage(json?.error ?? 'Could not record Cash at Salon preference.');
        return;
      }
      setLocalCash(true);
      setMessage('Cash at Salon recorded. No online deposit was charged — pay at the counter.');
      onRefresh?.();
    } catch {
      setMessage('Could not reach the server. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetch(`${API_HOST}/api/v1/public/magic/${data.id}/salon-deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refCode, receiptFileName }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok || !json?.success) {
        setMessage(json?.error ?? 'Could not record the deposit reference.');
        return;
      }
      setMessage('Reference received. The owner/coordinator will confirm the protected deposit.');
    } catch {
      setMessage('Could not reach the server. Try again.');
    } finally {
      setSubmitting(false);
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

  async function saveQr(url: string) {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = 'protected-deposit-qr.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setMessage('QR saved. If your phone did not keep it, use Share → Save Image.');
  }

  async function shareQr(url: string) {
    if (!url) return;
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const file = new File([blob], 'protected-deposit-qr.png', { type: 'image/png' });
      if (navigator.share) await navigator.share({ title: 'Protected deposit QR', files: [file] });
      else await saveQr(url);
    } catch {
      setMessage('Sharing is unavailable. Download the QR instead.');
    }
  }

  const merchant = data.merchantDeposit ?? {};
  const paymentMethods = [
    merchant.raastId ? { label: 'Raast', value: merchant.raastId } : null,
    merchant.iban ? { label: 'IBAN', value: merchant.iban } : null,
    merchant.jazzCash ? { label: 'JazzCash', value: merchant.jazzCash } : null,
    merchant.easyPaisa ? { label: 'EasyPaisa', value: merchant.easyPaisa } : null,
    merchant.walletNumber ? { label: 'Mobile', value: merchant.walletNumber } : null,
  ].filter((item): item is { label: string; value: string } => Boolean(item));

  const category = categoryForService(data.title ?? '');
  const salonWaPhone = (data.business as any)?.whatsappPhone || '';
  const magicHref = typeof window !== 'undefined' ? appendWaAttribution(`${window.location.origin}/b/${data.id}`) : `https://pabandi.com/b/${data.id}?src=wa`;
  const shareOnWaHref = buildWaShareUrl(
    `${data.business.name} — ${data.title || 'Booking'} · Protected Deposit confirmation: ${magicHref}`,
  );
  const messageSalonHref = salonWaPhone
    ? buildWaMeUrl(
        salonWaPhone,
        `Hi ${data.business.name}, I have a question about my ${data.title || 'appointment'} (Ref ${data.refCode || '—'}).`,
        isUS ? 'US' : 'PK',
      )
    : '';
  const ogTitle = `${data.business.name} · ${data.title || 'Appointment'} — Protected Deposit`;
  const ogDescription = `Protected Deposit confirmation for ${data.title || 'your appointment'} at ${data.business.name}. No app required.`;

  return (
    <div className="salon-magic-page">
      <Helmet>
        <title>{ogTitle}</title>
        <meta name="description" content={ogDescription} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={ogTitle} />
        <meta property="og:description" content={ogDescription} />
        <meta property="og:url" content={`https://pabandi.com/b/${data.id}`} />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={ogTitle} />
        <meta name="twitter:description" content={ogDescription} />
      </Helmet>
      <div className="salon-magic-shell">
        <div className="salon-magic-top">
          <Link to="/" className="salon-magic-logo">
            <span className="salon-magic-mark">◈</span>
            <span>Pabandi</span>
          </Link>
          <div className="salon-magic-badge">
            <ShieldCheck size={11} />
            <span>Protected Deposit</span>
          </div>
        </div>

        <section className="salon-magic-card">
          <div className="salon-magic-business">
            {data.business.logoUrl ? (
              <img src={data.business.logoUrl} alt={data.business.name} className="salon-magic-logo-img" />
            ) : (
              <div className="salon-magic-initial">{data.business.name.charAt(0)}</div>
            )}
            <div className="min-w-0">
              <div className="salon-magic-title-row">
                <h1 className="salon-magic-title">{data.business.name}</h1>
                <span
                  className="salon-magic-category"
                  style={{
                    background: category.background,
                    borderColor: category.border,
                    color: category.color,
                  }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: category.color }} aria-hidden="true" />
                  {category.label}
                </span>
              </div>
              <p className="salon-magic-sub">{data.title}</p>
            </div>
            <span className={`salon-magic-status ${isPaid ? 'is-paid' : 'is-pending'}`}>
              {isPaid ? 'Deposit confirmed' : localCash ? 'Cash at Salon' : 'Deposit pending'}
            </span>
          </div>

          <div className="salon-magic-grid">
            <div className="salon-magic-field">
              <span className="salon-magic-field-label">Guest</span>
              <span className="salon-magic-field-value">{data.guest?.name ?? 'Guest'}</span>
            </div>
            <div className="salon-magic-field">
              <span className="salon-magic-field-label">Stylist{data.chair ? ' / Chair' : ''}</span>
              <span className="salon-magic-field-value">{data.stylist || 'TBD'}{data.chair ? ` · ${data.chair}` : ''}</span>
            </div>
            <div className="salon-magic-field">
              <span className="salon-magic-field-label">When</span>
              <span className="salon-magic-field-value">{data.when ?? 'To confirm'}</span>
            </div>
            <div className="salon-magic-field">
              <span className="salon-magic-field-label">Protected deposit</span>
              <span className="salon-magic-field-value">{amountLabel}</span>
            </div>
          </div>

          <div className="salon-magic-ref">
            <span className="salon-magic-ref-label">Booking ref</span>
            <span className="salon-magic-ref-value">{data.refCode || '—'}</span>
          </div>
          <p className="salon-magic-note">
            {isUS
              ? 'Protected Deposit locks your appointment slot immediately upon confirmation.'
              : data.protectedDeposit
                ? 'The salon never holds or fronts PKR. The guest pays the merchant directly.'
                : 'This appointment has no online protected deposit.'}
          </p>
        </section>

        {isUS ? (
          <section className="salon-magic-card">
            {isPaid ? (
              <div className="space-y-3">
                <h2>Protected Deposit Confirmed</h2>
                <p>Your appointment slot is locked and confirmed with {data.business.name}.</p>
                {data.squarePaymentId ? (
                  <p className="salon-magic-hint font-mono">Square receipt ID: {data.squarePaymentId}</p>
                ) : null}
                {data.squareReceiptUrl ? (
                  <a href={data.squareReceiptUrl} target="_blank" rel="noreferrer" className="salon-magic-btn inline-block">
                    View Square Receipt
                  </a>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                <h2>Lock your appointment</h2>
                <p>Pay your {amountLabel} Protected Deposit securely by card, Apple Pay, or Google Pay via Square.</p>

                {data.squareConfigured === false ? (
                  <p className="salon-magic-message">
                    Square is not configured for this salon yet — choose Cash at Salon below or contact the salon.
                  </p>
                ) : depositAmount > 0 ? (
                  <button
                    type="button"
                    className="salon-magic-submit"
                    onClick={() => {
                      setCheckoutRail('square');
                      setCheckoutOpen(true);
                    }}
                  >
                    Pay Protected Deposit ({amountLabel}) — Card / Apple Pay
                  </button>
                ) : null}

                {data.usdcDepositEnabled && depositAmount > 0 ? (
                  <button
                    type="button"
                    className="salon-magic-btn w-full"
                    onClick={() => {
                      setCheckoutRail('solana');
                      setCheckoutOpen(true);
                    }}
                  >
                    Protected Deposit via USDC ({amountLabel})
                  </button>
                ) : null}

                {data.cashAtSalonEnabled !== false ? (
                  <button
                    type="button"
                    className="salon-magic-btn w-full"
                    disabled={submitting || localCash}
                    onClick={selectCashAtSalon}
                  >
                    {localCash ? 'Cash at Salon selected (pay at counter)' : 'Pay Cash at Salon instead'}
                  </button>
                ) : null}

                {data.squareConfigured !== false ? (
                  <button
                    type="button"
                    className="salon-magic-btn w-full"
                    disabled={verifyingReturn}
                    onClick={() => void verifySquarePayment()}
                  >
                    {verifyingReturn ? 'Checking Square payment…' : 'Already paid on Square? Confirm status'}
                  </button>
                ) : null}

                {message ? <p className="salon-magic-message">{message}</p> : null}
              </div>
            )}

            <PabandiCheckoutModal
              open={checkoutOpen}
              onClose={() => setCheckoutOpen(false)}
              amount={depositAmount}
              currency="USD"
              title={`${data.business.name} — ${data.title}`}
              referenceId={data.id}
              squareNote={data.squareNote || `pabandi:salon_appointment:${data.id}`}
              customerEmail={data.client?.email || ''}
              redirectUrl={`${window.location.origin}/b/${data.id}?square_return=1`}
              initialRail={checkoutRail}
              onSuccess={() => {
                setCheckoutOpen(false);
                setLocalPaid(true);
                setMessage('Protected deposit confirmed! Your appointment slot is locked.');
                onRefresh?.();
              }}
            />
          </section>
        ) : (
          <>
            <section className="salon-magic-card">
              <h2>Pay the merchant directly</h2>
              <p>Use the merchant’s Raast / IBAN / JazzCash / EasyPaisa details below. Enter the unique ref code after sending.</p>
              <div className="salon-magic-methods">
                {paymentMethods.length === 0 ? (
                  <p className="salon-magic-hint">No merchant payment details are configured yet. Contact the salon.</p>
                ) : (
                  paymentMethods.map((method) => (
                    <div key={method.label} className="salon-magic-method">
                      <span className="salon-magic-method-label">{method.label}</span>
                      <span className="salon-magic-method-value">{method.value}</span>
                      <button type="button" onClick={() => copy(method.value, method.label)} className="salon-magic-copy" aria-label={`Copy ${method.label}`}>
                        <Copy size={14} />
                      </button>
                    </div>
                  ))
                )}
                {merchant.accountTitle ? <p className="salon-magic-hint">Account title: {merchant.accountTitle}</p> : null}
              </div>

              <div className="salon-magic-qr">
                {qr ? <img src={qr} alt="Merchant protected deposit QR code" /> : <p className="salon-magic-qr-placeholder">Add merchant payment details to generate QR</p>}
              </div>

              <div className="salon-magic-actions">
                <button type="button" onClick={() => saveQr(qr)} className="salon-magic-btn">Save QR to Photos</button>
                <button type="button" onClick={() => shareQr(qr)} className="salon-magic-btn">Share QR</button>
                <button type="button" onClick={() => copy(data.refCode ?? '', 'Ref code')} className="salon-magic-btn">Copy ref code</button>
              </div>
            </section>

            <form onSubmit={submit} className="salon-magic-card salon-magic-form">
              <h2>I’ve paid — enter reference</h2>
              <label className="salon-magic-label">Unique ref code</label>
              <input value={refCode} onChange={(e) => setRefCode(e.target.value)} placeholder="Enter the ref code from the salon" className="salon-magic-input" required />
              <label className="salon-magic-label">Receipt or reference (optional)</label>
              <label className="salon-magic-file">
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setReceiptFileName(e.target.files?.[0]?.name ?? '')}
                  aria-label="Upload receipt or reference"
                />
              </label>
              <p className="salon-magic-hint">Photo or PDF of the receipt, or the reference text from the salon.</p>
              {message ? <p className="salon-magic-message">{message}</p> : null}
              <button type="submit" disabled={submitting} className="salon-magic-submit">
                {submitting ? 'Sending…' : 'I’ve paid — send reference'}
              </button>
              <p className="salon-magic-hint">The owner/coordinator confirms after checking the receipt. This page does not move money.</p>
            </form>
          </>
        )}

        <div className="salon-magic-foot">
          <div className="salon-magic-foot-text">
            <Smartphone size={14} />
            <span>Need to change the appointment? Contact the salon directly.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {messageSalonHref ? (
              <a
                href={messageSalonHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="magic-message-salon-wa"
                className="salon-magic-share"
              >
                Message salon on WhatsApp
              </a>
            ) : null}
            <a
              href={shareOnWaHref}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="magic-share-wa"
              className="salon-magic-share"
            >
              Share on WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
