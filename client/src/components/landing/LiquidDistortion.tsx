import { useEffect, useId, useState } from 'react';

/**
 * Liquid distortion graphic.
 *
 * A static fractal-noise displacement filter over layered radial gradients,
 * with the whole group slowly drifting. The turbulence is NOT animated: SMIL
 * animation of `baseFrequency` re-runs the filter on every tick and is the
 * expensive part. Moving the already-filtered group gives the liquid motion at
 * a fraction of the cost.
 *
 * Decorative only: aria-hidden, pointer-events none. Motion stops under
 * prefers-reduced-motion.
 */

export type LiquidVariant = 'mixed' | 'clay' | 'indigo' | 'teal';

interface LiquidDistortionProps {
  className?: string;
  variant?: LiquidVariant;
  seed?: number;
  /** Displacement strength in viewBox units. */
  scale?: number;
  opacity?: number;
}

const PALETTES: Record<LiquidVariant, [string, string, string]> = {
  mixed: ['#e08a63', '#7c8cff', '#4fd1c5'],
  clay: ['#e08a63', '#f3a37f', '#b5573a'],
  indigo: ['#7c8cff', '#4fd1c5', '#a78bfa'],
  teal: ['#4fd1c5', '#7c8cff', '#22d3ee'],
};

export default function LiquidDistortion({
  className = '',
  variant = 'mixed',
  seed = 3,
  scale = 90,
  opacity = 0.5,
}: LiquidDistortionProps) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [clay, indigo, teal] = PALETTES[variant];

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(query.matches);
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);

  const filterId = `liquid-filter-${id}`;
  const gradient = (name: string, color: string) => (
    <radialGradient id={`liquid-${name}-${id}`} cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor={color} stopOpacity="0.85" />
      <stop offset="55%" stopColor={color} stopOpacity="0.35" />
      <stop offset="100%" stopColor={color} stopOpacity="0" />
    </radialGradient>
  );

  return (
    <div
      className={`pg-liquid ${className}`}
      style={{ opacity }}
      aria-hidden="true"
      data-testid="liquid-distortion"
    >
      <svg viewBox="0 0 600 600" focusable="false" role="presentation">
        <defs>
          <filter
            id={filterId}
            x="-30%"
            y="-30%"
            width="160%"
            height="160%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.006 0.009"
              numOctaves={2}
              seed={seed}
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale={scale}
              xChannelSelector="R"
              yChannelSelector="G"
            />
            <feGaussianBlur stdDeviation="12" />
          </filter>
          {gradient('clay', clay)}
          {gradient('indigo', indigo)}
          {gradient('teal', teal)}
        </defs>
        <g
          filter={`url(#${filterId})`}
          className={`pg-liquid-group${reducedMotion ? ' is-static' : ''}`}
        >
          <circle cx="210" cy="220" r="170" fill={`url(#liquid-clay-${id})`} />
          <circle cx="390" cy="250" r="150" fill={`url(#liquid-indigo-${id})`} />
          <circle cx="300" cy="390" r="180" fill={`url(#liquid-teal-${id})`} />
          <circle cx="170" cy="410" r="120" fill={`url(#liquid-clay-${id})`} />
          <circle cx="430" cy="420" r="130" fill={`url(#liquid-indigo-${id})`} />
        </g>
      </svg>
    </div>
  );
}
