import { useCallback, useEffect, useState } from 'react';
import DashboardLayout from '../../../components/DashboardLayout';
import { Button, Card, Input } from '../../../components/primitives';
import { getAuthToken } from '../../../utils/authToken';

const API_BASE = import.meta.env.VITE_API_URL || 'https://api.pabandi.com';
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` });

export function TaxonomySettingsPage() {
  const [tags, setTags] = useState<any[]>([]);
  const [segments, setSegments] = useState<any[]>([]);
  const [tagName, setTagName] = useState('');
  const [segmentName, setSegmentName] = useState('');
  const [segmentStatus, setSegmentStatus] = useState('');

  const load = useCallback(async () => {
    try {
      const [t, s] = await Promise.all([
        fetch(`${API_BASE}/api/v1/crm/taxonomy/tags`, { headers: headers() }),
        fetch(`${API_BASE}/api/v1/crm/taxonomy/segments?objectType=client`, { headers: headers() }),
      ]);
      if (t.ok) setTags((await t.json()).data || []);
      if (s.ok) setSegments((await s.json()).data || []);
    } catch {
      // Settings still render with empty lists if the API is unreachable.
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const addTag = async () => {
    if (!tagName.trim()) return;
    await fetch(`${API_BASE}/api/v1/crm/taxonomy/tags`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ name: tagName.trim() }),
    });
    setTagName('');
    await load();
  };

  const addSegment = async () => {
    if (!segmentName.trim()) return;
    await fetch(`${API_BASE}/api/v1/crm/taxonomy/segments`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        name: segmentName.trim(), objectType: 'client', isShared: true,
        filters: segmentStatus ? { status: segmentStatus } : {},
      }),
    });
    setSegmentName('');
    setSegmentStatus('');
    await load();
  };

  return (
    <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
      <div className="max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[var(--warm-ink)]">Tags & smart lists</h1>
          <p className="text-sm text-[var(--soft-stone)]">Label clients and save filters your whole team can reuse.</p>
        </div>

        <Card className="space-y-3">
          <h2 className="font-bold text-[var(--warm-ink)]">Tags</h2>
          <div className="flex gap-2">
            <Input label="New tag" value={tagName} onChange={(e: any) => setTagName(e.target.value)} />
            <Button variant="primary" onClick={addTag} disabled={!tagName.trim()}>Add</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <span key={tag.id} className="flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: tag.color, color: 'var(--warm-ink)' }}>
                {tag.name}
                <button
                  onClick={async () => {
                    await fetch(`${API_BASE}/api/v1/crm/taxonomy/tags/${tag.id}`, { method: 'DELETE', headers: headers() });
                    await load();
                  }}
                  className="text-[var(--dusty-rose)]"
                  aria-label={`Delete tag ${tag.name}`}
                >✕</button>
              </span>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-bold text-[var(--warm-ink)]">Smart lists</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <Input label="List name" value={segmentName} onChange={(e: any) => setSegmentName(e.target.value)} />
            <label className="block">
              <span className="text-xs font-bold text-[var(--warm-ink)]">Status is</span>
              <select
                value={segmentStatus}
                onChange={(e) => setSegmentStatus(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--warm-sand)] bg-white px-3 text-sm"
              >
                <option value="">Any status</option>
                <option value="ACTIVE">Active</option>
                <option value="AT_RISK">At risk</option>
                <option value="VIP">VIP</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </label>
            <Button variant="primary" onClick={addSegment} disabled={!segmentName.trim()}>Save list</Button>
          </div>
          <div className="space-y-1">
            {segments.map((segment) => (
              <div key={segment.id} className="flex items-center justify-between rounded-xl bg-[var(--cream)] p-3 text-sm">
                <span className="text-[var(--warm-ink)]">{segment.name} {segment.filters?.status ? `· ${segment.filters.status}` : ''}</span>
                <button
                  onClick={async () => {
                    await fetch(`${API_BASE}/api/v1/crm/taxonomy/segments/${segment.id}`, { method: 'DELETE', headers: headers() });
                    await load();
                  }}
                  className="min-h-[40px] min-w-[40px] text-[var(--dusty-rose)]"
                  aria-label={`Delete list ${segment.name}`}
                >✕</button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </DashboardLayout>
  );
}
