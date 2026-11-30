import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { onQueueEvent } from '../lib/offlineQueue';
import { useOfflineMode } from '../hooks/useOfflineMode';

/** Shows offline/queued state and a conflict toast when a replay is rejected. */
export function OfflineStatus() {
  const { isOnline, offlineQueue } = useOfflineMode();
  const [, setTick] = useState(0);

  useEffect(() => onQueueEvent((event) => {
    if (event.type === 'conflict') {
      toast.error('A queued change conflicted with a newer version. Review that record.');
    }
    setTick((value) => value + 1);
  }), []);

  if (isOnline && offlineQueue.length === 0) return null;
  return (
    <div className="fixed left-3 bottom-[calc(var(--pab-mobile-nav-height)+0.5rem)] z-[60] rounded-xl bg-[var(--warm-ink)] px-3 py-2 text-xs font-semibold text-[var(--cream)] shadow-lg">
      {isOnline ? `Syncing ${offlineQueue.length} change(s)…` : `Offline · ${offlineQueue.length} change(s) saved`}
    </div>
  );
}
