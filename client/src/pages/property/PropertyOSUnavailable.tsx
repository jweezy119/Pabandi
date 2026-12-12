import { Link } from 'react-router-dom';

/**
 * Shown for the Property OS routes when the backend is not enabled.
 *
 * The Property OS pages call /property-manager/* and /property/* endpoints,
 * and the server has neither the routes nor the Prisma models for them. Until
 * that vertical is built, rendering the pages only produces 404s and broken
 * screens, so the routes are gated behind VITE_PROPERTY_OS_ENABLED.
 */
export default function PropertyOSUnavailable() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
      <div
        className="w-16 h-16 rounded-full flex items-center justify-center mb-6"
        style={{ background: 'rgba(201, 123, 90, 0.2)' }}
      >
        <span className="material-symbols-outlined text-3xl" style={{ color: 'var(--clay)' }}>
          domain_disabled
        </span>
      </div>
      <h1 className="font-headline font-bold text-3xl mb-3" style={{ color: 'var(--warm-ink)' }}>
        Property OS is not enabled
      </h1>
      <p className="text-base max-w-md mb-8" style={{ color: 'var(--soft-stone)' }}>
        This workspace is not connected to a Property OS backend yet. Property, tenant,
        lease, maintenance and financial screens are hidden rather than showing errors.
      </p>
      <Link
        to="/contact"
        className="px-6 py-3 rounded-xl font-bold transition-all hover:-translate-y-0.5"
        style={{ background: 'var(--clay)', color: 'var(--warm-ink)' }}
      >
        Back to ContactOS
      </Link>
    </div>
  );
}
