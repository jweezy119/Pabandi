/**
 * Deterministic policy engine for agent actions.
 *
 * The model proposes an action; this decides whether it may run. It is a pure
 * function on purpose: no LLM, no I/O, no randomness. A policy decision that
 * depends on a model is not a policy, and a receipt that records it proves
 * nothing.
 *
 * Trust bands mirror PTP: A is the strongest, E the weakest.
 */

export type TrustBand = 'A' | 'B' | 'C' | 'D' | 'E';
export type PolicyDecision = 'allow' | 'deny' | 'require_human';

const BAND_RANK: Record<TrustBand, number> = { E: 0, D: 1, C: 2, B: 3, A: 4 };

export interface PolicyRules {
  /** Tools the agent may call. Undefined means every tool. */
  allowedTools?: string[];
  /** Per-period spend ceiling, in USD. */
  spendLimitUsd?: number;
  /** Already spent in the current period, in USD. */
  spendUsedUsd?: number;
  /** Amounts above this need a human approval, even inside the limit. */
  requireHumanAboveUsd?: number;
  /** Minimum counterparty trust band, e.g. 'C'. */
  minCounterpartyTrustBand?: TrustBand;
}

export interface PolicyInput {
  tool: string;
  amountUsd?: number;
  counterpartyTrustBand?: TrustBand;
}

export interface PolicyEvaluation {
  decision: PolicyDecision;
  /** Machine-readable reason codes, in the order they were checked. */
  reasons: string[];
}

function validAmount(value: number | undefined): value is number {
  return value === undefined || (Number.isFinite(value) && value >= 0);
}

export function evaluatePolicy(input: PolicyInput, rules: PolicyRules): PolicyEvaluation {
  const reasons: string[] = [];

  if (rules.allowedTools && !rules.allowedTools.includes(input.tool)) {
    return { decision: 'deny', reasons: ['tool_not_allowed'] };
  }

  if (!validAmount(input.amountUsd)) {
    return { decision: 'deny', reasons: ['invalid_amount'] };
  }

  if (input.amountUsd !== undefined && rules.spendLimitUsd !== undefined) {
    const remaining = rules.spendLimitUsd - (rules.spendUsedUsd ?? 0);
    if (input.amountUsd > remaining) {
      return { decision: 'deny', reasons: ['spend_limit_exceeded'] };
    }
    reasons.push('within_spend_limit');
  }

  if (input.counterpartyTrustBand && rules.minCounterpartyTrustBand) {
    if (BAND_RANK[input.counterpartyTrustBand] < BAND_RANK[rules.minCounterpartyTrustBand]) {
      return { decision: 'deny', reasons: ['counterparty_trust_too_low'] };
    }
    reasons.push('counterparty_trust_ok');
  }

  if (
    input.amountUsd !== undefined &&
    rules.requireHumanAboveUsd !== undefined &&
    input.amountUsd > rules.requireHumanAboveUsd
  ) {
    return { decision: 'require_human', reasons: [...reasons, 'amount_above_human_threshold'] };
  }

  return { decision: 'allow', reasons };
}
