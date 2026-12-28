import { useMemo, useState } from 'react';
import { apiClient } from '../../services/api';
import { Button, ClaySelect, EmptyState, Input, Sheet } from '../primitives';

type Member = any;

const ROLE_OPTIONS = ['Owner', 'Coordinator', 'Stylist', 'Chair', 'No access'];

const roleLabel = (role: string) => {
  const value = String(role ?? '');
  if (value.toLowerCase().includes('owner')) return 'Workspace owner';
  if (value.toLowerCase().includes('coordinator')) return 'Coordinator';
  if (value.toLowerCase().includes('chair')) return 'Stylist / Staff';
  if (value.toLowerCase().includes('stylist') || value.toLowerCase().includes('staff')) return 'Stylist / Staff';
  return 'No access';
};

const roleSelect = (role: string) => {
  const value = String(role ?? '');
  if (value.toLowerCase().includes('owner')) return 'Owner';
  if (value.toLowerCase().includes('coordinator')) return 'Coordinator';
  if (value.toLowerCase().includes('chair') || value.toLowerCase().includes('stylist') || value.toLowerCase().includes('staff')) return 'Stylist';
  return 'No access';
};

const initials = (name: string) =>
  String(name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?';

const makeClaimLink = (member: Member) => {
  const token = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
  return `${typeof window !== 'undefined' ? window.location.origin : ''}/contact/salon/claim?token=${token}&name=${encodeURIComponent(member.data?.name ?? 'Team member')}`;
};

export default function SalonTeamPage({
  members,
  loading,
  error,
  onRefresh,
  onMessage,
}: {
  members: Member[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onMessage: (message: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [actionMember, setActionMember] = useState<Member | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return members.filter((member) => {
      const data = member.data ?? {};
      const matchesQuery = !needle
        || String(data.name ?? '').toLowerCase().includes(needle)
        || String(data.phone ?? '').includes(needle)
        || String(data.email ?? '').toLowerCase().includes(needle);
      const matchesRole = roleFilter === 'All' || roleLabel(data.role) === roleFilter;
      return matchesQuery && matchesRole;
    });
  }, [members, query, roleFilter]);

  function openCreate() {
    setEditing(null);
    setForm({
      role: 'Stylist',
      active: true,
      is_demo: false,
      phone: '',
      email: '',
      skills: '',
      work_days: '',
      hours: '',
    });
    setModalOpen(true);
  }

  function openEdit(member: Member) {
    setEditing(member);
    setForm({ ...(member.data ?? {}) });
    setModalOpen(true);
  }

  function updateField(key: string, value: any) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: String(form.name ?? '').trim(),
        role: roleSelect(form.role),
        phone: String(form.phone ?? '').trim(),
        email: String(form.email ?? '').trim(),
        skills: String(form.skills ?? '').trim(),
        work_days: String(form.work_days ?? '').trim(),
        hours: String(form.hours ?? '').trim(),
        claim_link: form.claim_link || makeClaimLink({ data: form }),
        is_demo: Boolean(form.is_demo),
        active: form.active !== false,
      };
      if (!payload.name) throw new Error('Name is required.');
      if (editing) {
        await apiClient.put(`/salon/crud/stylists/${encodeURIComponent(editing.id)}`, payload);
        onMessage('Team member updated.');
      } else {
        await apiClient.post('/salon/crud/stylists', payload);
        onMessage('Team member added. Copy their claim link to share access.');
      }
      setModalOpen(false);
      setEditing(null);
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not save this team member.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(member: Member) {
    if (!window.confirm(`Remove ${member.data?.name ?? 'this team member'}? They will lose salon access.`)) return;
    try {
      await apiClient.delete(`/salon/crud/stylists/${encodeURIComponent(member.id)}`);
      onMessage('Team member removed.');
      await onRefresh();
    } catch (err: any) {
      onMessage(err?.response?.data?.error ?? 'Could not remove this team member.');
    }
  }

  async function copyClaim(member: Member) {
    const link = member.data?.claim_link || makeClaimLink(member);
    try {
      await navigator.clipboard.writeText(link);
      onMessage('Claim link copied. Send it only to the intended team member.');
    } catch {
      onMessage('Copy failed. Select the claim link manually.');
    }
  }

  return (
    <div className="salon-team">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Team</p>
          <h1 className="salon-display">People &amp; access</h1>
          <p className="salon-subhead">
            Owners, coordinators, stylists and staff. Claim links and phone/PIN are the only sign-in paths here.
          </p>
        </div>
        <Button onClick={openCreate}>+ Add member</Button>
      </div>

      <div className="salon-pilot-banner">
        <div>
          <strong>First 3 confirmed bookings free</strong>
          <span>Activate the pilot pack to protect deposits while you trial the salon workspace.</span>
        </div>
        <Button variant="secondary" size="sm">Activate pilot pack</Button>
      </div>

      <div className="salon-toolbar">
        <Input
          label="Search team"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name, phone or email"
        />
        <div className="salon-toolbar-select">
          <label className="salon-sr-only" htmlFor="team-role-filter">Filter by role</label>
          <select
            id="team-role-filter"
            className="salon-select"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
          >
            <option>All</option>
            <option>Workspace owner</option>
            <option>Coordinator</option>
            <option>Stylist / Staff</option>
            <option>No access</option>
          </select>
        </div>
      </div>

      {error ? <div className="salon-error">{error}</div> : null}

      {loading ? (
        <div className="salon-skeleton-list">
          {[0, 1, 2].map((index) => <div key={index} className="salon-skeleton" />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="groups"
          title="No team members yet"
          description="Add the first person who can work the salon. Use a claim link or phone/PIN; no Google, Meta or Apple sign-in."
          actionText="Add member"
          onAction={openCreate}
        />
      ) : (
        <div className="salon-table-wrap">
          <table className="salon-table salon-table--team">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Contact</th>
                <th scope="col">Permission</th>
                <th scope="col">Skills / hours</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((member) => {
                const data = member.data ?? {};
                return (
                  <tr key={member.id}>
                    <td>
                      <div className="salon-person">
                        <span className="salon-avatar" aria-hidden="true">{initials(data.name)}</span>
                        <span>
                          <span className="salon-list-title">{data.name || 'Unnamed team member'}</span>
                          {data.is_demo ? <span className="salon-pill salon-pill--neutral salon-pill--demo">Example / Demo</span> : null}
                          {data.active === false ? <span className="salon-pill salon-pill--neutral">Inactive</span> : null}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span>{data.phone || '—'}</span>
                      {data.email ? <span className="salon-muted">{data.email}</span> : null}
                    </td>
                    <td>
                      <span className="salon-pill salon-pill--neutral">{roleLabel(data.role)}</span>
                    </td>
                    <td>
                      <span>{data.skills || '—'}</span>
                      <span className="salon-muted">{data.work_days || 'Days not set'} · {data.hours || 'Hours not set'}</span>
                    </td>
                    <td>
                      <div className="salon-row-actions">
                        <Button size="sm" variant="secondary" onClick={() => openEdit(member)}>Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => copyClaim(member)}>Copy claim</Button>
                        <Button size="sm" variant="ghost" onClick={() => setActionMember(member)} aria-label={`Actions for ${data.name}`}>
                          <span className="material-symbols-outlined" aria-hidden="true">more_horiz</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Sheet
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit team member' : 'Add team member'}
        description="Use a claim link or phone/PIN. No Google, Meta or Apple OAuth."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="salon-team-form" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add member'}</Button>
          </>
        }
      >
        <form id="salon-team-form" onSubmit={save} className="salon-form-grid">
          <Input label="Name *" value={form.name ?? ''} onChange={(event) => updateField('name', event.target.value)} required />
          <ClaySelect
            label="Permission role"
            value={roleSelect(form.role)}
            options={ROLE_OPTIONS.map((role) => ({ value: role, label: role }))}
            onChange={(value) => updateField('role', value)}
          />
          <Input label="Phone / WhatsApp" value={form.phone ?? ''} onChange={(event) => updateField('phone', event.target.value)} placeholder="03001234567" />
          <Input label="Email" type="email" value={form.email ?? ''} onChange={(event) => updateField('email', event.target.value)} />
          <Input label="Skills" value={form.skills ?? ''} onChange={(event) => updateField('skills', event.target.value)} placeholder="Color, cuts, bridal" />
          <Input label="Work days" value={form.work_days ?? ''} onChange={(event) => updateField('work_days', event.target.value)} placeholder="Tue–Sat" />
          <Input label="Hours" value={form.hours ?? ''} onChange={(event) => updateField('hours', event.target.value)} placeholder="10:00–19:00" />
          <Input label="Claim link" value={form.claim_link ?? ''} onChange={(event) => updateField('claim_link', event.target.value)} placeholder="Generated on save" />
          <label className="salon-check">
            <input type="checkbox" checked={Boolean(form.is_demo)} onChange={(event) => updateField('is_demo', event.target.checked)} />
            Example / demo stylist
          </label>
          <label className="salon-check">
            <input type="checkbox" checked={form.active !== false} onChange={(event) => updateField('active', event.target.checked)} />
            Active / can access
          </label>
        </form>
      </Sheet>

      <Sheet
        isOpen={Boolean(actionMember)}
        onClose={() => setActionMember(null)}
        title="Member actions"
        description={actionMember ? `${actionMember.data?.name ?? 'Team member'} · ${roleLabel(actionMember.data?.role)}` : undefined}
        footer={<Button variant="secondary" onClick={() => setActionMember(null)}>Close</Button>}
      >
        {actionMember ? (
          <div className="salon-action-list">
            <Button onClick={() => { copyClaim(actionMember); setActionMember(null); }}>Copy claim link</Button>
            <Button variant="secondary" onClick={() => { openEdit(actionMember); setActionMember(null); }}>Edit member</Button>
            <Button variant="danger" onClick={() => { remove(actionMember); setActionMember(null); }}>Remove member</Button>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}