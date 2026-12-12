import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from 'react-query';
import { apiClient } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { Surface, Button, tokens } from '../../design-system';

/**
 * Activation funnel, admin-only.
 *
 * The server aggregates it (GET /api/v1/analytics/funnel): UI intent comes from
 * product events, money steps from the domain tables. This page only renders
 * it, so a wrong number is fixed on the server, not hidden in the UI.
 */

interface FunnelStep {
  id: string;
  label: string;
  source: 'event' | 'database';
  unit: 'users' | 'businesses' | 'events';
  note?: string;
  count: number;
  conversionFromPrevious: number | null;
  dropOff: number | null;
}

interface FunnelResponse {
  windowDays: number;
  since: string;
  steps: FunnelStep[];
}

const WINDOWS = [7, 30, 90] as const;

function useFunnel(days: number, enabled: boolean) {
  return useQuery(
    ['activation-funnel', days],
    () =>
      apiClient
        .get<{ success: boolean; data: FunnelResponse }>('/analytics/funnel', { params: { days } })
        .then((res) => res.data.data),
    // The guard renders before the hook can return, so without this a
    // non-admin would still trigger a request the server then refuses.
    { retry: false, staleTime: 60_000, enabled },
  );
}

function StepRow({ step, index, max }: { step: FunnelStep; index: number; max: number }) {
  const width = max > 0 ? Math.max(2, Math.round((step.count / max) * 100)) : 2;
  return (
    <li className="py-3 border-b last:border-0" style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold" style={{ color: tokens.color.text }}>
          {index + 1}. {step.label}
        </span>
        <span className="text-sm tabular-nums" style={{ color: tokens.color.text }}>
          {step.count.toLocaleString()}{' '}
          <span className="text-xs" style={{ color: tokens.color.textMuted }}>
            {step.unit}
          </span>
        </span>
      </div>
      <div className="mt-2 h-2 rounded-full overflow-hidden" style={{ background: 'rgba(0,0,0,0.06)' }}>
        <div
          className="h-full rounded-full"
          style={{ width: `${width}%`, background: tokens.color.primary }}
          role="presentation"
        />
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 text-xs" style={{ color: tokens.color.textMuted }}>
        <span>{step.source === 'event' ? 'product event' : 'database'}</span>
        {step.conversionFromPrevious !== null && <span>{step.conversionFromPrevious}% of previous</span>}
        {step.dropOff !== null && step.dropOff > 0 && <span>−{step.dropOff.toLocaleString()} dropped</span>}
        {step.note && <span className="italic">{step.note}</span>}
      </div>
    </li>
  );
}

export default function ActivationFunnelPage() {
  const { user } = useAuthStore();
  const [days, setDays] = useState<(typeof WINDOWS)[number]>(30);
  const isAdmin = Boolean(user && user.role === 'ADMIN');
  const { data, isLoading, error } = useFunnel(days, isAdmin);

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: tokens.color.background }}>
        <Surface className="p-8 text-center max-w-md">
          <h1 className="text-2xl font-bold mb-2" style={{ color: tokens.color.text }}>
            Access Denied
          </h1>
          <p className="mb-4" style={{ color: tokens.color.textMuted }}>
            You must be an administrator to view the activation funnel.
          </p>
          <Link to="/">
            <Button variant="outline">Go Home</Button>
          </Link>
        </Surface>
      </div>
    );
  }

  const steps = data?.steps ?? [];
  const max = steps.reduce((m, step) => Math.max(m, step.count), 0);

  return (
    <div className="min-h-screen p-4 sm:p-6" style={{ background: tokens.color.background }}>
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: tokens.color.text }}>
              Activation funnel
            </h1>
            <p className="text-sm" style={{ color: tokens.color.textMuted }}>
              Where businesses drop out between signup and a released escrow.
            </p>
          </div>
          <div className="flex gap-2" role="group" aria-label="Window">
            {WINDOWS.map((window) => (
              <button
                key={window}
                onClick={() => setDays(window)}
                aria-pressed={days === window}
                className="px-3 py-1.5 rounded-lg text-sm font-medium"
                style={{
                  background: days === window ? tokens.color.primary : 'rgba(0,0,0,0.05)',
                  color: days === window ? '#fff' : tokens.color.textMuted,
                }}
              >
                {window}d
              </button>
            ))}
          </div>
        </div>

        <Surface className="p-5">
          {isLoading && (
            <p className="text-sm" style={{ color: tokens.color.textMuted }}>
              Loading…
            </p>
          )}
          {error && (
            <p className="text-sm" style={{ color: tokens.color.danger }}>
              Could not load the funnel. You may not have admin access on this API.
            </p>
          )}
          {!isLoading && !error && steps.length === 0 && (
            <p className="text-sm" style={{ color: tokens.color.textMuted }}>
              No funnel data for this window yet.
            </p>
          )}
          {steps.length > 0 && (
            <ol>
              {steps.map((step, index) => (
                <StepRow key={step.id} step={step} index={index} max={max} />
              ))}
            </ol>
          )}
        </Surface>

        {data && (
          <p className="text-xs" style={{ color: tokens.color.textMuted }}>
            Window: last {data.windowDays} days (since {new Date(data.since).toLocaleDateString()}).
            Steps count different units on purpose; read the conversion as directional.
          </p>
        )}
      </div>
    </div>
  );
}
