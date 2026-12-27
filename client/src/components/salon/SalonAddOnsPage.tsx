import { useState } from 'react';
import { Button } from '../primitives';
import {
  SALON_MODULES,
  isModuleEnabled,
  type SalonModuleId,
} from './salonModules';

const INTEGRATIONS = [
  {
    title: 'WhatsApp Cloud API',
    description: 'Booking links, deposit reminders and day-before messages in one template library.',
    status: 'Connected',
    icon: 'chat',
  },
  {
    title: 'Raast / JazzCash / EasyPaisa',
    description: 'Direct-to-merchant collection details and a protected-deposit receipt flow.',
    status: 'Configured',
    icon: 'account_balance',
  },
  {
    title: 'Public booking page',
    description: 'A light /salon page with services, booking links and protected-deposit guidance.',
    status: 'Live',
    icon: 'public',
  },
  {
    title: 'Calendar (ICS)',
    description: 'Import or export chair time without a new OAuth connection.',
    status: 'Available',
    icon: 'calendar_month',
  },
  {
    title: 'AI MCP Agent Booking',
    description: 'Beta agent access to schedule reads and protected bookings when enabled.',
    status: 'Beta',
    icon: 'auto_awesome',
  },
];

export default function SalonAddOnsPage({
  modules,
  onToggle,
}: {
  modules: string[];
  onToggle: (id: SalonModuleId) => void;
}) {
  const [tab, setTab] = useState<'addons' | 'integrations'>('addons');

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
            <article key={integration.title} className="salon-addon-card">
              <div className="salon-addon-top">
                <span className="salon-addon-icon">
                  <span className="material-symbols-outlined" aria-hidden="true">{integration.icon}</span>
                </span>
                <span className="salon-pill salon-pill--neutral">{integration.status}</span>
              </div>
              <h2>{integration.title}</h2>
              <p>{integration.description}</p>
              <Button variant="secondary">View</Button>
            </article>
          ))}
        </div>
      )}

      <div className="salon-quiet-strip">
        <span>Protected Deposits · Verified receipts · Built for humans and AI agents</span>
        <div className="salon-quiet-actions">
          <a href="/contact/salon/team">Team</a>
          <a href="/contact/salon/crud">Setup</a>
        </div>
      </div>
    </div>
  );
}