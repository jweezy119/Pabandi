import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../utils/database';

const CLAIM_TTL_MS = 20 * 60 * 1000;
const ACCESS_TTL = process.env.JWT_EXPIRES_IN || '7d';
const REFRESH_TTL = process.env.JWT_REFRESH_EXPIRES_IN || '30d';
const JWT_SECRET = process.env.JWT_SECRET || 'pabandi-dev-owner-claim-secret';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || JWT_SECRET;

type JsonObject = Record<string, any>;
type ClaimClient = any;

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

const hashPin = (pin: string, salt: string) =>
  crypto.scryptSync(pin, salt, 32).toString('hex');

const normalizePhone = (value: string) => String(value ?? '').replace(/\D/g, '');

async function lockBusiness(client: ClaimClient, businessId: string) {
  // The row lock is the cross-instance mutex. Both the claim link and the
  // phone/PIN path take it before reading or mutating SalonProfile, so two API
  // instances cannot both observe the same unused claim and both mint sessions.
  await client.$queryRaw`SELECT id FROM "BusinessSettings" WHERE "businessId" = ${businessId} FOR UPDATE`;
}

async function readProfile(client: ClaimClient, businessId: string): Promise<JsonObject> {
  const settings = await client.businessSettings.findUnique({ where: { businessId } });
  const custom = (settings?.customFields ?? {}) as JsonObject;
  const salon = custom.SalonProfile && typeof custom.SalonProfile === 'object'
    ? (custom.SalonProfile as JsonObject)
    : {};
  return salon;
}

async function writeProfile(client: ClaimClient, businessId: string, profile: JsonObject): Promise<void> {
  const settings = await client.businessSettings.findUnique({ where: { businessId } });
  const custom = (settings?.customFields ?? {}) as JsonObject;
  await client.businessSettings.upsert({
    where: { businessId },
    create: { businessId, customFields: { ...custom, SalonProfile: profile } },
    update: { customFields: { ...custom, SalonProfile: profile } },
  });
}

async function writeAudit(
  client: ClaimClient,
  entry: {
    claimId: string;
    businessId: string;
    action: string;
    resultCode?: string;
    actorUserId?: string | null;
    actorEmail?: string | null;
    ip?: string | null;
    userAgent?: string | null;
  },
): Promise<void> {
  await client.ownerClaimAudit.create({
    data: {
      claimId: entry.claimId,
      businessId: entry.businessId,
      action: entry.action,
      resultCode: entry.resultCode ?? null,
      actorUserId: entry.actorUserId ?? null,
      actorEmail: entry.actorEmail ?? null,
      ip: entry.ip ?? null,
      userAgent: entry.userAgent ?? null,
    },
  });
}

function signOwnerSession(user: any, businessId: string) {
  const token = jwt.sign(
    { id: user.id, email: user.email, role: 'OWNER', businessId, activeBusinessId: businessId, mode: 'business' },
    JWT_SECRET,
    { expiresIn: ACCESS_TTL as any },
  );
  const refreshToken = jwt.sign({ id: user.id, tv: user.tokenVersion ?? 0 }, JWT_REFRESH_SECRET, {
    expiresIn: REFRESH_TTL as any,
  });
  return { token, refreshToken };
}

function publicUser(user: any, businessId: string) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    name: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim(),
    phone: user.phone ?? null,
    role: 'OWNER',
    businessRole: user.role,
    profileType: user.profileType ?? 'SERVICE_BUSINESS',
    businessId,
    preferredMode: 'business',
  };
}

export async function createOwnerClaim(input: {
  businessId: string;
  createdBy?: string;
  actorEmail?: string;
  phone?: string;
  pin?: string;
  ip?: string | null;
  userAgent?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    await lockBusiness(tx, input.businessId);
    const profile = await readProfile(tx, input.businessId);
    const claims: JsonObject[] = Array.isArray(profile.ownerClaims) ? profile.ownerClaims : [];
    const token = crypto.randomBytes(32).toString('base64url');
    const salt = crypto.randomBytes(16).toString('hex');
    const normalizedPhone = normalizePhone(input.phone ?? '');
    const generatedPin = !input.pin && normalizedPhone ? String(crypto.randomInt(0, 1_000_000)).padStart(6, '0') : null;
    const pin = input.pin ?? generatedPin ?? undefined;
    const claim: JsonObject = {
      id: `ocl_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      tokenHash: sha256(token),
      businessId: input.businessId,
      phone: normalizedPhone || null,
      pinHash: pin && normalizedPhone ? hashPin(pin, salt) : null,
      salt: pin && normalizedPhone ? salt : null,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + CLAIM_TTL_MS).toISOString(),
      usedAt: null,
      createdBy: input.createdBy ?? null,
    };
    await writeProfile(tx, input.businessId, { ...profile, ownerClaims: [...claims.slice(-19), claim] });
    await writeAudit(tx, {
      claimId: claim.id,
      businessId: input.businessId,
      action: 'claim_created',
      resultCode: 'OK',
      actorUserId: input.createdBy ?? null,
      actorEmail: input.actorEmail ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    });
    return {
      token,
      pin: normalizedPhone && pin ? pin : undefined,
      claim: {
        id: claim.id,
        expiresAt: claim.expiresAt,
        phoneOnly: Boolean(normalizedPhone && pin),
      },
    };
  });
}

async function redeemClaim(
  client: ClaimClient,
  claim: JsonObject,
  businessId: string,
  input: { token?: string; phone?: string; pin?: string },
) {
  if (claim.businessId !== businessId) {
    return { ok: false as const, code: 'FOREIGN_TENANT', message: 'This claim link is not for this business.' };
  }
  if (claim.usedAt) {
    return { ok: false as const, code: 'USED', message: 'This claim link has already been used. Ask the owner to send a new one.' };
  }
  if (new Date(claim.expiresAt).getTime() < Date.now()) {
    return { ok: false as const, code: 'EXPIRED', message: 'This claim link has expired. Ask the owner to send a new one.' };
  }
  if (claim.phone) {
    if (!input.phone || !input.pin) {
      return { ok: false as const, code: 'PHONE_PIN_REQUIRED', message: 'Enter the phone number and PIN from the owner’s message.' };
    }
    if (normalizePhone(input.phone) !== claim.phone || !claim.pinHash || !claim.salt || hashPin(input.pin, claim.salt) !== claim.pinHash) {
      return { ok: false as const, code: 'INVALID_PHONE_PIN', message: 'Phone/PIN does not match this claim.' };
    }
  } else if (!input.token) {
    return { ok: false as const, code: 'TOKEN_REQUIRED', message: 'Missing claim token.' };
  }
  const business = await client.business.findUnique({
    where: { id: businessId },
    select: { ownerId: true },
  });
  if (!business?.ownerId) {
    return { ok: false as const, code: 'NO_OWNER', message: 'No owner account is linked to this business.' };
  }
  const user = await client.user.findUnique({
    where: { id: business.ownerId },
    select: {
      id: true, email: true, firstName: true, lastName: true, phone: true, role: true,
      profileType: true, tokenVersion: true,
    },
  });
  if (!user) {
    return { ok: false as const, code: 'NO_OWNER', message: 'The owner account could not be loaded.' };
  }
  const sessions = signOwnerSession(user, businessId);
  return {
    ok: true as const,
    user: publicUser(user, businessId),
    token: sessions.token,
    refreshToken: sessions.refreshToken,
  };
}

/**
 * DB-atomic link redemption. The BusinessSettings row lock is the cross-instance
 * mutex. Exported for the integration test so it exercises two concurrent DB
 * transactions rather than an in-process Promise chain.
 */
export async function redeemOwnerClaimAtomic(input: {
  token: string;
  businessId: string;
  ip?: string | null;
  userAgent?: string | null;
  actorUserId?: string | null;
  actorEmail?: string | null;
}) {
  if (!input.token || !input.businessId) {
    return { ok: false as const, code: 'MISSING_INPUT', message: 'This claim link is incomplete. Ask the owner to resend it.' };
  }
  return prisma.$transaction(async (tx) => {
    await lockBusiness(tx, input.businessId);
    const profile = await readProfile(tx, input.businessId);
    const claims: JsonObject[] = Array.isArray(profile.ownerClaims) ? profile.ownerClaims : [];
    const claim = claims.find((item) => item.tokenHash === sha256(input.token));
    if (!claim) {
      await writeAudit(tx, {
        claimId: 'unknown',
        businessId: input.businessId,
        action: 'claim_redeem_failed',
        resultCode: 'NOT_FOUND',
        actorUserId: input.actorUserId ?? null,
        actorEmail: input.actorEmail ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
      });
      return { ok: false as const, code: 'NOT_FOUND', message: 'This claim link is not valid.' };
    }
    const result = await redeemClaim(tx, claim, input.businessId, { token: input.token });
    if (!result.ok) {
      await writeAudit(tx, {
        claimId: claim.id,
        businessId: input.businessId,
        action: 'claim_redeem_failed',
        resultCode: result.code,
        actorUserId: input.actorUserId ?? null,
        actorEmail: input.actorEmail ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
      });
      return result;
    }
    await writeProfile(tx, input.businessId, {
      ...profile,
      ownerClaims: claims.map((item) => (item.id === claim.id ? { ...item, usedAt: new Date().toISOString() } : item)),
    });
    await writeAudit(tx, {
      claimId: claim.id,
      businessId: input.businessId,
      action: 'claim_redeemed',
      resultCode: 'OK',
      actorUserId: input.actorUserId ?? null,
      actorEmail: input.actorEmail ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    });
    return result;
  });
}

/**
 * DB-atomic phone + PIN redemption. Same row lock and single-success guarantee
 * as the link path. The public error remains INVALID_PHONE_PIN for a reused or
 * expired phone claim to avoid confirming which half of the credential was wrong.
 */
export async function redeemOwnerPhonePinAtomic(input: {
  businessId: string;
  phone: string;
  pin: string;
  ip?: string | null;
  userAgent?: string | null;
  actorUserId?: string | null;
  actorEmail?: string | null;
}) {
  if (!input.businessId || !input.phone || !input.pin) {
    return { ok: false as const, code: 'MISSING_INPUT', message: 'Business, phone and PIN are required.' };
  }
  return prisma.$transaction(async (tx) => {
    await lockBusiness(tx, input.businessId);
    const profile = await readProfile(tx, input.businessId);
    const claims: JsonObject[] = Array.isArray(profile.ownerClaims) ? profile.ownerClaims : [];
    const normalizedPhone = normalizePhone(input.phone ?? '');
    const active = claims.find((item) =>
      item.phone === normalizedPhone
      && item.pinHash
      && item.salt
      && !item.usedAt
      && new Date(item.expiresAt).getTime() > Date.now()
      && hashPin(input.pin, item.salt) === item.pinHash
    );
    if (!active) {
      // Keep the public error stable, but record why the attempt failed: a
      // used/expired phone claim is a different security signal from a wrong PIN.
      const matched = claims.find((item) =>
        item.phone === normalizedPhone
        && item.pinHash
        && item.salt
        && hashPin(input.pin, item.salt) === item.pinHash
      );
      const resultCode = !matched
        ? 'INVALID_PHONE_PIN'
        : matched.usedAt
          ? 'USED'
          : new Date(matched.expiresAt).getTime() < Date.now()
            ? 'EXPIRED'
            : 'INVALID_PHONE_PIN';
      await writeAudit(tx, {
        claimId: matched?.id ?? 'unknown',
        businessId: input.businessId,
        action: 'claim_phone_redeem_failed',
        resultCode,
        actorUserId: input.actorUserId ?? null,
        actorEmail: input.actorEmail ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
      });
      return { ok: false as const, code: 'INVALID_PHONE_PIN', message: 'Phone/PIN does not match an active claim.' };
    }
    const result = await redeemClaim(tx, active, input.businessId, { phone: input.phone, pin: input.pin });
    if (!result.ok) {
      await writeAudit(tx, {
        claimId: active.id,
        businessId: input.businessId,
        action: 'claim_phone_redeem_failed',
        resultCode: result.code,
        actorUserId: input.actorUserId ?? null,
        actorEmail: input.actorEmail ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
      });
      return result;
    }
    await writeProfile(tx, input.businessId, {
      ...profile,
      ownerClaims: claims.map((item) => (item.id === active.id ? { ...item, usedAt: new Date().toISOString() } : item)),
    });
    await writeAudit(tx, {
      claimId: active.id,
      businessId: input.businessId,
      action: 'claim_phone_redeemed',
      resultCode: 'OK',
      actorUserId: input.actorUserId ?? null,
      actorEmail: input.actorEmail ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    });
    return result;
  });
}

export function redeemOwnerClaim(input: { token: string; businessId: string; ip?: string | null; userAgent?: string | null }) {
  return redeemOwnerClaimAtomic(input);
}

export function redeemOwnerPhonePin(input: { businessId: string; phone: string; pin: string; ip?: string | null; userAgent?: string | null }) {
  return redeemOwnerPhonePinAtomic(input);
}