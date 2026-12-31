import type { ReactNode } from 'react';
import {
  formatWorkspaceMoney,
  type WorkspaceCurrency,
  type WorkspaceKpiDef,
} from '../../config/verticalWorkspaces';

export interface WorkspaceKpiGridProps {
  defs: WorkspaceKpiDef[];
  values: Record<string, number | string | undefined>;
  notes?: Record<string, string | undefined>;
  currency: WorkspaceCurrency;
  advanced?: boolean;
  /** Optional extra content rendered inside a specific KPI card by key (e.g., 7-day bars) */
  cardExtras?: Record<string, ReactNode>;
}

function formatKpiValue(
  raw: number | string | undefined,
  format: WorkspaceKpiDef['format'],
  currency: WorkspaceCurrency,
): string {
  if (raw === undefined || raw === null) {
    if (format === 'money') return formatWorkspaceMoney(0, currency);
    if (format === 'percent') return '0%';
    return '0';
  }
  if (typeof raw === 'string' && Number.isNaN(Number(raw))) return raw;
  const num = Number(raw);
  if (format === 'money') return formatWorkspaceMoney(num, currency);
  if (format === 'percent') return `${Math.round(num)}%`;
  return Math.round(num).toLocaleString();
}

export default function WorkspaceKpiGrid({
  defs,
  values,
  notes,
  currency,
  advanced = false,
  cardExtras,
}: WorkspaceKpiGridProps) {
  const visible = defs.filter((d) => !d.advancedOnly || advanced);

  return (
    <div className="salon-kpis" data-testid="workspace-kpi-grid">
      {visible.map((def) => {
        const note = (def.noteKey ? notes?.[def.noteKey] : undefined) ?? def.subtext;
        return (
          <section key={def.key} className="salon-card salon-stat" data-kpi-key={def.key}>
            <div className="salon-card-heading">
              <h2>{def.label}</h2>
              {note ? <span className="salon-muted">{note}</span> : null}
            </div>
            <p className="salon-stat-value">{formatKpiValue(values[def.key], def.format, currency)}</p>
            {cardExtras?.[def.key] ?? null}
          </section>
        );
      })}
    </div>
  );
}
