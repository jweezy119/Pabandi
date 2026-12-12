import { describe, it, expect } from 'vitest';
import {
  ACTIVATION_FUNNEL,
  computeFunnel,
  getActivationFunnel,
  type FunnelDeps,
} from '../src/services/activationFunnel.service';

describe('activation funnel', () => {
  it('computes conversion and drop-off between steps', () => {
    const steps = computeFunnel(ACTIVATION_FUNNEL, {
      signup_started: 100,
      account_created: 80,
      onboarding_completed: 40,
    });

    expect(steps[0]).toMatchObject({ id: 'signup_started', count: 100, conversionFromPrevious: null, dropOff: null });
    expect(steps[1]).toMatchObject({ id: 'account_created', count: 80, conversionFromPrevious: 80, dropOff: 20 });
    expect(steps[2]).toMatchObject({ id: 'onboarding_completed', count: 40, conversionFromPrevious: 50, dropOff: 40 });
    // A step with no data is reported as 0, never as a gap.
    expect(steps[3].count).toBe(0);
    expect(steps[3].conversionFromPrevious).toBe(0);
  });

  it('never reports negative counts or a division by zero', () => {
    const steps = computeFunnel(ACTIVATION_FUNNEL, {
      signup_started: 0,
      account_created: 5,
      onboarding_completed: -3,
    });
    expect(steps[0].count).toBe(0);
    expect(steps[1].count).toBe(5);
    // previous is 0 -> no percentage rather than Infinity
    expect(steps[1].conversionFromPrevious).toBeNull();
    expect(steps[2].count).toBe(0);
  });

  it('merges event and database sources and clamps the window', async () => {
    const sinceArgs: Date[] = [];
    const deps: FunnelDeps = {
      async eventCounts(since) {
        sinceArgs.push(since);
        return { signup_started: 10, onboarding_completed: 3 };
      },
      async databaseCounts() {
        return { account_created: 6, business_enrolled: 2, escrow_released: 1 };
      },
    };

    const funnel = await getActivationFunnel(5000, deps);
    expect(funnel.windowDays).toBe(365);
    expect(funnel.steps.find((s) => s.id === 'account_created')?.count).toBe(6);
    expect(funnel.steps.find((s) => s.id === 'onboarding_completed')?.count).toBe(3);
    expect(funnel.steps.find((s) => s.id === 'escrow_released')?.count).toBe(1);
    expect(sinceArgs[0]).toBeInstanceOf(Date);
  });

  it('defines every step exactly once and names its source and unit', () => {
    const ids = ACTIVATION_FUNNEL.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const step of ACTIVATION_FUNNEL) {
      expect(['event', 'database']).toContain(step.source);
      expect(['users', 'businesses', 'events']).toContain(step.unit);
    }
    // The activation step must be present: it is the one we optimize towards.
    expect(ids).toContain('escrow_released');
  });
});
