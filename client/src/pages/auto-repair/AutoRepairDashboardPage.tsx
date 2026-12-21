import React, { useState, useEffect, useCallback } from 'react';
import {
  Wrench,
  Car,
  Sparkles,
  Camera,
  ShieldCheck,
  AlertTriangle,
  Bot,
  Plus,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  Search,
  FilePlus2,
  X,
} from 'lucide-react';
import DashboardLayout, { type NavItem } from '../../components/DashboardLayout';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { autoRepairService } from '../../services/api';

const AUTO_REPAIR_NAV: NavItem[] = [
  { path: '/contact', label: 'Dashboard', icon: 'dashboard' },
  { path: '/auto-repair', label: 'Repair Bays', icon: 'directions_car', end: true },
  { path: '/coordinator', label: 'Coordinator', icon: 'precision_manufacturing' },
  { path: '/contact/clients', label: 'Vehicle Owners', icon: 'verified_user' },
  { path: '/contact/invoices', label: 'Escrow & Deposits', icon: 'lock' },
  { path: '/contact/team', label: 'Technicians', icon: 'groups' },
];

const STATUS_OPTIONS = [
  { key: 'all', label: 'All Bays' },
  { key: 'CHECKED_IN', label: 'Checked In' },
  { key: 'INSPECTING', label: 'Inspecting' },
  { key: 'NEEDS_APPROVAL', label: 'Needs Approval' },
  { key: 'PENDING_MANUAL_REVIEW', label: 'Manual Review' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'READY', label: 'Ready' },
] as const;

interface EstimateRow {
  serviceKey: string;
  description: string;
  partCost: number;
  laborHours: number;
  laborRate: number;
}

export default function AutoRepairDashboardPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modal 1: VIN Intake
  const [showIntake, setShowIntake] = useState(false);
  const [decodingVin, setDecodingVin] = useState(false);
  const [submittingIntake, setSubmittingIntake] = useState(false);
  const [intake, setIntake] = useState({
    vin: '',
    year: '',
    make: '',
    model: '',
    licensePlate: '',
    odometerIn: '',
    obdCodes: '',
    clientName: '',
    clientPhone: '',
    serviceType: 'Brake Pad & Rotor Service',
  });

  // Modal 2: Estimate Builder / Supplemental Change Order
  const [estimateModal, setEstimateModal] = useState<{ order: any; mode: 'estimate' | 'change_order' } | null>(null);
  const [estimateRows, setEstimateRows] = useState<EstimateRow[]>([
    { serviceKey: 'brakes', description: 'Front Brake Pads & Rotors', partCost: 145, laborHours: 1.5, laborRate: 130 },
  ]);
  const [changeReason, setChangeReason] = useState('');
  const [depositPercent, setDepositPercent] = useState(25);
  const [taxRatePct, setTaxRatePct] = useState(8.25);
  const [shopSuppliesFee, setShopSuppliesFee] = useState(18);
  const [estimateLoading, setEstimateLoading] = useState(false);
  const [guardrailResult, setGuardrailResult] = useState<any | null>(null);

  // Modal 3: DVI Photos & AI Vision Proof-of-Work (Native Mobile Camera + URL support)
  const [dviModal, setDviModal] = useState<any | null>(null);
  const [beforeUrl, setBeforeUrl] = useState('');
  const [afterUrl, setAfterUrl] = useState('');
  const [beforePreview, setBeforePreview] = useState<string | null>(null);
  const [afterPreview, setAfterPreview] = useState<string | null>(null);
  const [uploadingKind, setUploadingKind] = useState<'before' | 'after' | null>(null);
  const [photoLabel, setPhotoLabel] = useState('Brake Assembly');
  const [dviLoading, setDviLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<any | null>(null);

  // Compress mobile 12MP camera image client-side to <=1280px JPEG (~120KB) for fast bay upload
  const compressImageFile = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read camera image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file'));
        img.onload = () => {
          const maxDim = 1280;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = maxDim / Math.max(width, height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(reader.result as string);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    });

  const handleCameraCapture = async (kind: 'before' | 'after', file?: File | null) => {
    if (!file || !dviModal) return;
    setUploadingKind(kind);
    try {
      const dataUri = await compressImageFile(file);
      if (kind === 'before') setBeforePreview(dataUri);
      else setAfterPreview(dataUri);

      const res = await autoRepairService.uploadCameraPhoto(dviModal.id, {
        kind,
        label: `${kind === 'before' ? 'Before' : 'After'} — ${photoLabel || 'Inspection'}`,
        base64Data: dataUri,
        mimeType: 'image/jpeg',
      });
      const uploadedUrl = res.data?.data?.url;
      const vp = res.data?.data?.visionProof;
      if (uploadedUrl) {
        if (kind === 'before') setBeforeUrl(uploadedUrl);
        else setAfterUrl(uploadedUrl);
      }
      if (vp) setVisionResult(vp);
      showToast(
        vp?.verified
          ? `✓ Camera Photo Uploaded & Vision Proof Verified (#${vp.proofHash.slice(0, 8)})`
          : `✓ ${kind === 'before' ? 'Before' : 'After'} bay photo uploaded to Magic Link`
      );
      await loadOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Camera upload failed');
    } finally {
      setUploadingKind(null);
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadOrders = useCallback(async () => {
    try {
      setLoading(true);
      const res = await autoRepairService.getOrders();
      setOrders(res.data?.data || []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // NHTSA VIN Auto-Decode
  const handleDecodeVin = async () => {
    const clean = intake.vin.trim().toUpperCase();
    if (clean.length < 11) {
      showToast('Enter at least 11 characters of the VIN to decode via NHTSA');
      return;
    }
    setDecodingVin(true);
    try {
      const res = await autoRepairService.decodeVin(clean);
      const d = res.data?.data;
      if (d) {
        setIntake((prev) => ({
          ...prev,
          vin: d.vin || clean,
          year: d.year ? String(d.year) : prev.year,
          make: d.make || prev.make,
          model: d.model || prev.model,
        }));
        showToast(
          d.make
            ? `✓ NHTSA Decoded: ${d.year || ''} ${d.make} ${d.model || ''}`.trim()
            : 'VIN checked — enter Year/Make/Model manually if unlisted'
        );
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not decode VIN');
    } finally {
      setDecodingVin(false);
    }
  };

  // Create Repair Order
  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingIntake(true);
    try {
      await autoRepairService.createOrder({
        vin: intake.vin.trim().toUpperCase(),
        year: intake.year ? Number(intake.year) : null,
        make: intake.make || null,
        model: intake.model || null,
        licensePlate: intake.licensePlate || undefined,
        odometerIn: intake.odometerIn ? Number(intake.odometerIn) : null,
        obdCodes: intake.obdCodes || undefined,
        clientName: intake.clientName || 'Vehicle Owner',
        clientPhone: intake.clientPhone,
        serviceType: intake.serviceType,
      });
      setShowIntake(false);
      setIntake({
        vin: '',
        year: '',
        make: '',
        model: '',
        licensePlate: '',
        odometerIn: '',
        obdCodes: '',
        clientName: '',
        clientPhone: '',
        serviceType: 'Brake Pad & Rotor Service',
      });
      showToast('✓ Vehicle checked into bay & Magic Link generated');
      await loadOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to check in vehicle');
    } finally {
      setSubmittingIntake(false);
    }
  };

  // Advance / Change Status
  const handleStatusChange = async (orderId: string, nextStatus: string) => {
    try {
      await autoRepairService.updateStatus(orderId, { status: nextStatus });
      showToast(`✓ Repair Order moved to ${nextStatus.replace(/_/g, ' ')}`);
      await loadOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Status update failed');
    }
  };

  // Submit Estimate or Change Order
  const handleSubmitEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!estimateModal) return;
    setEstimateLoading(true);
    setGuardrailResult(null);
    try {
      const payloadItems = estimateRows.map((r) => ({
        serviceKey: r.serviceKey || r.description,
        description: r.description,
        partCost: Number(r.partCost) || 0,
        laborHours: Number(r.laborHours) || 0,
        laborRate: Number(r.laborRate) || 130,
      }));

      const res =
        estimateModal.mode === 'change_order'
          ? await autoRepairService.addChangeOrder(estimateModal.order.id, {
              items: payloadItems,
              reason: changeReason || 'Additional issue discovered on lift',
              depositPercent,
            })
          : await autoRepairService.submitEstimate(estimateModal.order.id, {
              items: payloadItems,
              depositPercent,
              taxRatePct,
              shopSuppliesFee,
            });

      const evalData = res.data?.data?.fairPriceEvaluation;
      setGuardrailResult(evalData);
      showToast(
        evalData?.passed
          ? '✓ FairPriceVerified! Ready for 1-tap customer Magic Link approval'
          : '⚠️ Flagged PENDING_MANUAL_REVIEW (>20% US regional labor variance)'
      );
      await loadOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Estimate submission failed');
    } finally {
      setEstimateLoading(false);
    }
  };

  // Upload DVI Before & After Photos
  const handleUploadDvi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dviModal) return;
    const photos: Array<{ kind: 'before' | 'after' | 'inspection'; url: string; label?: string }> = [];
    if (beforeUrl.trim()) photos.push({ kind: 'before', url: beforeUrl.trim(), label: `Before — ${photoLabel}` });
    if (afterUrl.trim()) photos.push({ kind: 'after', url: afterUrl.trim(), label: `After — ${photoLabel}` });
    if (photos.length === 0) {
      showToast('Provide at least a Before or After photo URL');
      return;
    }
    setDviLoading(true);
    setVisionResult(null);
    try {
      const res = await autoRepairService.uploadPhotos(dviModal.id, photos);
      const vp = res.data?.data?.visionProof;
      setVisionResult(vp);
      showToast(
        vp?.verified
          ? `✓ AI Vision Proof-of-Work Verified (#${vp.proofHash.slice(0, 8)})`
          : vp
          ? '⚠️ Vision Proof flagged — ensure distinct Before & After photos'
          : '✓ Inspection photo attached to Magic Link'
      );
      await loadOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Photo upload failed');
    } finally {
      setDviLoading(false);
    }
  };

  const copyMagicLink = async (orderId: string) => {
    const url = `${window.location.origin}/b/${orderId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(orderId);
      showToast('✓ Customer Magic Link copied — paste into SMS or WhatsApp');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      /* ignore */
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (o.vehicle?.vin || '').toLowerCase().includes(q) ||
      (o.vehicle?.make || '').toLowerCase().includes(q) ||
      (o.vehicle?.model || '').toLowerCase().includes(q) ||
      (o.vehicle?.licensePlate || '').toLowerCase().includes(q) ||
      (o.clientName || '').toLowerCase().includes(q) ||
      (o.serviceType || '').toLowerCase().includes(q)
    );
  });

  const agentBookedCount = orders.filter((o) => o.isBookedByAgent).length;
  const fairPriceCount = orders.filter((o) => o.fairPriceVerified).length;
  const reviewCount = orders.filter((o) => o.status === 'PENDING_MANUAL_REVIEW').length;
  const estimateSubtotal = estimateRows.reduce(
    (s, r) => s + (Number(r.partCost) || 0) + (Number(r.laborHours) || 0) * (Number(r.laborRate) || 130),
    0
  );

  return (
    <DashboardLayout osName="Auto Repair OS" osIcon="directions_car" osColor="clay" navItems={AUTO_REPAIR_NAV}>
      <Breadcrumbs items={[{ label: 'Auto Repair Bays', path: '/auto-repair' }]} />

      <div className="px-2 sm:px-6 py-3 sm:py-6 space-y-5">
        {toast && (
          <div className="fixed top-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 px-4 py-3 rounded-xl bg-[#0c1020]/95 backdrop-blur-xl text-white text-xs font-bold shadow-xl border border-[var(--clay)]/60 flex items-center gap-2">
            <Sparkles size={14} className="text-[var(--clay)] shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-[var(--warm-ink)]" style={{ fontFamily: 'var(--font-headline)' }}>
                Auto Repair Bay Command
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[var(--clay)]/15 text-[var(--clay)] border border-[var(--clay)]/30">
                US Auto Repair · MCP Ready
              </span>
            </div>
            <p className="text-xs text-[var(--soft-stone)] mt-1">
              NHTSA VIN intake, AI Fair-Price Guardrail, US Change Orders, DVI Vision Proof-of-Work &amp; 1-tap SMS Magic Links
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowIntake(true)}
            className="pg-btn pg-btn-primary"
          >
            <Plus size={16} />
            <span>Check In Vehicle (VIN)</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="pg-glass p-4">
            <p className="text-[11px] font-mono uppercase text-[var(--soft-stone)]">Active Repair Orders</p>
            <p className="text-2xl font-black text-[var(--warm-ink)] mt-1">{orders.length}</p>
            <p className="text-[11px] text-[var(--soft-stone)] mt-0.5">Live bays tracked</p>
          </div>
          <div className="pg-glass p-4">
            <p className="text-[11px] font-mono uppercase text-[#5ee39a]">FairPriceVerified</p>
            <p className="text-2xl font-black text-[#5ee39a] mt-1">{fairPriceCount}</p>
            <p className="text-[11px] text-[var(--soft-stone)] mt-0.5">Within 20% US avg labor</p>
          </div>
          <div className="pg-glass p-4">
            <p className="text-[11px] font-mono uppercase text-[#c4cbff]">Booked by AI Agents</p>
            <p className="text-2xl font-black text-[#c4cbff] mt-1">{agentBookedCount}</p>
            <p className="text-[11px] text-[var(--soft-stone)] mt-0.5">Via MCP server</p>
          </div>
          <div className="pg-glass p-4">
            <p className="text-[11px] font-mono uppercase text-[#f0b46a]">Manual Review Queue</p>
            <p className="text-2xl font-black text-[#f0b46a] mt-1">{reviewCount}</p>
            <p className="text-[11px] text-[var(--soft-stone)] mt-0.5">&gt;20% labor variance alerts</p>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center">
          <div className="pg-scroll-row pb-1">
            {STATUS_OPTIONS.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setStatusFilter(s.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                  statusFilter === s.key
                    ? 'bg-[var(--clay)] text-[#1a0f0a]'
                    : 'bg-white/[0.04] text-[var(--soft-stone)] border border-white/10 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="relative md:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--soft-stone)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search VIN, plate, customer..."
              className="pg-input pl-9 text-xs"
            />
          </div>
        </div>

        {/* Repair Orders Grid */}
        {loading ? (
          <div className="pg-glass p-12 text-center text-sm text-[var(--soft-stone)]">Loading repair bays…</div>
        ) : filteredOrders.length === 0 ? (
          <div className="pg-glass p-10 text-center space-y-3">
            <Car size={36} className="mx-auto text-[var(--clay)]" />
            <h3 className="text-base font-bold text-white">No Repair Orders Yet</h3>
            <p className="text-xs text-[var(--soft-stone)] max-w-md mx-auto">
              Check in your first vehicle using its 17-character VIN (auto-decoded via NHTSA), or let an AI agent book a bay through <code className="font-mono">pabandi_book_auto_repair</code>.
            </p>
            <button type="button" onClick={() => setShowIntake(true)} className="pg-btn pg-btn-primary">
              <Plus size={16} />
              <span>Check In First Vehicle</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredOrders.map((order) => {
              const vehTitle =
                [order.vehicle?.year, order.vehicle?.make, order.vehicle?.model].filter(Boolean).join(' ') || 'Vehicle';
              const isManualReview = order.status === 'PENDING_MANUAL_REVIEW';
              const photoCount = Array.isArray(order.dviPhotos) ? order.dviPhotos.length : 0;

              return (
                <div
                  key={order.id}
                  className="pg-glass p-5 flex flex-col justify-between gap-4"
                  style={{
                    borderColor: isManualReview ? 'rgba(240,180,106,0.45)' : 'rgba(255,255,255,0.1)',
                  }}
                >
                  <div className="space-y-3">
                    {/* Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase"
                        style={{
                          background: isManualReview
                            ? 'rgba(240,180,106,0.18)'
                            : order.status === 'READY'
                            ? 'rgba(94,227,154,0.18)'
                            : 'rgba(224,138,99,0.18)',
                          color: isManualReview ? '#f0b46a' : order.status === 'READY' ? '#5ee39a' : '#ffd2b8',
                        }}
                      >
                        {String(order.status).replace(/_/g, ' ')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {order.isBookedByAgent && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#7c8cff]/15 text-[#c4cbff] border border-[#7c8cff]/35">
                            <Bot size={11} /> Agent
                          </span>
                        )}
                        {order.fairPriceVerified && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#5ee39a]/15 text-[#5ee39a] border border-[#5ee39a]/35">
                            <ShieldCheck size={11} /> FairPrice
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Vehicle & Service */}
                    <div>
                      <h3 className="text-base font-bold text-white m-0">{vehTitle}</h3>
                      <p className="text-xs font-mono text-[var(--soft-stone)] m-0 mt-0.5">
                        VIN: {order.vehicle?.vin || 'N/A'}
                        {order.vehicle?.licensePlate ? ` · ${order.vehicle.licensePlate}` : ''}
                      </p>
                      <p className="text-xs font-semibold text-[#ffd2b8] mt-1.5 mb-0">{order.serviceType}</p>
                    </div>

                    {/* Customer & Estimate Summary */}
                    <div className="p-3 rounded-xl bg-black/30 border border-white/10 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-white m-0">{order.clientName || 'Vehicle Owner'}</p>
                        <p className="text-[11px] font-mono text-[var(--soft-stone)] m-0">{order.clientPhone || 'No phone'}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold text-white m-0">${Number(order.totalAmount || 0).toFixed(2)}</p>
                        <p className="text-[10px] font-mono text-[#5ee39a] m-0">
                          {order.depositPaid ? 'Deposit Paid' : `Dep $${Number(order.depositAmount || 0).toFixed(0)}`}
                        </p>
                      </div>
                    </div>

                    {/* Vision Proof & DVI count */}
                    <div className="flex items-center justify-between text-[11px] font-mono text-[var(--soft-stone)]">
                      <span>DVI Photos: {photoCount}</span>
                      {order.visionProofHash ? (
                        <span className="text-[#5ee39a]">✓ Vision #{String(order.visionProofHash).slice(0, 8)}</span>
                      ) : (
                        <span>No Vision Proof yet</span>
                      )}
                    </div>

                    {/* Status Dropdown */}
                    <select
                      aria-label="Update repair order status"
                      value={order.status}
                      onChange={(e) => void handleStatusChange(order.id, e.target.value)}
                      className="pg-select text-xs py-2"
                    >
                      <option value="CHECKED_IN">1. Checked In</option>
                      <option value="INSPECTING">2. Inspecting (DVI)</option>
                      <option value="NEEDS_APPROVAL">3. Needs Customer Approval</option>
                      <option value="PENDING_MANUAL_REVIEW">⚠️ Pending Manual Review</option>
                      <option value="IN_PROGRESS">4. In Progress (On Lift)</option>
                      <option value="READY">5. Ready for Pickup</option>
                    </select>
                  </div>

                  {/* Card Actions */}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        const existingItems = order.itemizedEstimate?.items;
                        setEstimateRows(
                          Array.isArray(existingItems) && existingItems.length > 0
                            ? existingItems.map((it: any) => ({
                                serviceKey: it.serviceKey || it.description || 'brakes',
                                description: it.description || '',
                                partCost: Number(it.partCost) || 0,
                                laborHours: Number(it.laborHours) || 1,
                                laborRate: Number(it.laborRate) || 130,
                              }))
                            : [{ serviceKey: order.serviceType || 'brakes', description: order.serviceType || 'Repair Labor & Parts', partCost: 120, laborHours: 1.5, laborRate: 130 }]
                        );
                        setGuardrailResult(order.fairPriceReport || null);
                        setEstimateModal({ order, mode: 'estimate' });
                      }}
                      className="py-2 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                    >
                      <Wrench size={13} />
                      <span>Estimate</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEstimateRows([{ serviceKey: 'brakes', description: 'Additional Brake Caliper Replacement', partCost: 110, laborHours: 1.0, laborRate: 130 }]);
                        setChangeReason('');
                        setGuardrailResult(null);
                        setEstimateModal({ order, mode: 'change_order' });
                      }}
                      className="py-2 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-[#f0b46a] flex items-center justify-center gap-1.5"
                    >
                      <FilePlus2 size={13} />
                      <span>+ Change Order</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBeforeUrl('');
                        setAfterUrl('');
                        setVisionResult(order.visionProofReport || null);
                        setDviModal(order);
                      }}
                      className="py-2 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                    >
                      <Camera size={13} />
                      <span>DVI Photos</span>
                    </button>

                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void copyMagicLink(order.id)}
                        className="flex-1 py-2 px-2 rounded-xl bg-[var(--clay)]/20 hover:bg-[var(--clay)]/35 border border-[var(--clay)]/40 text-xs font-bold text-[#ffd2b8] flex items-center justify-center gap-1"
                        title="Copy Customer Magic Link"
                      >
                        {copiedId === order.id ? <Check size={13} /> : <Copy size={13} />}
                        <span>Link</span>
                      </button>
                      <a
                        href={`/b/${order.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white flex items-center justify-center"
                        title="Preview Customer Tracker"
                      >
                        <ExternalLink size={13} />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* MODAL 1: VIN Intake & Check-In (Mobile Bottom Sheet) */}
        {showIntake && (
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-[#0c1020]/95 backdrop-blur-2xl border-t sm:border border-white/15 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-8 sm:pb-6 max-w-lg w-full shadow-2xl max-h-[92dvh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div>
                  <h3 className="font-bold text-lg text-white m-0">Check In Vehicle (VIN Intake)</h3>
                  <p className="text-xs text-[var(--soft-stone)] m-0">Auto-decodes Year, Make &amp; Model via US NHTSA API</p>
                </div>
                <button type="button" onClick={() => setShowIntake(false)} className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-white">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateOrder} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">17-Character VIN</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={intake.vin}
                      onChange={(e) => setIntake({ ...intake, vin: e.target.value.toUpperCase() })}
                      placeholder="1HGCV1F30MA000001"
                      className="pg-input font-mono uppercase flex-1"
                    />
                    <button
                      type="button"
                      disabled={decodingVin}
                      onClick={() => void handleDecodeVin()}
                      className="pg-btn pg-btn-ghost shrink-0"
                    >
                      {decodingVin ? 'Decoding…' : 'Decode VIN'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">Year</label>
                    <input type="number" value={intake.year} onChange={(e) => setIntake({ ...intake, year: e.target.value })} placeholder="2021" className="pg-input" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">Make</label>
                    <input type="text" value={intake.make} onChange={(e) => setIntake({ ...intake, make: e.target.value })} placeholder="HONDA" className="pg-input" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">Model</label>
                    <input type="text" value={intake.model} onChange={(e) => setIntake({ ...intake, model: e.target.value })} placeholder="Accord" className="pg-input" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">License Plate</label>
                    <input type="text" value={intake.licensePlate} onChange={(e) => setIntake({ ...intake, licensePlate: e.target.value.toUpperCase() })} placeholder="IL-8842X" className="pg-input font-mono uppercase" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">Service Type</label>
                    <input type="text" required value={intake.serviceType} onChange={(e) => setIntake({ ...intake, serviceType: e.target.value })} className="pg-input" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">Odometer In (Miles — BAR Legal)</label>
                    <input
                      type="number"
                      min={0}
                      value={intake.odometerIn}
                      onChange={(e) => setIntake({ ...intake, odometerIn: e.target.value })}
                      placeholder="64250"
                      className="pg-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">OBD-II Codes (Optional)</label>
                    <input
                      type="text"
                      value={intake.obdCodes}
                      onChange={(e) => setIntake({ ...intake, obdCodes: e.target.value.toUpperCase() })}
                      placeholder="P0420, P0301"
                      className="pg-input font-mono uppercase"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">Owner Name</label>
                    <input type="text" required value={intake.clientName} onChange={(e) => setIntake({ ...intake, clientName: e.target.value })} placeholder="Marcus Bell" className="pg-input" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">Owner US Phone (SMS)</label>
                    <input type="tel" required value={intake.clientPhone} onChange={(e) => setIntake({ ...intake, clientPhone: e.target.value })} placeholder="+1 312 555 0199" className="pg-input" />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowIntake(false)} className="pg-btn pg-btn-ghost">Cancel</button>
                  <button type="submit" disabled={submittingIntake} className="pg-btn pg-btn-primary">
                    {submittingIntake ? 'Checking In…' : 'Check In & Create RO'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 2: Estimate Builder & Change Order (AI Fair-Price Guardrail) */}
        {estimateModal && (
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-[#0c1020]/95 backdrop-blur-2xl border-t sm:border border-white/15 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-8 sm:pb-6 max-w-2xl w-full shadow-2xl max-h-[92dvh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div>
                  <h3 className="font-bold text-lg text-white m-0">
                    {estimateModal.mode === 'change_order' ? 'Supplemental Change Order' : 'Itemized Estimate Builder'}
                  </h3>
                  <p className="text-xs text-[var(--soft-stone)] m-0">
                    Automatically screened by Pabandi AI Fair-Price Guardrail (&le;20% US regional labor variance)
                  </p>
                </div>
                <button type="button" onClick={() => setEstimateModal(null)} className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-white">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitEstimate} className="space-y-4">
                {estimateModal.mode === 'change_order' && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">
                      Reason for Supplemental Work (Required for US Auto Repair Compliance)
                    </label>
                    <input
                      type="text"
                      required
                      value={changeReason}
                      onChange={(e) => setChangeReason(e.target.value)}
                      placeholder="e.g. Seized front-left brake caliper discovered on lift"
                      className="pg-input"
                    />
                  </div>
                )}

                <div className="space-y-2.5">
                  {estimateRows.map((row, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={row.description}
                          onChange={(e) => {
                            const next = [...estimateRows];
                            next[idx] = { ...next[idx], description: e.target.value, serviceKey: e.target.value };
                            setEstimateRows(next);
                          }}
                          placeholder="Line item description (e.g. Front Brake Pads)"
                          className="pg-input flex-1 text-xs"
                        />
                        {estimateRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setEstimateRows(estimateRows.filter((_, i) => i !== idx))}
                            className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-300 flex items-center justify-center shrink-0"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-mono text-[var(--soft-stone)] mb-0.5">Parts ($)</label>
                          <input
                            type="number"
                            step="0.01"
                            value={row.partCost}
                            onChange={(e) => {
                              const next = [...estimateRows];
                              next[idx] = { ...next[idx], partCost: Number(e.target.value) };
                              setEstimateRows(next);
                            }}
                            className="pg-input text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-[var(--soft-stone)] mb-0.5">Labor (hrs)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={row.laborHours}
                            onChange={(e) => {
                              const next = [...estimateRows];
                              next[idx] = { ...next[idx], laborHours: Number(e.target.value) };
                              setEstimateRows(next);
                            }}
                            className="pg-input text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono text-[var(--soft-stone)] mb-0.5">Rate ($/hr)</label>
                          <input
                            type="number"
                            value={row.laborRate}
                            onChange={(e) => {
                              const next = [...estimateRows];
                              next[idx] = { ...next[idx], laborRate: Number(e.target.value) };
                              setEstimateRows(next);
                            }}
                            className="pg-input text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setEstimateRows([...estimateRows, { serviceKey: 'diagnostic', description: '', partCost: 0, laborHours: 1.0, laborRate: 130 }])
                    }
                    className="pg-btn pg-btn-ghost w-full text-xs"
                  >
                    <Plus size={14} /> Add Line Item
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3 text-xs">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-mono text-[var(--soft-stone)] mb-1">Deposit %</label>
                      <input
                        type="number"
                        min={10}
                        max={100}
                        value={depositPercent}
                        onChange={(e) => setDepositPercent(Number(e.target.value))}
                        className="pg-input py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-[var(--soft-stone)] mb-1">Parts Tax %</label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={20}
                        value={taxRatePct}
                        onChange={(e) => setTaxRatePct(Number(e.target.value))}
                        className="pg-input py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-[var(--soft-stone)] mb-1">Shop/EPA Fee ($)</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        value={shopSuppliesFee}
                        onChange={(e) => setShopSuppliesFee(Number(e.target.value))}
                        className="pg-input py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <span className="text-[11px] font-mono text-[var(--soft-stone)]">
                      Parts + Labor ${estimateSubtotal.toFixed(2)} + EPA/Tax
                    </span>
                    <span className="text-base font-bold font-mono text-white">
                      $
                      {(
                        estimateSubtotal +
                        (estimateModal.mode === 'estimate'
                          ? (Number(shopSuppliesFee) || 0) +
                            (estimateRows.reduce((s, r) => s + (Number(r.partCost) || 0), 0) * (Number(taxRatePct) || 0)) / 100
                          : 0)
                      ).toFixed(2)}{' '}
                      USD
                    </span>
                  </div>
                </div>

                {guardrailResult && (
                  <div
                    className="p-3.5 rounded-xl text-xs space-y-1.5"
                    style={{
                      background: guardrailResult.passed ? 'rgba(94,227,154,0.12)' : 'rgba(240,180,106,0.14)',
                      border: `1px solid ${guardrailResult.passed ? 'rgba(94,227,154,0.4)' : 'rgba(240,180,106,0.45)'}`,
                    }}
                  >
                    <div className="flex items-center gap-2 font-bold text-white">
                      {guardrailResult.passed ? (
                        <ShieldCheck size={16} className="text-[#5ee39a]" />
                      ) : (
                        <AlertTriangle size={16} className="text-[#f0b46a]" />
                      )}
                      <span>AI Fair-Price Guardrail: {guardrailResult.badge}</span>
                    </div>
                    <p className="m-0 text-[var(--soft-stone)]">{guardrailResult.summary}</p>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setEstimateModal(null)} className="pg-btn pg-btn-ghost">Close</button>
                  <button type="submit" disabled={estimateLoading} className="pg-btn pg-btn-primary">
                    {estimateLoading
                      ? 'Running AI Fair-Price Check…'
                      : estimateModal.mode === 'change_order'
                      ? 'Send Change Order & Verify Price'
                      : 'Verify Price & Publish to Magic Link'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 3: DVI Photos & AI Vision Proof-of-Work */}
        {dviModal && (
          <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-[#0c1020]/95 backdrop-blur-2xl border-t sm:border border-white/15 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-8 sm:pb-6 max-w-lg w-full shadow-2xl max-h-[92dvh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div>
                  <h3 className="font-bold text-lg text-white m-0">DVI Photos &amp; Vision Proof-of-Work</h3>
                  <p className="text-xs text-[var(--soft-stone)] m-0">
                    Upload Before &amp; After photos to cryptographically verify repair completion
                  </p>
                </div>
                <button type="button" onClick={() => setDviModal(null)} className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-white">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleUploadDvi} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--soft-stone)] mb-1">Part / Inspection Label</label>
                  <input type="text" value={photoLabel} onChange={(e) => setPhotoLabel(e.target.value)} placeholder="Front Brake Rotor & Pads" className="pg-input" />
                </div>

                {/* 1-Tap Native Mobile Bay Camera Buttons */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="cursor-pointer rounded-2xl border border-dashed border-white/20 bg-white/[0.04] hover:bg-white/[0.08] p-3 flex flex-col items-center justify-center text-center gap-2 transition-colors min-h-[132px]">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handleCameraCapture('before', e.target.files?.[0])}
                    />
                    {beforePreview || beforeUrl ? (
                      <img
                        src={beforePreview || beforeUrl}
                        alt="Before preview"
                        className="w-full h-20 object-cover rounded-xl border border-white/10"
                      />
                    ) : (
                      <Camera size={24} className="text-[#e08a63]" />
                    )}
                    <span className="text-xs font-bold text-white">
                      {uploadingKind === 'before' ? 'Uploading…' : beforeUrl ? '✓ Retake Before' : 'Snap "Before" Photo'}
                    </span>
                  </label>

                  <label className="cursor-pointer rounded-2xl border border-dashed border-white/20 bg-white/[0.04] hover:bg-white/[0.08] p-3 flex flex-col items-center justify-center text-center gap-2 transition-colors min-h-[132px]">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handleCameraCapture('after', e.target.files?.[0])}
                    />
                    {afterPreview || afterUrl ? (
                      <img
                        src={afterPreview || afterUrl}
                        alt="After preview"
                        className="w-full h-20 object-cover rounded-xl border border-white/10"
                      />
                    ) : (
                      <Camera size={24} className="text-[#5ee39a]" />
                    )}
                    <span className="text-xs font-bold text-white">
                      {uploadingKind === 'after' ? 'Uploading…' : afterUrl ? '✓ Retake After' : 'Snap "After" Photo'}
                    </span>
                  </label>
                </div>

                <details className="text-xs text-[var(--soft-stone)]">
                  <summary className="cursor-pointer select-none py-1">Or paste desktop image URLs manually</summary>
                  <div className="space-y-2.5 pt-2">
                    <div>
                      <label className="block text-[11px] mb-1">Before Repair Photo URL</label>
                      <input type="url" value={beforeUrl} onChange={(e) => setBeforeUrl(e.target.value)} placeholder="https://.../before-worn-pad.jpg" className="pg-input font-mono text-xs" />
                    </div>
                    <div>
                      <label className="block text-[11px] mb-1">After Repair Photo URL</label>
                      <input type="url" value={afterUrl} onChange={(e) => setAfterUrl(e.target.value)} placeholder="https://.../after-new-pad.jpg" className="pg-input font-mono text-xs" />
                    </div>
                  </div>
                </details>

                {visionResult && (
                  <div
                    className="p-3.5 rounded-xl text-xs space-y-1"
                    style={{
                      background: visionResult.verified ? 'rgba(94,227,154,0.12)' : 'rgba(240,180,106,0.14)',
                      border: `1px solid ${visionResult.verified ? 'rgba(94,227,154,0.4)' : 'rgba(240,180,106,0.45)'}`,
                    }}
                  >
                    <p className="font-bold text-white m-0">
                      {visionResult.verified ? '✓ AI Vision Proof Verified' : '⚠️ Vision Check Flagged'}
                    </p>
                    <p className="text-[var(--soft-stone)] m-0">{visionResult.summary}</p>
                    {visionResult.proofHash && (
                      <p className="font-mono text-[10px] text-[#5ee39a] m-0 break-all">
                        SHA-256: {visionResult.proofHash}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setDviModal(null)} className="pg-btn pg-btn-ghost">Close</button>
                  <button type="submit" disabled={dviLoading} className="pg-btn pg-btn-primary">
                    {dviLoading ? 'Verifying with Vision AI…' : 'Attach Photos & Hash Proof'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
