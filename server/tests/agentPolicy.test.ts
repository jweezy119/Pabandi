import { describe, it, expect } from 'vitest';
import { evaluatePolicy, type PolicyRules } from '../src/services/agentPolicy.service';

const rules: PolicyRules = {
  allowedTools: ['pabandi_create_booking', 'pabandi_get_booking'],
  spendLimitUsd: 100,
  spendUsedUsd: 90,
  requireHumanAboveUsd: 50,
  minCounterpartyTrustBand: 'C',
};

describe('agent policy engine', () => {
  it('allows a permitted tool inside every limit', () => {
    expect(evaluatePolicy({ tool: 'pabandi_get_booking' }, rules).decision).toBe('allow');
  });

  it('denies a tool outside the allowlist', () => {
    expect(evaluatePolicy({ tool: 'pabandi_request_payout' }, rules)).toEqual({
      decision: 'deny',
      reasons: ['tool_not_allowed'],
    });
  });

  it('denies an invalid amount', () => {
    expect(evaluatePolicy({ tool: 'pabandi_create_booking', amountUsd: -1 }, rules).decision).toBe('deny');
    expect(evaluatePolicy({ tool: 'pabandi_create_booking', amountUsd: Number.NaN }, rules).decision).toBe('deny');
  });

  it('denies when the spend limit would be exceeded', () => {
    expect(evaluatePolicy({ tool: 'pabandi_create_booking', amountUsd: 11 }, rules)).toMatchObject({
      decision: 'deny',
      reasons: ['spend_limit_exceeded'],
    });
  });

  it('allows exactly the remaining spend', () => {
    expect(evaluatePolicy({ tool: 'pabandi_create_booking', amountUsd: 10 }, rules).decision).toBe('allow');
  });

  it('denies a counterparty below the trust floor', () => {
    expect(
      evaluatePolicy({ tool: 'pabandi_create_booking', counterpartyTrustBand: 'D' }, rules),
    ).toMatchObject({ decision: 'deny', reasons: ['counterparty_trust_too_low'] });
  });

  it('requires a human above the threshold, not at it', () => {
    // Fresh period so 51 is inside the spend limit and only the human
    // threshold applies.
    const generous: PolicyRules = { ...rules, spendUsedUsd: 0 };
    expect(evaluatePolicy({ tool: 'pabandi_create_booking', amountUsd: 51 }, generous)).toMatchObject({
      decision: 'require_human',
      reasons: ['within_spend_limit', 'amount_above_human_threshold'],
    });
    expect(evaluatePolicy({ tool: 'pabandi_create_booking', amountUsd: 50 }, generous).decision).toBe('allow');
  });

  it('denies before asking for a human', () => {
    // Above the human threshold AND above the remaining limit: the hard
    // failure wins, so a human cannot approve past the spend ceiling.
    expect(evaluatePolicy({ tool: 'pabandi_create_booking', amountUsd: 500 }, rules).decision).toBe('deny');
  });
});
