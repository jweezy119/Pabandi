import React, { useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeLabel?: string;
}

/**
 * Bottom sheet on phones, centered panel on desktop.
 *
 * The appointment details and the new-booking form are the two places the
 * old page packed too many controls into one card. A sheet keeps the primary
 * action in one place and lets the person scan the details before choosing.
 */
export function Sheet({ isOpen, onClose, title, description, children, footer, closeLabel = 'Close' }: SheetProps) {
  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    document.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, handleKeyDown]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center md:items-center md:p-4">
          <motion.div
            className="absolute inset-0 bg-[#0a1118]/55 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--pbn-border)] bg-[var(--pbn-bg-raised)] text-[var(--pbn-text)] shadow-2xl md:rounded-3xl"
            style={{ backdropFilter: 'blur(28px) saturate(140%)', WebkitBackdropFilter: 'blur(28px) saturate(140%)' }}
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 28 }}
            transition={{ duration: 0.28, ease: [0.34, 1.4, 0.64, 1] }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--pbn-border)] p-4 md:p-6">
              <div>
                <h2 className="pbn-type-h2">{title}</h2>
                {description ? <p className="mt-1 text-sm text-[var(--pbn-text-muted)]">{description}</p> : null}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-2 text-[var(--pbn-text-muted)] transition-colors hover:bg-white/10 hover:text-[var(--pbn-text)]"
                aria-label={closeLabel}
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">{children}</div>
            {footer ? (
              <div className="flex flex-col-reverse gap-2 border-t border-[var(--pbn-border)] bg-[var(--pbn-bg)] p-4 md:flex-row md:justify-end md:p-6">
                {footer}
              </div>
            ) : null}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}