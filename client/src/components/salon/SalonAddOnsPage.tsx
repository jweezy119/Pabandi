import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../primitives';
import {
  SALON_MODULES,
  isModuleEnabled,
  type SalonModuleId,
  type SalonView,
} from './salonModules';

const INTEGRATIONS = [
  {
    id: 'whatsapp',
    title: 'WhatsApp Booking Links & Templates',
    description: 'Manual wa.me booking links, deposit reminders and day-before messages with one-tap copy.',
    status: 'Ready',
    icon: 'chat',
    actionLabel: 'Open templates',
  },
  {
    id: 'payouts',
    title: 'Raast / JazzCash / EasyPaisa',
    description: 'Direct-to-merchant collection details and protected-deposit receipt review. Pabandi never holds PKR.',
    status: 'Configured',
    icon: 'account_balance',
    actionLabel: 'Edit payout',
  },
  {
    id: 'public-page',
    title: 'Public booking page',
    description: 'A light /salon page with services, booking links and protected-deposit guidance.',
    status: 'Live',
    icon: 'public',
    actionLabel: 'Open /salon',
  },
  {
    id: 'ics',
    title: 'Calendar (ICS Export)',
    description: 'Download chair schedule as an .ics file without any third-party OAuth connection.',
    status: 'Available',
    icon: 'calendar_month',
    actionLabel: 'Download .ics',
  },
  {
    id: 'mcp',
    title: 'AI MCP Agent Booking',
    description: 'Beta agent access to schedule reads and protected bookings via scoped API keys.',
    status: 'Beta',
    icon: 'auto_awesome',
    actionLabel: 'Manage API keys',
  },
];

function downloadIcs(appointments: any[]) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Pabandi//Salon Calendar//EN',
  ];
  for (const a of appointments) {
    const day = String(a.dateKey || a.start_at || '').replace(/-/g, '');
    if (!day) continue;
    const s = String(a.start_time || '10:00').replace(':', '') + '00';
    const e = String(a.end_time || '11:00').replace(':', '') + '00';
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${a.id}@pabandi.com`);
    lines.push(`DTSTART:${day}T${s}Z`);
    lines.push(`DTEND:${day}T${e}Z`);
    lines.push(`SUMMARY:${a.data?.guest_name || 'Guest'} - ${a.data?.service || 'Service'}`);
    lines.push(`DESCRIPTION:Stylist: ${a.data?.stylist || 'TBD'} | Status: ${a.status || 'Scheduled'}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'pabandi-salon-calendar.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function SalonAddOnsPage({
  modules,
  appointments = [],
  onToggle,
  onNavigate,
  onMessage,
}: {
  modules: string[];
  appointments?: any[];
  onToggle: (id: SalonModuleId) => void;
  onNavigate?: (view: SalonView) => void;
  onMessage?: (msg: string) => void;
}) {
  const [tab, setTab] = useState<'addons' | 'integrations'>('addons');
  const navigate = useNavigate();

  function openIntegration(id: string) {
    if (id === 'whatsapp') {
      onNavigate?.('monetization');
      return;
    }
    if (id === 'payouts') {
      onNavigate?.('settings');
      return;
    }
    if (id === 'public-page') {
      window.open('/salon', '_blank', 'noopener,noreferrer');
      return;
    }
    if (id === 'ics') {
      downloadIcs(appointments);
      onMessage?.('Exported salon schedule (.ics).');
      return;
    }
    if (id === 'mcp') {
      navigate('/contact/settings/api-keys');
    }
  }

  return (
    <div className="salon-addons">
      <div className="salon-dashboard__head">
        <div>
          <p className="salon-eyebrow">Modules</p>
          <h1 className="salon-display">Add-ons &amp; integrations</h1>
          <p className="salon-subhead">
            Turn on the modules your salon uses. Disabled modules stay out of the dock so the workspace stays calm.
          </p>
        </div>
        <div className="salon-pill salon-pill--neutral">First 3 confirmed bookings free</div>
      </div>

      <div className="salon-tabs" role="tablist" aria-label="Add-ons">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'addons'}
          className={`salon-tab ${tab === 'addons' ? 'is-active' : ''}`}
          onClick={() => setTab('addons')}
        >
          Add-ons
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'integrations'}
          className={`salon-tab ${tab === 'integrations' ? 'is-active' : ''}`}
          onClick={() => setTab('integrations')}
        >
          Integrations
        </button>
      </div>

      {tab === 'addons' ? (
        <div className="salon-addon-grid">
          {SALON_MODULES.map((module) => {
            const enabled = isModuleEnabled(modules, module.id);
            return (
              <article key={module.id} className={`salon-addon-card ${enabled ? 'is-enabled' : ''}`}>
                <div className="salon-addon-top">
                  <span className="salon-addon-icon" style={{ background: module.tint }}>
                    <span className="material-symbols-outlined" aria-hidden="true">{module.icon}</span>
                  </span>
                  <span className={`salon-pill ${enabled ? 'salon-pill--active' : 'salon-pill--neutral'}`}>
                    {enabled ? 'Active' : 'Off'}
                  </span>
                </div>
                <h2>{module.label}</h2>
                <p>{module.description}</p>
                <div className="salon-addon-meta">
                  <span className="salon-pill salon-pill--neutral">{module.status}</span>
                  {module.advanced ? <span className="salon-pill salon-pill--neutral">Advanced</span> : null}
                </div>
                <Button
                  variant={enabled ? 'secondary' : 'primary'}
                  onClick={() => onToggle(module.id)}
                  aria-pressed={enabled}
                >
                  {enabled ? 'Disable' : 'Enable'}
                </Button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="salon-integration-grid">
          {INTEGRATIONS.map((integration) => (
            <article key={integration.id} className="salon-addon-card">
              <div className="salon-addon-top">
                <span className="salon-addon-icon">
                  <span className="material-symbols-outlined" aria-hidden="true">{integration.icon}</span>
                </span>
                <span className="salon-pill salon-pill--neutral">{integration.status}</span>
              </div>
              <h2>{integration.title}</h2>
              <p>{integration.description}</p>
              <Button variant="secondary" onClick={() => openIntegration(integration.id)}>
                {integration.actionLabel}
              </Button>
            </article>
          ))}
        </div>
      )}

      <div className="salon-quiet-strip">
        <span>Protected Deposits · Verified receipts · Built for humans and AI agents</span>
        <div className="salon-quiet-actions">
          <button type="button" className="underline" onClick={() => onNavigate?.('team')}>Team</button>
          <Link to="/contact/salon/crud">Setup</Link>
        </div>
      </div>
    </div>
  );
}
