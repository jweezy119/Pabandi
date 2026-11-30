import { createHash, createHmac, createPublicKey, randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { CustomError } from '../middleware/errorHandler';
import {
  bandFor, subjectFor, TRUST_BANDS, type BandId,
} from './disclosure.service';
import { signVerifiableCredential, vcPublicJwk, requireVcPrivateKeyPem, VC_SIGNING_ALG } from './vcKeys';

/**
 * Hash-based selective disclosure (SD-JWT) for trust credentials.
 *
 * ── WHAT THIS IS ──────────────────────────────────────────────────────────────
 * The ES256-signed JWT carries only salted SHA-256 digests of disclosable
 * claims in `_sd`. The holder chooses which disclosures to send; the verifier
 * recomputes each digest against `_sd`. Undisclosed claims are not present in
 * the signed token at all — not encrypted, not hidden, just never written.
 *
 * ── WHAT THIS IS NOT ──────────────────────────────────────────────────────────
 * Not BBS+, not a zero-knowledge proof, and not anonymous. A disclosure is a
 * public claim; anyone who sees it can read it and can correlate it with the
 * same claim shown to another verifier. This is the same privacy model as the
 * existing band disclosure with one improvement: the holder chooses exactly
 * which claims are revealed, and a verifier cannot learn an undisclosed one.
 * We do not claim unlinkability or a circuit-based proof.
 *
 * ── NO NEW CRYPTO DEPENDENCY ──────────────────────────────────────────────────
 * Node's built-in crypto supplies salts (randomBytes) and digests (sha256);
 * signing reuses the existing pinned ES256 VC key. No `jose`/`@sd-jwt` package
 * is introduced, so the Docker runtime-dependency gate stays satisfied.
 */

const CREDENTIAL_TTL_HOURS = 24;
const SD_ALG = 'sha-256';

/** Claim names a holder may disclose. Exact scores are deliberately absent. */
export const DISCLOSABLE_CLAIMS = ['trustBand', 'bandLabel', 'scale'] as const;
type DisclosableClaim = (typeof DISCLOSABLE_CLAIMS)[number];

/** Names a holder must never be able to forge into a disclosure. */
const RESERVED_CLAIMS = new Set(['_sd', '_sd_alg', 'iss', 'sub', 'aud', 'exp', 'iat', 'jti', 'pab']);

export interface SdJwtMintResult {
  /** Full credential with all disclosures: `JWT~d1~d2~` */
  presentation: string;
  /** Presentation revealing only the coarse band — the default for sharing. */
  minimalPresentation: string;
  /** Signed JWT only — the holder stores this and selected disclosures. */
  credential: string;
  disclosures: string[];
  jti: string;
  band: { id: BandId; label: string; min: number };
  expiresAt: string;
  publicKeyUrl: string;
}

export interface SdJwtVerification {
  valid: boolean;
  band?: string;
  bandLabel?: string;
  scale?: string;
  disclosed: Record<string, unknown>;
  meetsThreshold?: boolean;
  issuedAt?: string;
  expiresAt?: string;
  reason?: string;
}

function encodeDisclosure(salt: string, name: DisclosableClaim, value: unknown): string {
  return Buffer.from(JSON.stringify([salt, name, value]), 'utf8').toString('base64url');
}

function digestFor(disclosure: string): string {
  return createHash('sha256').update(disclosure, 'utf8').digest('base64url');
}

/** Deterministic per day so re-minting the same proof is idempotent, not a new row. */
function stableJti(passportId: string, audience: string, band: BandId): string {
  const day = new Date().toISOString().slice(0, 10);
  return createHmac('sha256', requireVcPrivateKeyPem())
    .update(`${passportId}:${audience}:${band}:${day}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Mint from the canonical 0–100 score in the database. Requests cannot supply
 * a band or a score; like `mintTrustDisclosure`, the single writer is trust-core.
 */
export async function mintSdJwtDisclosure(input: {
  clientId: string;
  serviceBusinessId: string;
  audienceBusinessId: string;
  baseUrl: string;
}): Promise<SdJwtMintResult> {
  const client = await prisma.crmClient.findFirst({
    where: { id: input.clientId, serviceBusinessId: input.serviceBusinessId },
    select: { id: true, passportId: true, reliabilityScore: true },
  });
  if (!client) throw new CustomError('Client not found', 404);
  if (!client.passportId) {
    throw new CustomError('This client has no trust passport yet, so there is nothing to attest to.', 400);
  }

  const band = bandFor(client.reliabilityScore);
  const expiresAt = new Date(Date.now() + CREDENTIAL_TTL_HOURS * 3600 * 1000);
  const values: Record<DisclosableClaim, unknown> = {
    trustBand: band.id,
    bandLabel: band.label,
    scale: '0-100',
  };

  const disclosures = DISCLOSABLE_CLAIMS.map((name) =>
    encodeDisclosure(randomBytes(16).toString('base64url'), name, values[name]));
  const payload: Record<string, unknown> = {
    iss: 'https://pabandi.com',
    sub: subjectFor(client.passportId),
    aud: input.audienceBusinessId,
    _sd_alg: SD_ALG,
    _sd: disclosures.map(digestFor),
    jti: stableJti(client.passportId, input.audienceBusinessId, band.id),
    issuedAt: new Date().toISOString(),
    expiresAt: expiresAt.toISOString(),
    // No `pab` object, no score, no identity: the only substantive data lives
    // in the disclosures the holder decides whether to present.
  };
  const credential = signVerifiableCredential(payload, CREDENTIAL_TTL_HOURS * 3600);

  return {
    presentation: `${credential}~${disclosures.join('~')}~`,
    minimalPresentation: selectDisclosures(`${credential}~${disclosures.join('~')}~`, ['trustBand']),
    credential,
    disclosures,
    jti: payload.jti as string,
    band: { id: band.id, label: band.label, min: band.min },
    expiresAt: expiresAt.toISOString(),
    publicKeyUrl: `${input.baseUrl}/.well-known/pabandi-keys.json`,
  };
}

/**
 * Verify a presentation. Accepts a subset of disclosures in any order; rejects
 * unknown, duplicated, tampered or reserved disclosures. The signed token is
 * verified against the published ES256 JWK — verifiers need no shared secret
 * and no database.
 */
export function verifySdJwtPresentation(
  presentation: string,
  options: { audienceBusinessId?: string; threshold?: number } = {},
): SdJwtVerification {
  const empty: SdJwtVerification = { valid: false, disclosed: {} };
  try {
    const parts = String(presentation || '').split('~');
    const credential = parts.shift();
    if (!credential) return { ...empty, reason: 'This is not an SD-JWT presentation.' };

    const disclosures = parts.filter((part) => part.length > 0);
    // A presentation may append extra `~` separators but must not leave a
    // non-empty trailing fragment that is not a disclosure.
    if (disclosures.some((item) => !/^[A-Za-z0-9_-]+$/.test(item))) {
      return { ...empty, reason: 'Malformed disclosure.' };
    }

    let payload: Record<string, any>;
    try {
      jwt.verify(credential, createPublicKey({ key: { ...vcPublicJwk() } as any, format: 'jwk' }), {
        algorithms: [VC_SIGNING_ALG],
      });
      payload = jwt.decode(credential) as Record<string, any>;
      if (!payload) return { ...empty, reason: 'This proof could not be verified.' };
    } catch (err: any) {
      if (err?.name === 'TokenExpiredError') {
        return { ...empty, reason: 'This proof has expired.' };
      }
      logger.info(`[SD-JWT] verification failed: ${err?.message}`);
      return { ...empty, reason: 'This proof could not be verified.' };
    }

    if (payload._sd_alg !== SD_ALG || !Array.isArray(payload._sd)) {
      return { ...empty, reason: 'This is not a supported selective-disclosure credential.' };
    }
    // The score must never be in the signed part, whatever else happens.
    if (payload.pab?.trustBand || typeof payload.reliabilityScore === 'number') {
      return { ...empty, reason: 'This credential discloses claims outside its disclosures.' };
    }

    if (options.audienceBusinessId && payload.aud && payload.aud !== options.audienceBusinessId) {
      return { ...empty, reason: 'This proof was issued for a different business.' };
    }

    const allowedDigests = new Set<string>(payload._sd);
    const seen = new Set<string>();
    const disclosed: Record<string, unknown> = {};
    for (const disclosure of disclosures) {
      const digest = digestFor(disclosure);
      if (!allowedDigests.has(digest) || seen.has(digest)) {
        return { ...empty, reason: 'A disclosure does not belong to this credential.' };
      }
      seen.add(digest);

      let decoded: unknown;
      try {
        decoded = JSON.parse(Buffer.from(disclosure, 'base64url').toString('utf8'));
      } catch {
        return { ...empty, reason: 'Malformed disclosure.' };
      }
      if (!Array.isArray(decoded) || decoded.length !== 3 ||
          typeof decoded[0] !== 'string' || typeof decoded[1] !== 'string') {
        return { ...empty, reason: 'Malformed disclosure.' };
      }
      const [, name, value] = decoded as [string, string, unknown];
      if (RESERVED_CLAIMS.has(name) || !DISCLOSABLE_CLAIMS.includes(name as DisclosableClaim)) {
        return { ...empty, reason: 'Disclosure contains a reserved claim.' };
      }
      disclosed[name] = value;
    }

    const bandId = disclosed.trustBand;
    if (typeof bandId !== 'string' || !TRUST_BANDS.some((b) => b.id === bandId)) {
      return { ...empty, disclosed, reason: 'No valid trust band was disclosed.' };
    }
    const band = TRUST_BANDS.find((b) => b.id === bandId)!;
    const meetsThreshold =
      options.threshold === undefined ? undefined : band.min >= options.threshold;

    return {
      valid: true,
      band: band.id,
      bandLabel: typeof disclosed.bandLabel === 'string' ? disclosed.bandLabel : band.label,
      scale: typeof disclosed.scale === 'string' ? disclosed.scale : undefined,
      disclosed,
      meetsThreshold,
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt,
    };
  } catch (error: any) {
    logger.warn(`[SD-JWT] verification error: ${error?.message}`);
    return { ...empty, reason: 'This proof could not be verified.' };
  }
}

/** Build a presentation containing only the claims the holder agrees to show. */
export function selectDisclosures(
  presentation: string,
  names: readonly DisclosableClaim[],
): string {
  const parts = String(presentation || '').split('~');
  const credential = parts.shift();
  if (!credential) throw new CustomError('Invalid SD-JWT presentation', 400);
  const wanted = new Set(names);
  const selected = parts.filter(Boolean).filter((disclosure) => {
    try {
      const decoded = JSON.parse(Buffer.from(disclosure, 'base64url').toString('utf8'));
      return Array.isArray(decoded) && wanted.has(decoded[1]);
    } catch {
      return false;
    }
  });
  return `${credential}~${selected.join('~')}~`;
}
