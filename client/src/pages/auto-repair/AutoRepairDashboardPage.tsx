import React, { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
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
  LayoutGrid,
  List,
} from 'lucide-react';
import { useLocation } from 'react-router-dom';
import {
  WorkspaceKpiGrid,
  WorkspacePendingQueue,
  WorkspaceRegionSettings,
  WorkspaceShell,
  type WorkspacePendingItem,
} from '../../components/workspace';
import SalonTrustPassportPanel from '../../components/salon/SalonTrustPassportPanel';
import { Button } from '../../components/primitives';
import {
  resolveWorkspaceRegion,
  VERTICAL_WORKSPACES,
} from '../../config/verticalWorkspaces';
import { useTheme } from '../../hooks/useTheme';
import { apiClient, autoRepairService } from '../../services/api';

const STATUS_OPTIONS = [
  { key: 'all', label: 'All Bays' },
  { key: 'CHECKED_IN', label: 'Checked In' },
  { key: 'INSPECTING', label: 'Inspecting' },
  { key: 'NEEDS_APPROVAL', label: 'Needs Approval' },
  { key: 'PENDING_MANUAL_REVIEW', label: 'Manual Review' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'READY', label: 'Ready' },
] as const;

const BOARD_COLUMNS = [
  { key: 'CHECKED_IN', label: 'Checked In' },
  { key: 'INSPECTING', label: 'Inspecting' },
  { key: 'NEEDS_APPROVAL', label: 'Needs Approval' },
  { key: 'PENDING_MANUAL_REVIEW', label: 'Manual Review' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'READY', label: 'Ready' },
  { key: 'PICKED_UP', label: 'Picked Up' },
];

const NEXT_STEPS: Record<string, string> = {
  CHECKED_IN: 'Complete DVI inspection',
  INSPECTING: 'Send estimate for customer approval',
  NEEDS_APPROVAL: 'Awaiting customer approval',
  PENDING_MANUAL_REVIEW: 'Coordinator review before approval',
  IN_PROGRESS: 'On lift — track before/after photos',
  READY: 'Send pickup link / collect balance',
  PICKED_UP: 'Invoice and archive the job',
};

const boardStatus = (order: any) => (order.finalPaid || order.pickedUpAt ? 'PICKED_UP' : order.status);
const nextStepFor = (status: string) => NEXT_STEPS[status] || 'Review the job';

interface EstimateBreakdown {
  parts: number;
  labor: number;
  supplies: number;
  tax: number;
  deposit: number;
  total: number;
}

const estimateBreakdown = (order: any): EstimateBreakdown => {
  const items = Array.isArray(order?.itemizedEstimate?.items) ? order.itemizedEstimate.items : [];
  const parts = items.reduce((sum: number, item: any) => sum + (Number(item.partCost) || 0), 0);
  const labor = items.reduce(
    (sum: number, item: any) => sum + (Number(item.laborHours) || 0) * (Number(item.laborRate) || 0),
    0
  );
  const supplies = Number(order?.itemizedEstimate?.shopSuppliesFee || 0);
  const tax = Number(order?.itemizedEstimate?.taxAmount || 0);
  const deposit = Number(order?.depositAmount || 0);
  const computedTotal = parts + labor + supplies + tax + deposit;
  // Use the itemized breakdown as the bar denominator so the segments always
  // sum to 100%; the order total can be stale or exclude a fee not itemized.
  const total = items.length > 0 ? computedTotal : Number(order?.totalAmount || 0);
  return { parts, labor, supplies, tax, deposit, total };
};

interface EstimateRow {
  serviceKey: string;
  description: string;
  partCost: number;
  laborHours: number;
  laborRate: number;
}

export default function AutoRepairDashboardPage() {
  const cfg = VERTICAL_WORKSPACES.auto_repair;
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';
  const initialTab = new URLSearchParams(location.search).get('tab');

  const [wsView, setWsView] = useState<string>(initialTab === 'dvi' ? 'dvi' : initialTab === 'vehicles' ? 'vehicles' : 'bays');
  const [simpleMode, setSimpleMode] = useState(() => {
    try { return window.localStorage.getItem('pbn-autorepair-simple') !== 'false'; } catch { return true; }
  });
  const [dockMode, setDockMode] = useState<'pill' | 'sidebar'>(() => {
    try { return window.localStorage.getItem('pbn-autorepair-dock') === 'sidebar' ? 'sidebar' : 'pill'; } catch { return 'pill'; }
  });
  const advanced = !simpleMode;
  const [profileForm, setProfileForm] = useState<Record<string, any>>({ country: 'US', currency: 'USD' });
  const [squareStatus, setSquareStatus] = useState<any>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');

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
      const [res, profileRes] = await Promise.all([
        autoRepairService.getOrders(),
        apiClient.get('/workspace/auto_repair/profile').catch(() => null),
      ]);
      setOrders(res.data?.data || []);
      if (profileRes?.data?.data?.profile) {
        setProfileForm(profileRes.data.data.profile);
        setSquareStatus(profileRes.data.data.squareStatus || null);
      }
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const region = useMemo(() => resolveWorkspaceRegion(profileForm, 'US'), [profileForm]);
  const { currency } = region;

  const toggleSimpleMode = () => {
    setSimpleMode((curr) => {
      const next = !curr;
      try { window.localStorage.setItem('pbn-autorepair-simple', next ? 'true' : 'false'); } catch { /* ignore */ }
      return next;
    });
  };

  const toggleDockMode = () => {
    setDockMode((curr) => {
      const next = curr === 'pill' ? 'sidebar' : 'pill';
      try { window.localStorage.setItem('pbn-autorepair-dock', next); } catch { /* ignore */ }
      return next;
    });
  };

  const handleSaveSettings = async (event: FormEvent) => {
    event.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiClient.put('/workspace/auto_repair/profile', { profile: profileForm });
      if (res.data?.data?.profile) setProfileForm(res.data.data.profile);
      if (res.data?.data?.squareStatus) setSquareStatus(res.data.data.squareStatus);
      showToast('Shop settings saved.');
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConfirmDeposit = async (item: WorkspacePendingItem) => {
    try {
      await apiClient.post(`/workspace/auto_repair/deposits/${item.id}/confirm`, {});
      showToast(`Deposit confirmed for ${item.title}`);
      await loadOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not confirm deposit');
    }
  };

  const handleRejectDeposit = async (item: WorkspacePendingItem) => {
    try {
      await apiClient.post(`/workspace/auto_repair/deposits/${item.id}/reject`, {});
      showToast(`Marked ${item.title} as needs approval`);
      await loadOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not update deposit');
    }
  };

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

  const copyMagicLink = async (orderId: string, successMessage = 'Customer Magic Link copied — paste into SMS or WhatsApp') => {
    const url = `${window.location.origin}/b/${orderId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(orderId);
      showToast(`✓ ${successMessage}`);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      /* ignore */
    }
  };

  const openEstimate = (order: any, mode: 'estimate' | 'change_order' = 'estimate') => {
    if (mode === 'estimate') {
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
    } else {
      setEstimateRows([{ serviceKey: 'brakes', description: 'Additional Brake Caliper Replacement', partCost: 110, laborHours: 1.0, laborRate: 130 }]);
      setChangeReason('');
      setGuardrailResult(null);
    }
    setEstimateModal({ order, mode });
  };

  const openDvi = (order: any) => {
    setBeforeUrl('');
    setAfterUrl('');
    setVisionResult(order.visionProofReport || null);
    setDviModal(order);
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

  const boardGroups = BOARD_COLUMNS.map((column) => ({
    ...column,
    orders: filteredOrders.filter((order) => boardStatus(order) === column.key),
  }));

  const agentBookedCount = orders.filter((o) => o.isBookedByAgent).length;
  const fairPriceCount = orders.filter((o) => o.fairPriceVerified).length;
  const reviewCount = orders.filter((o) => o.status === 'PENDING_MANUAL_REVIEW').length;
  const photoVerifiedCount = orders.filter((o) => o.visionProofHash).length;
  const dviStartedCount = orders.filter((o) => Array.isArray(o.dviPhotos) && o.dviPhotos.length > 0).length;
  const cleanStreakCount = orders.filter((o) => o.status !== 'PENDING_MANUAL_REVIEW').length;
  const estimateSubtotal = estimateRows.reduce(
    (s, r) => s + (Number(r.partCost) || 0) + (Number(r.laborHours) || 0) * (Number(r.laborRate) || 130),
    0
  );

  const priorityFor = (order: any) => {
    if (order.status === 'PENDING_MANUAL_REVIEW') return { label: 'Review', className: 'bg-[#f0b46a]/18 text-[#f0b46a] border-[#f0b46a]/40' };
    if (order.status === 'READY') return { label: 'Pickup', className: 'bg-[#5ee39a]/18 text-[#5ee39a] border-[#5ee39a]/40' };
    if (order.status === 'IN_PROGRESS') return { label: 'Active', className: 'bg-[#7c8cff]/18 text-[#c4cbff] border-[#7c8cff]/40' };
    return { label: 'Normal', className: 'bg-white/[0.06] text-[var(--soft-stone)] border-white/10' };
  };

  const renderEstimateBar = (order: any) => {
    const breakdown = estimateBreakdown(order);
    if (!breakdown.total) {
      return <p className="text-[11px] text-[var(--soft-stone)] m-0">No itemized estimate yet — open Estimate to price the job.</p>;
    }
    const width = (value: number) => `${Math.max(0, Math.min(100, (value / breakdown.total) * 100))}%`;
    return (
      <div className="space-y-1">
        <div data-testid="estimate-bar" className="flex h-2 overflow-hidden rounded-full bg-white/10">
          <div style={{ width: width(breakdown.parts) || '0%', background: '#e08a63' }} />
          <div style={{ width: width(breakdown.labor) || '0%', background: '#7c8cff' }} />
          <div style={{ width: width(breakdown.supplies) || '0%', background: '#f0b46a' }} />
          <div style={{ width: width(breakdown.tax) || '0%', background: '#9aa7b4' }} />
          <div style={{ width: width(breakdown.deposit) || '0%', background: '#5ee39a' }} />
        </div>
        <div className="flex flex-wrap gap-x-2 text-[10px] font-mono text-[var(--soft-stone)]">
          <span className="text-[#ffd2b8]">Parts ${breakdown.parts.toFixed(0)}</span>
          <span>Labor ${breakdown.labor.toFixed(0)}</span>
          <span>Supplies ${breakdown.supplies.toFixed(0)}</span>
          <span>Tax ${breakdown.tax.toFixed(0)}</span>
          <span className="text-[#5ee39a]">Deposit ${breakdown.deposit.toFixed(0)}</span>
        </div>
      </div>
    );
  };

  const vehiclesInBayCount = orders.filter((o) => !o.finalPaid && o.status !== 'READY').length;
  const pendingApprovalsCount = orders.filter((o) => ['NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW'].includes(o.status)).length;
  const protectedDepositsSum = orders.filter((o) => o.depositPaid).reduce((sum, o) => sum + Number(o.depositAmount || 0), 0);
  const readyForPickupCount = orders.filter((o) => o.status === 'READY' && !o.finalPaid).length;
  const dviCompletionPct = orders.length > 0 ? Math.round((dviStartedCount / orders.length) * 100) : 0;

  const pendingAutoItems: WorkspacePendingItem[] = orders
    .filter((o) => ['NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW', 'READY'].includes(o.status) && (!o.depositPaid || !o.finalPaid))
    .map((o) => ({
      id: o.id,
      title: o.vehicle ? `${o.vehicle.year || ''} ${o.vehicle.make || ''} ${o.vehicle.model || ''}`.trim() : `Order #${o.id.slice(-6)}`,
      subtitle: o.serviceType || o.status,
      clientName: o.clientName || 'Vehicle Owner',
      amount: o.depositPaid ? Math.max(0, Number(o.totalAmount || 0) - Number(o.depositAmount || 0)) : Number(o.depositAmount || o.totalAmount || 0),
      currency,
      status: o.status,
      paymentRail: region.isUS ? 'Square' : 'Raast',
      magicLinkPath: `/b/${o.id}`,
    }));

  return (
    <WorkspaceShell
      config={cfg}
      dockMode={dockMode}
      advanced={advanced}
      isLight={isLight}
      activeView={wsView}
      message={toast}
      onDismissMessage={() => setToast(null)}
      onNavigate={(nextView) => setWsView(nextView)}
      onToggleSimple={toggleSimpleMode}
      onToggleDockMode={toggleDockMode}
      onToggleTheme={toggleTheme}
      onPrimaryCta={() => setShowIntake(true)}
      extraHeaderTools={
        advanced ? (
          <Button variant="ghost" onClick={() => setWsView('trust')}>Trust Passport</Button>
        ) : null
      }
    >
      <div className="space-y-5">
        {wsView === 'deposits' ? (
          <WorkspacePendingQueue
            heading="Pending Approvals & Protected Deposits"
            items={pendingAutoItems}
            currency={currency}
            onConfirm={handleConfirmDeposit}
            onReject={handleRejectDeposit}
            onCopyMagicLink={(item) => {
              const url = `${window.location.origin}/b/${item.id}`;
              navigator.clipboard?.writeText(url).catch(() => {});
              showToast(`Magic Link copied: ${url}`);
            }}
            onOpenItem={(item) => {
              const order = orders.find((o) => o.id === item.id);
              if (order) openEstimateBuilder(order, 'estimate');
            }}
          />
        ) : wsView === 'trust' ? (
          <SalonTrustPassportPanel onMessage={showToast} />
        ) : wsView === 'settings' ? (
          <WorkspaceRegionSettings
            verticalLabel={cfg.label}
            cashModeLabel={cfg.labels.cashModeLabel}
            fallbackCountry="US"
            profileForm={profileForm}
            squareStatus={squareStatus}
            saving={savingSettings}
            simpleMode={simpleMode}
            dockMode={dockMode}
            isLight={isLight}
            onChangeProfile={(patch) => setProfileForm((curr) => ({ ...curr, ...patch }))}
            onSave={handleSaveSettings}
            onToggleSimple={toggleSimpleMode}
            onToggleDockMode={toggleDockMode}
            onToggleTheme={toggleTheme}
            onOpenTrustPassport={() => setWsView('trust')}
            hasTestTarget={orders.length > 0}
            onTestSquareCheckout={() => {
              if (orders[0]) window.open(`/b/${orders[0].id}`, '_blank', 'noopener,noreferrer');
              else setShowIntake(true);
            }}
          />
        ) : (
        <>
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
          <div className="flex flex-wrap items-center gap-2">
            {pendingAutoItems.length > 0 ? (
              <Button variant="secondary" onClick={() => setWsView('deposits')}>
                Pending Approvals ({pendingAutoItems.length})
              </Button>
            ) : null}
            <button
              type="button"
              onClick={() => setShowIntake(true)}
              className="pg-btn pg-btn-primary"
            >
              <Plus size={16} />
              <span>Check In Vehicle (VIN)</span>
            </button>
          </div>
        </div>

        {/* Standardized 4-Card KPI Grid */}
        <WorkspaceKpiGrid
          defs={cfg.kpis}
          values={{
            vehiclesInBay: vehiclesInBayCount,
            pendingApprovals: pendingApprovalsCount,
            protectedDepositsTotal: protectedDepositsSum,
            readyForPickup: readyForPickupCount,
            dviCompletionRate: dviCompletionPct,
          }}
          notes={{
            activeOrdersNote: `${orders.length} total repair orders`,
            manualReviewNote: reviewCount > 0 ? `${reviewCount} manual review holds` : `${fairPriceCount} FairPriceVerified`,
            depositsPaidNote: `${orders.filter((o) => o.depositPaid).length} deposits paid`,
            pickedUpNote: `${orders.filter((o) => o.finalPaid).length} picked up`,
          }}
          currency={currency}
          advanced={advanced}
        />

        {/* Reputation / gamification — reputation only, no prizes or lottery mechanics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="pg-glass p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-mono uppercase text-[var(--soft-stone)]">Photo-Verified</p>
              <span className="text-xs font-mono font-bold text-[#5ee39a]">
                {photoVerifiedCount}/{orders.length}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#5ee39a] transition-all"
                style={{ width: `${orders.length ? Math.min(100, (photoVerifiedCount / orders.length) * 100) : 0}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--soft-stone)]">DVI before/after proof hashed</p>
          </div>
          <div className="pg-glass p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-mono uppercase text-[var(--soft-stone)]">Fair-Price Verified</p>
              <span className="text-xs font-mono font-bold text-[#5ee39a]">
                {fairPriceCount}/{orders.length}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#5ee39a] transition-all"
                style={{ width: `${orders.length ? Math.min(100, (fairPriceCount / orders.length) * 100) : 0}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--soft-stone)]">Within 20% US labor variance</p>
          </div>
          <div className="pg-glass p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-mono uppercase text-[var(--soft-stone)]">DVI Completion</p>
              <span className="text-xs font-mono font-bold text-[#c4cbff]">
                {dviStartedCount}/{orders.length}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#7c8cff] transition-all"
                style={{ width: `${orders.length ? Math.min(100, (dviStartedCount / orders.length) * 100) : 0}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--soft-stone)]">Before/after photos uploaded</p>
          </div>
          <div className="pg-glass p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-mono uppercase text-[var(--soft-stone)]">No Manual-Review Holds</p>
              <span className="text-xs font-mono font-bold text-[#f0b46a]">
                {cleanStreakCount}/{orders.length}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#f0b46a] transition-all"
                style={{ width: `${orders.length ? Math.min(100, (cleanStreakCount / orders.length) * 100) : 0}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--soft-stone)]">Orders not held for coordinator review</p>
          </div>
        </div>
        <p className="text-[11px] text-[var(--soft-stone)] mt-2">
          Reputation only — no prizes, lottery or monetary rewards.
        </p>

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

        {/* View toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--soft-stone)] m-0">
            {filteredOrders.length} of {orders.length} orders
          </p>
          <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                viewMode === 'board' ? 'bg-[var(--clay)] text-[#1a0f0a]' : 'text-[var(--soft-stone)] hover:text-white'
              }`}
            >
              <LayoutGrid size={13} /> Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                viewMode === 'list' ? 'bg-[var(--clay)] text-[#1a0f0a]' : 'text-[var(--soft-stone)] hover:text-white'
              }`}
            >
              <List size={13} /> List
            </button>
          </div>
        </div>

        {/* Repair Orders */}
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
        ) : viewMode === 'board' ? (
          <div className="space-y-3">
            {boardGroups.map((column) => {
              const isReview = column.key === 'PENDING_MANUAL_REVIEW';
              return (
                <section
                  key={column.key}
                  className="overflow-hidden rounded-2xl border bg-white/[0.02]"
                  style={{ borderColor: isReview ? 'rgba(240,180,106,0.35)' : 'rgba(255,255,255,0.1)' }}
                >
                  <header className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
                    <h3 className={`text-xs font-bold uppercase tracking-wider ${isReview ? 'text-[#f0b46a]' : 'text-[var(--warm-ink)]'}`}>
                      {column.label}
                    </h3>
                    <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-mono font-bold text-[var(--soft-stone)]">
                      {column.orders.length}
                    </span>
                  </header>
                  {column.orders.length === 0 ? (
                    <p className="px-3 py-4 text-xs text-[var(--soft-stone)]">No orders in this bay.</p>
                  ) : (
                    <div className="grid gap-2 p-2 sm:grid-cols-2 xl:grid-cols-3">
                      {column.orders.map((order) => {
                        const vehTitle =
                          [order.vehicle?.year, order.vehicle?.make, order.vehicle?.model].filter(Boolean).join(' ') || 'Vehicle';
                        const priority = priorityFor(order);
                        const photoCount = Array.isArray(order.dviPhotos) ? order.dviPhotos.length : 0;
                        return (
                          <div key={order.id} className="rounded-xl border border-white/10 bg-[#0c1020]/70 p-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-white m-0 truncate">{vehTitle}</p>
                                <p className="text-[10px] font-mono text-[var(--soft-stone)] m-0 truncate">
                                  {order.vehicle?.vin || 'N/A'}
                                  {order.vehicle?.licensePlate ? ` · ${order.vehicle.licensePlate}` : ''}
                                </p>
                              </div>
                              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-mono font-bold ${priority.className}`}>
                                {priority.label}
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-[#ffd2b8] m-0">{order.serviceType}</p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-mono text-[var(--soft-stone)]">
                              <span className="rounded bg-white/[0.05] px-1.5 py-0.5">Bay {order.bay || 'TBD'}</span>
                              <span className="rounded bg-white/[0.05] px-1.5 py-0.5">Tech {order.tech || 'TBD'}</span>
                              <span className={order.depositPaid ? 'text-[#5ee39a]' : 'text-[#f0b46a]'}>
                                {order.depositPaid ? 'Deposit Paid' : `Deposit $${Number(order.depositAmount || 0).toFixed(0)}`}
                              </span>
                              <span>DVI {photoCount}</span>
                            </div>
                            {renderEstimateBar(order)}
                            <p className="text-[11px] text-[var(--soft-stone)] m-0">
                              Next: {nextStepFor(boardStatus(order))}
                            </p>
                            <div className="grid grid-cols-2 gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => void copyMagicLink(order.id, 'Approval link copied — send to the customer.')}
                                className="rounded-lg bg-white/[0.06] px-2 py-1.5 text-[10px] font-bold text-white hover:bg-white/[0.12]"
                              >
                                Approval Link
                              </button>
                              <button
                                type="button"
                                onClick={() => void copyMagicLink(order.id, 'Deposit request link copied — send to the customer.')}
                                className="rounded-lg bg-white/[0.06] px-2 py-1.5 text-[10px] font-bold text-[#f0b46a] hover:bg-white/[0.12]"
                              >
                                Request Deposit
                              </button>
                              <button
                                type="button"
                                onClick={() => openEstimate(order)}
                                className="rounded-lg bg-white/[0.06] px-2 py-1.5 text-[10px] font-bold text-white hover:bg-white/[0.12]"
                              >
                                Estimate
                              </button>
                              <button
                                type="button"
                                onClick={() => openDvi(order)}
                                className="rounded-lg bg-white/[0.06] px-2 py-1.5 text-[10px] font-bold text-white hover:bg-white/[0.12]"
                              >
                                DVI Photos
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  boardStatus(order) === 'READY'
                                    ? void copyMagicLink(order.id, 'Pickup link copied — invoice the job.')
                                    : void handleStatusChange(order.id, 'READY')
                                }
                                className="col-span-2 rounded-lg bg-[var(--clay)]/20 px-2 py-1.5 text-[10px] font-bold text-[#ffd2b8] hover:bg-[var(--clay)]/35"
                              >
                                {boardStatus(order) === 'READY' ? 'Complete & Invoice' : 'Mark Ready for Pickup'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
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
                <button type="button" onClick={() => setDviModal(null)} aria-label="Close DVI modal" className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-white">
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
        </>
        )}
      </div>
    </WorkspaceShell>
  );
}
