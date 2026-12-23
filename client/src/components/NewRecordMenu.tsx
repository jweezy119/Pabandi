import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

export interface NewItem {
  label: string;
  path: string;
  icon: string;
}

/** Create entry points. Client/Deal deep-link to the page's existing create
 * modal (?new=1); Job/Task/Invoice open the list, whose own New action creates. */
export const NEW_RECORDS: NewItem[] = [
  { label: 'Client', path: '/contact/clients?new=1', icon: 'person_add' },
  { label: 'Deal', path: '/contact/deals?new=1', icon: 'workspace_premium' },
  { label: 'Work Order / Job', path: '/contact/jobs?new=1', icon: 'work' },
  { label: 'Task', path: '/contact/tasks', icon: 'check' },
  { label: 'Invoice', path: '/contact/invoices', icon: 'receipt_long' },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: 'sidebar' | 'mobile';
  isLight: boolean;
}

export default function NewRecordMenu({ open, onOpenChange, variant, isLight }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onOpenChange]);

  const triggerClass = variant === 'mobile'
    ? 'w-10 h-10 flex items-center justify-center rounded-xl text-[var(--clay)] hover:bg-black/5'
    : 'w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl text-sm font-semibold transition-colors';

  const triggerStyle = variant === 'sidebar'
    ? { color: 'var(--warm-ink)', background: 'rgba(201, 123, 90, 0.12)' }
    : undefined;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-label="New record"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${triggerClass} touch-target`}
        style={triggerStyle}
      >
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
        {variant === 'sidebar' && <span className="hidden sm:inline">New</span>}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="New record"
          className={`absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-2xl border py-1.5 shadow-lg ${
            isLight
              ? 'border-[rgba(191,179,163,0.4)] bg-[#FBF7F1]'
              : 'border-white/10 bg-[#0E1220]'
          }`}
          style={{ minWidth: variant === 'mobile' ? 220 : 240 }}
        >
          {NEW_RECORDS.map((entry) => (
            <Link
              key={entry.path}
              to={entry.path}
              role="menuitem"
              onClick={() => onOpenChange(false)}
              className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-[rgba(201,123,90,0.12)]"
              style={{ color: 'var(--warm-ink)' }}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{entry.icon}</span>
              {entry.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}