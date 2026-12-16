import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Card } from '../../components/primitives/Card';
import { Button } from '../../components/primitives/Button';
import { JobCheckinPanel } from './components/JobCheckinPanel';
import { getAuthToken } from '../../utils/authToken';
import { useAuthStore } from '../../store/authStore';
const API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';
const getHeaders = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` });
const api = {
  get: async (url: string) => { const r = await fetch(API_BASE + url, { headers: getHeaders() }); return { data: await r.json() }; },
  post: async (url: string, data: any) => { const r = await fetch(API_BASE + url, { method: 'POST', headers: getHeaders(), body: JSON.stringify(data) }); return { data: await r.json() }; },
  patch: async (url: string, data: any) => { const r = await fetch(API_BASE + url, { method: 'PATCH', headers: getHeaders(), body: JSON.stringify(data) }); return { data: await r.json() }; }
};
import { Input } from '../../components/primitives/Input';

type JobData = {
  id: string;
  serviceType: string;
  scheduledDate: string | Date;
  scheduledTime: string;
  status: string;
  price: number;
  client?: { name: string; passportId?: string };
  assignments?: { employee: { id: string; name: string; deliveryScore: number } }[];
};

export function ContactJobDetailPage() {
  const { id: jobId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [job, setJob] = useState<JobData | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<JobData>>({});
  
  // The CRM router resolves the business from the caller when no id is given;
  // sending the literal 'default' made every job detail request 403.
  const businessId =
    localStorage.getItem('businessId') ||
    (useAuthStore.getState().user as any)?.business?.id ||
    '';

  useEffect(() => {
    if (jobId) loadJob();
  }, [jobId]);

  const loadJob = async () => {
    try {
      const res = await api.get(`/api/v1/jobs/${jobId}?businessId=${businessId}`);
      const payload = res.data?.data ?? res.data;
      if (payload && payload.id) {
        setJob(payload);
        setEditForm(payload);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCheckIn = async () => {
    try {
      await api.post(`/api/v1/jobs/${jobId}/checkin?businessId=${businessId}`, {});
      loadJob();
    } catch (err) {
      console.error(err);
    }
  };

  const handleCheckOut = async () => {
    try {
      await api.post(`/api/v1/jobs/${jobId}/checkout?businessId=${businessId}`, {});
      loadJob();
    } catch (err) {
      console.error(err);
    }
  };

  const saveEdits = async () => {
    try {
      await api.patch(`/api/v1/jobs/${jobId}?businessId=${businessId}`, editForm);
      setIsEditing(false);
      loadJob();
    } catch (err) {
      console.error(err);
    }
  };

  if (!job) return <div className="p-8 text-[var(--warm-ink)]">Loading job...</div>;

  return (
    <div className="p-6 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-4">
        <Button variant="ghost" onClick={() => navigate(-1)}>← Back</Button>
        <h1 className="text-2xl font-bold text-[var(--warm-ink)] flex-1">{job.serviceType}</h1>
        {!isEditing ? (
          <Button variant="secondary" onClick={() => setIsEditing(true)}>Edit Job</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setIsEditing(false)}>Cancel</Button>
            <Button onClick={saveEdits}>Save Changes</Button>
          </>
        )}
      </div>

      <JobCheckinPanel 
        job={job}
        onCheckIn={handleCheckIn}
        onCheckOut={handleCheckOut}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-6">
          <h3 className="text-lg font-semibold text-[var(--warm-ink)] mb-4">Job Details</h3>
          <div className="space-y-4">
            <div>
              <label className="text-sm text-gray-400">Service Type</label>
              {isEditing ? (
                <Input value={editForm.serviceType} onChange={e => setEditForm({...editForm, serviceType: e.target.value})} />
              ) : (
                <div className="text-[var(--warm-ink)]">{job.serviceType}</div>
              )}
            </div>
            <div>
              <label className="text-sm text-gray-400">Date & Time</label>
              {isEditing ? (
                <div className="flex gap-2">
                  <Input type="date" value={editForm.scheduledDate ? new Date(editForm.scheduledDate).toISOString().split('T')[0] : ''} onChange={e => setEditForm({...editForm, scheduledDate: e.target.value})} />
                  <Input type="time" value={editForm.scheduledTime} onChange={e => setEditForm({...editForm, scheduledTime: e.target.value})} />
                </div>
              ) : (
                <div className="text-[var(--warm-ink)]">{new Date(job.scheduledDate).toLocaleDateString()} at {job.scheduledTime}</div>
              )}
            </div>
            <div>
              <label className="text-sm text-gray-400">Price</label>
              {isEditing ? (
                <Input type="number" value={editForm.price} onChange={e => setEditForm({...editForm, price: parseFloat(e.target.value)})} />
              ) : (
                <div className="text-[var(--warm-ink)]">${job.price}</div>
              )}
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <h3 className="text-lg font-semibold text-[var(--warm-ink)] mb-4">Client & Invoice</h3>
          <div className="space-y-4">
            <div>
              <label className="text-sm text-gray-400">Client</label>
              <div className="text-[var(--warm-ink)]">{job.client?.name || 'No client linked'}</div>
            </div>
            <div>
              <label className="text-sm text-gray-400">Related Invoice</label>
              {job.status === 'COMPLETED' ? (
                <button
                  type="button"
                  onClick={() => navigate((job as any).invoiceId ? `/contact/invoices/${(job as any).invoiceId}` : '/contact/invoices')}
                  className="text-blue-400 cursor-pointer hover:underline bg-transparent border-none p-0 text-left"
                >
                  View Auto-Generated Invoice
                </button>
              ) : (
                <div className="text-gray-500">Invoice will be generated on check-out</div>
              )}
            </div>
          </div>
        </Card>

        {job.assignments && job.assignments.length > 0 && (
          <Card className="p-6 md:col-span-2">
            <h3 className="text-lg font-semibold text-[var(--warm-ink)] mb-4">Assigned Team</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {job.assignments.map((assignment: any) => (
                <div key={assignment.employee.id} className="bg-[var(--warm-sand)]/10 p-4 rounded-xl border border-[var(--warm-sand)]/20">
                  <div className="font-semibold text-[var(--warm-ink)]">{assignment.employee.name}</div>
                  <div className="text-sm text-[var(--soft-stone)] mt-1 flex items-center gap-2">
                    Delivery Score: <span className="font-medium text-[var(--sage)]">{assignment.employee.deliveryScore}%</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
