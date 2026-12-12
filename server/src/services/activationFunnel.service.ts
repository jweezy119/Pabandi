import { prisma } from '../utils/database';

/**
 * Activation funnel.
 *
 * Two sources, deliberately. UI-level intent (someone started signup or
 * finished onboarding) only exists as a product event. Money-level steps
 * (a business exists, it took a booking, escrow was released) are facts in the
 * domain tables, and deriving them there means the funnel cannot be gamed or
 * missed by a page that forgot to call track().
 *
 * The unit differs by step and is reported as `unit`: event steps count
 * distinct signed-in users, database steps count distinct businesses (or the
 * closest available row). Comparisons between steps are therefore directional,
 * not a strict per-user cohort.
 */

export type FunnelSource = 'event' | 'database';
export type FunnelUnit = 'users' | 'businesses' | 'events';

export interface FunnelStepDef {
  id: string;
  label: string;
  source: FunnelSource;
  unit: FunnelUnit;
  /** What the count means, so nobody reads a step as a cohort it is not. */
  note?: string;
}

export interface FunnelStep extends FunnelStepDef {
  count: number;
  /** Percent of the previous step, or null for the first / when the previous is 0. */
  conversionFromPrevious: number | null;
  dropOff: number | null;
}

export const ACTIVATION_FUNNEL: FunnelStepDef[] = [
  { id: 'signup_started', label: 'Signup started', source: 'event', unit: 'users' },
  { id: 'account_created', label: 'Account created', source: 'database', unit: 'users' },
  { id: 'onboarding_completed', label: 'Onboarding completed', source: 'event', unit: 'users' },
  { id: 'business_enrolled', label: 'Business enrolled', source: 'database', unit: 'businesses' },
  {
    id: 'first_booking_created',
    label: 'First booking',
    source: 'database',
    unit: 'businesses',
    note: 'Businesses with at least one booking in the window.',
  },
  {
    id: 'escrow_funded',
    label: 'Escrow funded',
    source: 'database',
    unit: 'businesses',
    note: 'Businesses with a booking whose deposit was paid.',
  },
  {
    id: 'escrow_released',
    label: 'Escrow released (activated)',
    source: 'database',
    unit: 'events',
    note: 'Distinct escrow.released references; the first real "aha".',
  },
  {
    id: 'second_booking',
    label: 'Second booking (returning)',
    source: 'database',
    unit: 'businesses',
    note: 'Businesses with two or more bookings in the window.',
  },
];

/** Attach counts and step-to-step conversion. Pure, so it is unit-testable. */
export function computeFunnel(
  steps: FunnelStepDef[],
  counts: Record<string, number>,
): FunnelStep[] {
  return steps.map((step, index) => {
    const count = Math.max(0, counts[step.id] ?? 0);
    const previous =
      index === 0 ? null : Math.max(0, counts[steps[index - 1].id] ?? 0);
    return {
      ...step,
      count,
      conversionFromPrevious:
        previous === null || previous === 0
          ? null
          : Math.round((count / previous) * 1000) / 10,
      dropOff: previous === null ? null : Math.max(0, previous - count),
    };
  });
}

export interface FunnelDeps {
  eventCounts(since: Date): Promise<Record<string, number>>;
  databaseCounts(since: Date): Promise<Record<string, number>>;
}

export interface ActivationFunnel {
  windowDays: number;
  since: string;
  steps: FunnelStep[];
}

export async function getActivationFunnel(
  days: number,
  deps: FunnelDeps = defaultDeps,
): Promise<ActivationFunnel> {
  const windowDays = Math.min(Math.max(Math.trunc(days) || 30, 1), 365);
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

  const [events, database] = await Promise.all([
    deps.eventCounts(since),
    deps.databaseCounts(since),
  ]);

  return {
    windowDays,
    since: since.toISOString(),
    steps: computeFunnel(ACTIVATION_FUNNEL, { ...events, ...database }),
  };
}

const defaultDeps: FunnelDeps = {
  async eventCounts(since) {
    // Distinct signed-in users per event. Guests have a null userId and are
    // excluded, because a funnel step must be attributable to an account.
    const rows = await prisma.$queryRaw<Array<{ name: string; users: bigint }>>`
      SELECT name, count(DISTINCT "userId") AS users
      FROM "ProductEvent"
      WHERE "createdAt" >= ${since} AND "userId" IS NOT NULL
      GROUP BY name
    `;
    return Object.fromEntries(rows.map((row) => [row.name, Number(row.users)]));
  },

  async databaseCounts(since) {
    const [users, businesses, bookings, funded, released, repeat] = await Promise.all([
      prisma.user.count({ where: { createdAt: { gte: since } } }),
      prisma.business.count({ where: { createdAt: { gte: since } } }),
      prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(DISTINCT "businessId") AS n FROM "Booking" WHERE "createdAt" >= ${since}
      `,
      prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(DISTINCT "businessId") AS n FROM "Booking"
        WHERE "depositPaid" = true AND "createdAt" >= ${since}
      `,
      prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(DISTINCT "referenceId") AS n FROM "TrustEvent"
        WHERE "eventType" = 'escrow.released' AND "createdAt" >= ${since}
      `,
      prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*) AS n FROM (
          SELECT "businessId" FROM "Booking" WHERE "createdAt" >= ${since}
          GROUP BY 1 HAVING count(*) >= 2
        ) t
      `,
    ]);

    return {
      account_created: users,
      business_enrolled: businesses,
      first_booking_created: Number(bookings[0]?.n ?? 0),
      escrow_funded: Number(funded[0]?.n ?? 0),
      escrow_released: Number(released[0]?.n ?? 0),
      second_booking: Number(repeat[0]?.n ?? 0),
    };
  },
};
