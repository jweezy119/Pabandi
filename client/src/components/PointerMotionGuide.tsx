import { useEffect, useRef } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { useLocation } from 'react-router-dom';

/**
 * One pointer stream for the whole app: a compact guide pill labels the
 * nearest action and buttons tilt/glare under the cursor. The pointer lives
 * in motion values; only the label text changes imperatively, so hovering
 * does not re-render the tree. Reduced-motion and coarse-pointer devices get
 * the static hover states instead.
 */
export function PointerMotionGuide() {
  const location = useLocation();
  const x = useMotionValue(-1000);
  const y = useMotionValue(-1000);
  const smoothX = useSpring(x, { stiffness: 120, damping: 22 });
  const smoothY = useSpring(y, { stiffness: 120, damping: 22 });
  const left = useTransform(smoothX, v => v + 20);
  const top = useTransform(smoothY, v => v + 20);
  const visible = useMotionValue(0);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) return;

    const onMove = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)
        ?.closest('button, a[href], [role="button"]') as HTMLElement | null;
      if (!target) {
        visible.set(0);
        return;
      }

      visible.set(1);
      const text = (target.getAttribute('aria-label') || target.innerText || '')
        .replace(/\b(arrow_forward|arrow_back|check|close|add|edit|delete)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const label = /book now/i.test(text) ? 'Book now'
        : /map view/i.test(text) ? 'Map view'
        : /my bookings/i.test(text) ? 'My bookings'
        : /simulate/i.test(text) ? 'Simulate deal'
        : text.slice(0, 26) || 'Action';
      if (labelRef.current) labelRef.current.textContent = label;

      const r = target.getBoundingClientRect();
      const px = (e.clientX - r.left) / Math.max(r.width, 1) - 0.5;
      const py = (e.clientY - r.top) / Math.max(r.height, 1) - 0.5;
      target.style.setProperty('--tilt-x', `${(-py * 5).toFixed(2)}deg`);
      target.style.setProperty('--tilt-y', `${(px * 7).toFixed(2)}deg`);
      target.style.setProperty('--glare-x', `${e.clientX - r.left}px`);
      target.style.setProperty('--glare-y', `${e.clientY - r.top}px`);
      target.classList.add('tilt-live');
    };

    const onOut = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)
        ?.closest('button, a[href], [role="button"]') as HTMLElement | null;
      if (target && !target.contains(e.relatedTarget as Node)) {
        target.classList.remove('tilt-live');
      }
    };

    const onLeave = () => {
      visible.set(0);
      document.querySelectorAll('.tilt-live').forEach(el => {
        el.classList.remove('tilt-live');
        el.style.removeProperty('--tilt-x');
        el.style.removeProperty('--tilt-y');
        el.style.removeProperty('--glare-x');
        el.style.removeProperty('--glare-y');
      });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerout', onOut, { passive: true });
    document.addEventListener('mouseleave', onLeave);

    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerout', onOut);
      document.removeEventListener('mouseleave', onLeave);
      document.querySelectorAll('.tilt-live').forEach(el => {
        el.classList.remove('tilt-live');
        el.style.removeProperty('--tilt-x');
        el.style.removeProperty('--tilt-y');
        el.style.removeProperty('--glare-x');
        el.style.removeProperty('--glare-y');
      });
    };
  }, [x, y]);

  // Navigation unmounts the element that was tilted; clear the guide so it
  // cannot keep the old label/position until the next pointer move.
  useEffect(() => {
    visible.set(0);
    if (labelRef.current) labelRef.current.textContent = '';
    document.querySelectorAll('.tilt-live').forEach(el => {
      el.classList.remove('tilt-live');
      el.style.removeProperty('--tilt-x');
      el.style.removeProperty('--tilt-y');
      el.style.removeProperty('--glare-x');
      el.style.removeProperty('--glare-y');
    });
  }, [location.pathname, location.search]);

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[80] hidden md:block"
      style={{ x: left, y: top, opacity: visible }}
    >
      <div className="guide-orb">
        <span className="guide-orb__ring" aria-hidden="true" />
        <span ref={labelRef}>Verified</span>
      </div>
    </motion.div>
  );
}
