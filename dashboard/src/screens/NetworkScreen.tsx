import { useEffect, useState } from 'react';
import { Activity, ShieldCheck, Database, Zap, Radio } from 'lucide-react';

export default function NetworkScreen() {
  const [hashes, setHashes] = useState<string[]>([]);

  // Simulated live feed of zero-knowledge hashes. The real surface is the
  // network stream; this keeps the console readable before that is wired.
  useEffect(() => {
    const generateHash = () => {
      const chars = '0123456789abcdef';
      let hash = '0x';
      for (let i = 0; i < 64; i++) {
        hash += chars[Math.floor(Math.random() * chars.length)];
      }
      return hash;
    };

    const interval = setInterval(() => {
      setHashes((prev) => {
        const next = [generateHash(), ...prev];
        if (next.length > 8) next.pop();
        return next;
      });
    }, 2000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Zero-Knowledge Network</h2>
          <p className="mt-1 text-sm text-muted">Live view of the federated intelligence graph.</p>
        </div>
        <span className="inline-flex items-center gap-2 self-start rounded-full border border-subtle bg-[var(--surface)] px-3 py-1 text-xs font-mono text-muted sm:self-auto">
          <Radio size={14} className="text-accent" /> Demo feed · every 2s
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="panel hover-panel border-l-4 border-l-[var(--accent)] p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold">
            <ShieldCheck size={20} className="text-accent" /> Privacy preserved
          </h3>
          <p className="mt-2 text-sm leading-6 text-muted">
            Pabandi never sees or stores phone numbers. The network only shares irreversible
            cryptographic hashes.
          </p>
        </div>

        <div className="panel hover-panel border-l-4 border-l-[var(--info)] p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold">
            <Database size={20} className="text-info" /> Consortium data
          </h3>
          <p className="mt-2 text-sm leading-6 text-muted">
            When a buyer commits fraud, their hash is shared with merchant peers so the next attempt is
            intercepted before payment.
          </p>
        </div>

        <div className="panel hover-panel border-l-4 border-l-[var(--warning)] p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold">
            <Zap size={20} className="text-warning" /> Edge Bloom filters
          </h3>
          <p className="mt-2 text-sm leading-6 text-muted">
            Most buyer checks run locally in the browser via Bloom filters, without ever hitting the
            database.
          </p>
        </div>
      </div>

      <div className="panel flex flex-col overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="flex items-center gap-2 text-lg font-bold">
            <Activity size={20} className="text-accent" /> Live Global Intercepts
          </h3>
          <span className="font-mono text-xs text-faint">HMAC-SHA256 STREAM</span>
        </div>

        <div className="relative flex-1">
          <div className="max-h-[28rem] space-y-2 overflow-y-auto px-4 py-4 thin-scroll">
            {hashes.map((hash, index) => (
              <div
                key={`${hash}-${index}`}
                className="flex flex-col gap-2 rounded-lg border border-subtle bg-[var(--surface-2)] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="truncate font-mono text-xs text-muted sm:text-sm">{hash}</span>
                <span className="inline-flex items-center gap-2 self-start sm:self-auto">
                  <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-bold text-danger">
                    BLOCK
                  </span>
                  <span className="text-[11px] text-faint">risk</span>
                </span>
              </div>
            ))}
            {hashes.length === 0 && (
              <p className="py-10 text-center text-sm text-muted">Listening for network events…</p>
            )}
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[var(--bg)] to-transparent" />
        </div>

        <div className="border-t border-subtle px-5 py-3 text-xs leading-5 text-faint">
          Simulated feed for the demo console. Each row is a random hash; it is not a real event.
        </div>
      </div>
    </div>
  );
}