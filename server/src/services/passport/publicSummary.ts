import { VerificationEvidence, VerificationMethod, VerificationStatus, VerificationType } from '@prisma/client';

export interface PublicEvidenceItem {
  type: VerificationType;
  label: string;
  issuer: string | null;
  jurisdiction: string | null;
  status: VerificationStatus;
  checkedAt: string | null;
  expiresAt: string | null;
  sourceLabel: string;
}

export interface QualitySignals {
  onTimeRate: number | null;
  completionRate: number | null;
  disputeRate: number | null;
  reliabilityScore: number | null;
  rating: number | null;
  reviewCount: number;
}

export interface PublicCompliance {
  status: 'VERIFIED' | 'INCOMPLETE' | 'PENDING' | 'EXPIRED' | 'REVOKED';
  checkedAt: string;
  items: PublicEvidenceItem[];
}

export interface PublicPassportSummary {
  holderType: 'BUSINESS' | 'USER' | 'WORKER';
  holderId: string;
  displayName: string;
  vertical: string | null;
  region: string | null;
  compliance: PublicCompliance;
  quality: QualitySignals;
  noRecordStatement: string | null;
  generatedAt: string;
}

const TYPE_LABELS: Record<VerificationType, string> = {
  BUSINESS_REGISTRATION: 'Business registration',
  TRADE_LICENSE: 'Trade licence',
  STATE_LICENSE: 'State licence',
  INSURANCE_COI: 'Certificate of insurance',
  IDENTITY_KYB: 'Business identity / KYB',
  IDENTITY_DOCUMENT: 'Identity document',
  SANCTIONS_DEBARMENT: 'Sanctions/debarment screen',
  PUBLIC_DOCKET_LIEN: 'Public docket/lien record',
};

const SOURCE_LABELS: Record<VerificationMethod, string> = {
  MANUAL_REGISTRY_LOOKUP: 'Public registry lookup',
  DOCUMENT_REVIEW: 'Document review',
  PLATFORM_SIGNAL: 'Platform record',
  OSINT_PUBLIC_RECORD: 'Public record search',
};

export function typeLabel(type: VerificationType): string {
  return TYPE_LABELS[type] ?? type;
}

export function sourceLabel(method: VerificationMethod | null): string {
  return method ? SOURCE_LABELS[method] ?? 'On file' : 'On file';
}

/** Whitelisted projection. Never reads identifierNumber, snapshots or reviewer fields. */
export function toPublicEvidenceItem(evidence: VerificationEvidence): PublicEvidenceItem {
  return {
    type: evidence.type,
    label: typeLabel(evidence.type),
    issuer: evidence.issuer,
    jurisdiction: evidence.jurisdiction,
    status: evidence.status,
    checkedAt: evidence.checkedAt ? evidence.checkedAt.toISOString() : null,
    expiresAt: evidence.expiresAt ? evidence.expiresAt.toISOString() : null,
    sourceLabel: sourceLabel(evidence.method),
  };
}

export function complianceStatus(items: VerificationEvidence[]): PublicCompliance['status'] {
  if (items.some((e) => e.status === VerificationStatus.REVOKED)) return 'REVOKED';
  if (items.some((e) => e.status === VerificationStatus.EXPIRED)) return 'EXPIRED';
  if (items.some((e) => e.status === VerificationStatus.VERIFIED)) return 'VERIFIED';
  if (items.length === 0) return 'INCOMPLETE';
  return 'PENDING';
}

export function buildPublicSummary(input: {
  holderType: 'BUSINESS' | 'USER' | 'WORKER';
  holderId: string;
  displayName: string;
  vertical: string | null;
  state: string | null;
  evidence: VerificationEvidence[];
  quality: QualitySignals;
  noRecord?: { sources: string[]; onDate: string } | null;
  now?: Date;
}): PublicPassportSummary {
  const now = input.now ?? new Date();
  const visible = input.evidence.filter((e) => e.status !== VerificationStatus.REJECTED);

  return {
    holderType: input.holderType,
    holderId: input.holderId,
    displayName: input.displayName,
    vertical: input.vertical,
    region: input.state ? `US-${input.state.toUpperCase()}` : null,
    compliance: {
      status: complianceStatus(visible),
      checkedAt: now.toISOString(),
      items: visible.map(toPublicEvidenceItem),
    },
    quality: input.quality,
    noRecordStatement: input.noRecord
      ? `No public record found in ${input.noRecord.sources.join(', ')} on ${input.noRecord.onDate}.`
      : null,
    generatedAt: now.toISOString(),
  };
}

export function buildQualitySignals(input: {
  onTimeRate?: number | null;
  completionRate?: number | null;
  disputeRate?: number | null;
  reliabilityScore?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
}): QualitySignals {
  return {
    onTimeRate: input.onTimeRate ?? null,
    completionRate: input.completionRate ?? null,
    disputeRate: input.disputeRate ?? null,
    reliabilityScore: input.reliabilityScore ?? null,
    rating: input.rating ?? null,
    reviewCount: input.reviewCount ?? 0,
  };
}