import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CLAY_SPRING, CLAY_FADE } from '../animations/clayMotion';

interface ClayButtonProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'primary' | 'secondary' | 'danger';
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
}

/**
 * Tactile button: pressing compresses the clay (scale 0.95) on a weighted
 * spring, so release "pops" back instead of snapping. Touch props are
 * transform-only for 60fps. Reduced motion: opacity feedback only.
 */
export function ClayButton({
  children,
  className = '',
  variant = 'primary',
  onClick,
  type = 'button',
  disabled = false,
}: ClayButtonProps) {
  const reduced = useReducedMotion();
  const base =
    'inline-flex items-center justify-center px-4 py-2 rounded-xl font-medium disabled:opacity-50 disabled:cursor-not-allowed';
  // Every variant uses a semantic pair from the active theme. The old
  // `bg-slate-800 text-[var(--warm-ink)]` pair was ~1:1 in light mode.
  const variants = {
    primary: 'bg-[var(--pab-accent)] hover:brightness-105 text-[var(--pab-on-accent)] shadow-sm',
    secondary: 'bg-[var(--pab-surface)] hover:bg-[var(--warm-sand)] text-[var(--pab-text)] border border-[var(--pab-border)]',
    danger: 'bg-[var(--pab-danger)]/15 hover:bg-[var(--pab-danger)]/25 text-[var(--pab-tone-danger)] border border-[var(--pab-danger)]/30',
  } as const;

  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${variants[variant]} ${className}`}
      whileTap={reduced ? undefined : { scale: 0.95 }}
      whileHover={reduced ? undefined : { scale: 1.03 }}
      transition={reduced ? CLAY_FADE : CLAY_SPRING}
    >
      {children}
    </motion.button>
  );
}
