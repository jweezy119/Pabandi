import { VerificationType } from '@prisma/client';

export type Vertical = 'auto_repair' | 'home_services';

export interface Requirement {
  type: VerificationType;
  alternateTypes?: VerificationType[];
  reason: string;
}

export interface RequirementContext {
  state?: string | null;
  services?: string[] | null;
}

/**
 * States that license repair/dealership activity. Ops-maintained: add a state
 * only when its board actually licenses that activity. Empty by default so a
 * state that does not license repair shops is not blocked incorrectly; 등록,
 * insurance and owner KYB still apply.
 */
const AUTO_REPAIR_LICENSE_STATES = new Set<string>([]);

/**
 * States that require a trade licence in addition to the home-contract licence.
 * Empty by default; a trade is still required when the holder's services include
 * one and this set is empty (conservative for trade work).
 */
const HOME_SERVICES_TRADE_STATES = new Set<string>([]);

const TRADE_KEYWORDS: { type: VerificationType; terms: string[] }[] = [
  {
    type: 'TRADE_LICENSE',
    terms: ['electric', 'plumbing', 'plumber', 'hvac', 'heating', 'cooling', 'refrigeration'],
  },
];

export function getRequirements(
  vertical: Vertical,
  state: string | null | undefined,
  context: RequirementContext = {},
): Requirement[] {
  const st = (state || '').toUpperCase();

  const requirements: Requirement[] = [
    { type: 'BUSINESS_REGISTRATION', reason: 'Business/entity registration with the state or registry.' },
    { type: 'INSURANCE_COI', reason: 'Current certificate of insurance.' },
    { type: 'IDENTITY_KYB', alternateTypes: ['IDENTITY_DOCUMENT'], reason: 'Owner/business identity and KYB check (IDENTITY_KYB or IDENTITY_DOCUMENT).' },
  ];

  if (vertical === 'auto_repair') {
    if (AUTO_REPAIR_LICENSE_STATES.has(st)) {
      requirements.push({
        type: 'STATE_LICENSE',
        reason: 'State repair/dealership licence required in this state.',
      });
    }
    return requirements;
  }

  requirements.push({
    type: 'STATE_LICENSE',
    reason: 'State contractor/home-improvement licence required for this work.',
  });

  const services = (context.services || []).map((s) => String(s).toLowerCase());
  const trade = TRADE_KEYWORDS.find((t) =>
    t.terms.some((term) => services.some((service) => service.includes(term))),
  );

  if (trade && (HOME_SERVICES_TRADE_STATES.size === 0 || HOME_SERVICES_TRADE_STATES.has(st))) {
    requirements.push({
      type: 'TRADE_LICENSE',
      reason: 'Trade licence required for the listed service.',
    });
  }

  return requirements;
}