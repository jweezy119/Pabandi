import { useQuery } from 'react-query';
import { Link } from 'react-router-dom';
import { Children } from 'react';
import type { ReactNode } from 'react';
import {
  buildAuthenticatedHeaders,
  getClientApiHost,
  getStoredActiveBusinessId,
} from '../../config/workspaceTypes';

const CRM = `${getClientApiHost()}/api/v1/crm`;

async function fetchCrmCollection(endpoint: string) {
  const res = await fetch(`${CRM}/${endpoint}`, {
    headers: buildAuthenticatedHeaders(),
  });
  if (!res.ok) throw new Error(`${endpoint} ${res.status}`);
  return res.json();
}

function listOf(payload: any): any[] {
  if (Array.isArray(payload)) return payload;
  for (const key of ['data', 'items', 'results', 'rows']) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

function dueDateOf(item: any): Date | null {
  const raw = item?.dueDate ?? item?.due_at ?? item?.due;
  const date = raw ? new Date(raw) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function dateOf(item: any): Date | null {
  const raw = item?.createdAt ?? item?.created_at ?? item?.updatedAt ?? item?.updated_at;
  const date = raw ? new Date(raw) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function titleOf(item: any, fallback = 'Untitled'): string {
  return (
    item?.title ??
    item?.name ??
    item?.subject ??
    item?.description?.slice(0, 120) ??
    item?.client?.name ??
    fallback
  );
}

const OPEN_TASK_STATUSES = new Set(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'OPEN', 'NOT_STARTED']);
const DONE_JOB_STATUSES = new Set(['attended', 'completed', 'complete', 'done', 'closed']);
const OPEN_DEAL_STATUSES = new Set(['open', 'qualified', 'proposal', 'negotiation', 'won_not_billed']);

export default function CommandCenter() {
  const activeBizKey = getStoredActiveBusinessId() || 'default';
  const queryOpts = { retry: false as const, refetchOnWindowFocus: false };
  const tasks = useQuery(['cc-tasks', activeBizKey], () => fetchCrmCollection('tasks'), queryOpts);
  const deals = useQuery(['cc-deals', activeBizKey], () => fetchCrmCollection('deals'), queryOpts);
  const activities = useQuery(['cc-activity', activeBizKey], () => fetchCrmCollection('activities'), queryOpts);
  const jobs = useQuery(['cc-jobs', activeBizKey], () => fetchCrmCollection('jobs'), queryOpts);

  const today = new Date();
  const soon = new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000);

  const dueTasks = (listOf(tasks.data) as any[])
    .filter((task) => OPEN_TASK_STATUSES.has(String(task?.status ?? '').toUpperCase()))
    .map((task) => ({ task, due: dueDateOf(task) }))
    .filter((row) => row.due !== null && row.due <= soon)
    .sort((a, b) => a.due!.getTime() - b.due!.getTime());

  const nextStepDeals = (listOf(deals.data) as any[])
    .filter((deal) => OPEN_DEAL_STATUSES.has(String(deal?.status ?? deal?.stage ?? '').toLowerCase()))
    .map((deal) => ({
      deal,
      due: deal.nextStepDate ? new Date(deal.nextStepDate) : null,
    }))
    .filter((row) => row.due === null || row.due <= soon)
    .sort((a, b) => (a.due?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.due?.getTime() ?? Number.MAX_SAFE_INTEGER));

  const recentActivity = (listOf(activities.data) as any[])
    .map((item) => ({ item, at: dateOf(item) }))
    .filter((row) => row.at !== null)
    .sort((a, b) => b.at!.getTime() - a.at!.getTime())
    .slice(0, 5);

  const unbilledJobs = (listOf(jobs.data) as any[])
    .filter((job) => DONE_JOB_STATUSES.has(String(job?.status ?? '').toLowerCase()))
    .filter((job) => !job.invoiceId && !job.invoice)
    .slice(0, 5);

  const loading = tasks.isLoading || deals.isLoading || activities.isLoading || jobs.isLoading;

  return (
    <section aria-label="Command center" className="mb-6 space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--terracotta)]">
            Command center
          </p>
          <h2 className="text-xl font-bold text-[var(--warm-ink)]">Needs attention now</h2>
        </div>
        <span className="text-xs text-[var(--soft-stone)]">
          {loading ? 'Loading…' : `${dueTasks.length + nextStepDeals.length + unbilledJobs.length} open items`}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title={`Due / overdue tasks (${dueTasks.length})`}
          link="/contact/tasks"
          linkLabel="Open tasks"
          loading={tasks.isLoading}
          empty="Nothing due in the next two days."
        >
          {dueTasks.map(({ task, due }) => (
            <Row
              key={task.id ?? task._id ?? titleOf(task)}
              to={task.dealId ? `/contact/deals/${task.dealId}` : task.clientId ? `/contact/clients/${task.clientId}` : '/contact/tasks'}
              title={titleOf(task)}
              meta={due!.toDateString() === today.toDateString() ? 'Due today' : `Due ${due!.toLocaleDateString()}`}
              tone={due! < today ? 'overdue' : 'soon'}
            />
          ))}
        </Panel>

        <Panel
          title={`Deals needing a next step (${nextStepDeals.length})`}
          link="/contact/deals"
          linkLabel="Open deals"
          loading={deals.isLoading}
          empty="No open deals need a next step."
        >
          {nextStepDeals.map(({ deal, due }) => (
            <Row
              key={deal.id ?? deal._id ?? titleOf(deal)}
              to={`/contact/deals/${deal.id ?? deal._id}`}
              title={titleOf(deal)}
              meta={due ? `Next step ${due!.toLocaleDateString()}` : 'No next step set'}
              tone={due && due < today ? 'overdue' : 'soon'}
            />
          ))}
        </Panel>

        <Panel
          title="Recent activity"
          link="/contact/activities"
          linkLabel="All activity"
          loading={activities.isLoading}
          empty="No recent activity."
        >
          {recentActivity.map(({ item, at }) => (
            <Row
              key={item.id ?? item._id ?? at!.toISOString()}
              to={item.clientId ? `/contact/clients/${item.clientId}` : '/contact/activities'}
              title={titleOf(item, 'Activity')}
              meta={at!.toLocaleString()}
              tone="neutral"
            />
          ))}
        </Panel>

        <Panel
          title={`Completed work not invoiced (${unbilledJobs.length})`}
          link="/contact/jobs"
          linkLabel="All work"
          loading={jobs.isLoading}
          empty="No completed work waiting for an invoice."
        >
          {unbilledJobs.map((job) => (
            <Row
              key={job.id ?? job._id ?? titleOf(job)}
              to={`/contact/jobs/${job.id ?? job._id}`}
              title={titleOf(job)}
              meta={job.clientName ?? job.client?.name ?? 'Completed'}
              tone="neutral"
            />
          ))}
        </Panel>
      </div>
    </section>
  );
}

function Panel({
  title,
  link,
  linkLabel,
  loading,
  empty,
  children,
}: {
  title: string;
  link: string;
  linkLabel: string;
  loading: boolean;
  empty: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-[rgba(191,179,163,0.45)] bg-white/70 p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--warm-ink)]">{title}</h3>
        <a href={link} className="text-xs font-semibold text-[var(--clay)] hover:underline">
          {linkLabel} →
        </a>
      </div>
      {loading ? (
        <div className="space-y-2">
          <div className="h-8 w-full rounded-xl bg-[var(--warm-sand)]/60 animate-pulse" />
          <div className="h-8 w-5/6 rounded-xl bg-[var(--warm-sand)]/60 animate-pulse" />
        </div>
      ) : children && Children.count(children) > 0 ? (
        <div className="space-y-1">{children}</div>
      ) : (
        <p className="text-xs text-[var(--soft-stone)]">{empty}</p>
      )}
    </div>
  );
}

function Row({
  to,
  title,
  meta,
  tone,
}: {
  to: string;
  title: string;
  meta: string;
  tone: 'overdue' | 'soon' | 'neutral';
}) {
  const color = tone === 'overdue' ? 'var(--clay)' : tone === 'soon' ? 'var(--muted-ochre)' : 'var(--soft-stone)';
  return (
    <Link to={to} className="block rounded-xl px-2.5 py-2 transition-colors hover:bg-[rgba(201,123,90,0.08)]">
      <p className="truncate text-sm font-medium text-[var(--warm-ink)]">{title}</p>
      <p className="truncate text-xs" style={{ color }}>
        {meta}
      </p>
    </Link>
  );
}