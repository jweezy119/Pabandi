import { VerificationEvidence, VerificationStatus } from '@prisma/client';
import { Requirement } from './requirements';

function toTime(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export type EligibilityReasonCode =
  | 'MISSING_EVIDENCE'
  | 'PENDING'
  | 'EXPIRED'
  | 'REVOKED'
  | 'REJECTED'
  | 'FRAUD_FLAG'
  | 'RULES_MISSING'
  | 'SUPPLIER_NOT_ACTIVE'
  | 'SUPPLIER_NOT_VERIFIED'
  | 'PASSPORT_NOT_VERIFIED';

export interface EligibilityReason {
  code: EligibilityReasonCode;
  type?: string;
  status?: VerificationStatus;
  message: string;
}

export interface RequirementStatus {
  type: string;
  status: VerificationStatus | 'NONE';
  satisfied: boolean;
  reason?: EligibilityReasonCode;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: EligibilityReason[];
  requirements: RequirementStatus[];
  checkedAt: string;
}

function messageFor(code: EligibilityReasonCode, type: string): string {
  switch (code) {
    case 'MISSING_EVIDENCE':
      return `No ${type} evidence on file.`;
    case 'PENDING':
      return `${type} evidence is pending review.`;
    case 'EXPIRED':
      return `${type} evidence has expired.`;
    case 'REVOKED':
      return `${type} evidence has been revoked.`;
    case 'REJECTED':
      return `${type} evidence was rejected.`;
    case 'FRAUD_FLAG':
      return 'The holder has an active fraud flag.';
    case 'RULES_MISSING':
      return 'No verification requirements are configured for this vertical/state.';
    default:
      return `${type} evidence does not satisfy the requirement.`;
  }
}

/**
 * Pure eligibility rule. A requirement is satisfied only by a VERIFIED row that
 * is not past expiresAt. PENDING, REJECTED, REVOKED, UNVERIFIED and EXPIRED all
 * block. Missing rule configuration fails closed.
 */
export function evaluateEligibility(input: {
  requirements: Requirement[];
  evidence: VerificationEvidence[];
  now?: Date;
  fraudFlag?: boolean;
  rulesMissing?: boolean;
}): EligibilityResult {
  const now = input.now ?? new Date();
  const requirements: RequirementStatus[] = [];
  const reasons: EligibilityReason[] = [];

  if (input.rulesMissing) {
    reasons.push({ code: 'RULES_MISSING', message: messageFor('RULES_MISSING', 'requirement') });
  }
  if (input.fraudFlag) {
    reasons.push({ code: 'FRAUD_FLAG', message: messageFor('FRAUD_FLAG', 'holder') });
  }

  for (const requirement of input.requirements) {
    const requiredTypes = [requirement.type, ...(requirement.alternateTypes ?? [])];
    const rows = input.evidence.filter((e) => requiredTypes.includes(e.type));

    if (rows.length === 0) {
      requirements.push({ type: requirement.type, status: 'NONE', satisfied: false });
      reasons.push({
        code: 'MISSING_EVIDENCE',
        type: requirement.type,
        message: messageFor('MISSING_EVIDENCE', requirement.type),
      });
      continue;
    }

    const valid = rows.filter(
      (e) =>
        e.status === VerificationStatus.VERIFIED &&
        (toTime(e.expiresAt) === null || toTime(e.expiresAt)! > now.getTime()),
    );

    if (valid.length > 0) {
      requirements.push({ type: requirement.type, status: VerificationStatus.VERIFIED, satisfied: true });
      continue;
    }

    const pending = rows.find((e) => e.status === VerificationStatus.PENDING);
    const rejected = rows.find((e) => e.status === VerificationStatus.REJECTED);
    const revoked = rows.find((e) => e.status === VerificationStatus.REVOKED);
    const expired =
      rows.find(
        (e) =>
          e.status === VerificationStatus.EXPIRED ||
          (toTime(e.expiresAt) !== null && toTime(e.expiresAt)! <= now.getTime()),
      ) ?? rows.find((e) => e.status === VerificationStatus.UNVERIFIED);

    const status = (pending ?? rejected ?? revoked ?? expired)!.status;
    const code: EligibilityReasonCode = pending
      ? 'PENDING'
      : rejected
        ? 'REJECTED'
        : revoked
          ? 'REVOKED'
          : expired
            ? 'EXPIRED'
            : 'MISSING_EVIDENCE';

    requirements.push({ type: requirement.type, status, satisfied: false, reason: code });
    reasons.push({
      code,
      type: requirement.type,
      status,
      message: messageFor(code, requirement.type),
    });
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    requirements,
    checkedAt: now.toISOString(),
  };
}