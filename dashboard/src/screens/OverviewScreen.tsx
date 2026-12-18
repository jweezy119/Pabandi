import { Shield, TrendingUp, AlertTriangle, ArrowUpRight, ArrowDownRight, Activity } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

const mockData = [
  { name: 'Mon', blocked: 4, safe: 120 },
  { name: 'Tue', blocked: 7, safe: 132 },
  { name: 'Wed', blocked: 2, safe: 101 },
  { name: 'Thu', blocked: 12, safe: 145 },
  { name: 'Fri', blocked: 9, safe: 180 },
  { name: 'Sat', blocked: 15, safe: 210 },
  { name: 'Sun', blocked: 11, safe: 190 },
];

const recent = [
  { hash: '0x9f2a…c41e', label: 'Card testing', outcome: 'Blocked', tone: 'danger' },
  { hash: '0x11de·7ab0', label: 'New device', outcome: 'Passed', tone: 'sage' },
  { hash: '0x7c03·99ef', label: 'Dispute risk', outcome: 'Review', tone: 'warning' },
];

export default function OverviewScreen() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Merchant Overview</h2>
          <p className="mt-1 text-sm text-muted">Your Zero-Knowledge protection stats for the last 7 days.</p>
        </div>
        <span className="inline-flex items-center gap-2 self-start rounded-full border border-accent-border bg-accent-soft px-3 py-1 text-sm font-medium text-accent sm:self-auto">
          <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
          Network Online
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="panel hover-panel relative overflow-hidden p-5">
          <div className="pointer-events-none absolute -right-4 -top-4 opacity-[0.07]">
            <Shield size={96} />
          </div>
          <p className="text-sm font-medium text-muted">Protected Revenue</p>
          <p className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">$4,250</p>
          <p className="mt-2 flex items-center gap-1 text-sm text-sage">
            <ArrowUpRight size={16} />
            +14% from last week
          </p>
        </div>

        <div className="panel hover-panel relative overflow-hidden p-5">
          <div className="pointer-events-none absolute -right-4 -top-4 opacity-[0.07]">
            <AlertTriangle size={96} />
          </div>
          <p className="text-sm font-medium text-muted">Fraud Interceptions</p>
          <p className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">60</p>
          <p className="mt-2 flex items-center gap-1 text-sm text-sage">
            <ArrowDownRight size={16} />
            0 disputes from blocked orders
          </p>
        </div>

        <div className="panel hover-panel relative overflow-hidden p-5">
          <div className="pointer-events-none absolute -right-4 -top-4 opacity-[0.07]">
            <TrendingUp size={96} />
          </div>
          <p className="text-sm font-medium text-muted">Local Approvals</p>
          <p className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">94.2%</p>
          <p className="mt-2 text-sm text-muted">Skipped the network check</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="panel p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-bold">Traffic Analysis</h3>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
              <Activity size={14} className="text-accent" /> Last 7 days
            </span>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={mockData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorSafe" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4fd1c5" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#4fd1c5" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorBlocked" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f87171" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#f87171" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.07)" vertical={false} />
                <XAxis dataKey="name" stroke="#8494a3" tick={{ fill: '#a3b1bf', fontSize: 12 }} />
                <YAxis stroke="#8494a3" tick={{ fill: '#a3b1bf', fontSize: 12 }} width={40} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111a24',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    color: '#e8eef4',
                    fontSize: 13,
                  }}
                  labelStyle={{ color: '#e8eef4' }}
                  itemStyle={{ color: '#dbe4ec' }}
                />
                <Area type="monotone" dataKey="safe" stroke="#4fd1c5" strokeWidth={2} fill="url(#colorSafe)" name="Safe Orders" />
                <Area type="monotone" dataKey="blocked" stroke="#f87171" strokeWidth={2} fill="url(#colorBlocked)" name="Blocked Risks" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel p-5">
          <h3 className="mb-3 text-lg font-bold">Recent Intercepts</h3>
          <ul className="space-y-2">
            {recent.map((item) => (
              <li key={item.hash} className="flex items-center justify-between gap-3 rounded-lg bg-[var(--surface-2)] px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs text-muted">{item.hash}</p>
                  <p className="truncate text-sm text-heading">{item.label}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    item.tone === 'danger'
                      ? 'bg-danger-soft text-danger'
                      : item.tone === 'sage'
                        ? 'bg-sage-soft text-sage'
                        : 'bg-warning-soft text-warning'
                  }`}
                >
                  {item.outcome}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs leading-5 text-faint">
            Mock data for the demo console. Replace with your merchant feed before this goes live.
          </p>
        </div>
      </div>
    </div>
  );
}