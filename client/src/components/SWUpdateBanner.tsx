import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

/** Minimal update UX for the service worker: prompt, never silently swap bundles. */
export function SWUpdateBanner() {
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [apply, setApply] = useState<(() => void) | null>(null);

  useEffect(() => {
    const update = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedsRefresh(true);
      },
    });
    setApply(() => update);
  }, []);

  if (!needsRefresh) return null;
  return (
    <div className="fixed inset-x-0 bottom-[calc(var(--pab-mobile-nav-height)+0.5rem)] z-[80] mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-[var(--warm-ink)] px-4 py-3 text-sm text-[var(--cream)] shadow-2xl">
      <span>A new version is ready.</span>
      <button
        type="button"
        onClick={() => { apply?.(); window.location.reload(); }}
        className="min-h-[40px] rounded-lg bg-[var(--clay)] px-3 font-semibold"
      >
        Refresh
      </button>
    </div>
  );
}
