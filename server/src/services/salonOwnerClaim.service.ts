import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../utils/database';

const CLAIM_TTL_MS = 20 * 60 * 1000;
const ACCESS_TTL = process.env.JWT_EXPIRES_IN || '7d';
const REFRESH_TTL = process.env.JWT_REFRESH_EXPIRES_IN || '30d';
const JWT_SECRET = process.env.JWT_SECRET || 'pabandi-dev-owner-claim-secret';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || JWT_SECRET;

type JsonObject = Record<string, any>;

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

const claimLocks = new Map<string, Promise<unknown>>();

function withClaimLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = claimLocks.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  claimLocks.set(key, run.catch(() => undefined));
  return run;
}

const hashPin = (pin: string, salt: string) =>
  crypto.scryptSync(pin, salt, 32).toString('hex');

const normalizePhone = (value: string) => String(value ?? '').replace(/\D/g, '');

async function readProfile(businessId: string): Promise<JsonObject> {
  const settings = await prisma.businessSettings.findUnique({ where: { businessId } });
  const custom = (settings?.customFields ?? {}) as JsonObject;
  const salon = custom.SalonProfile && typeof custom.SalonProfile === 'object'
    ? (custom.SalonProfile as JsonObject)
    : {};
  return salon;
}

async function writeProfile(businessId: string, profile: JsonObject): Promise<void> {
  const settings = await prisma.businessSettings.findUnique({ where: { businessId } });
  const custom = (settings?.customFields ?? {}) as JsonObject;
  const saved = await prisma.businessSettings.upsert({
    where: { businessId },
    create: { businessId, customFields: { ...custom, SalonProfile: profile } },
    update: { customFields: { ...custom, SalonProfile: profile } },
  });
  void saved;
}

function appendAudit(profile: JsonObject, entry: JsonObject): JsonObject {
  const audit = Array.isArray(profile.ownerClaimAudit) ? profile.ownerClaimAudit : [];
  return { ...profile, ownerClaimAudit: [...audit.slice(-49), { at: new Date().toISOString(), ...entry }] };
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
  phone?: string;
  pin?: string;
}) {
  const profile = await readProfile(input.businessId);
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
    audit: [{ at: new Date().toISOString(), action: 'created' }],
  };
  const nextProfile = appendAudit(
    { ...profile, ownerClaims: [...claims.slice(-19), claim] },
    { action: 'claim_created', claimId: claim.id, hasPhone: Boolean(normalizedPhone) },
  );
  await writeProfile(input.businessId, nextProfile);
  return {
    token,
    pin: normalizedPhone && pin ? pin : undefined,
    claim: {
      id: claim.id,
      expiresAt: claim.expiresAt,
      phoneOnly: Boolean(normalizedPhone && pin),
    },
  };
}

async function redeemClaim(claim: JsonObject, businessId: string, input: { token?: string; phone?: string; pin?: string }) {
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
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { ownerId: true },
  });
  if (!business?.ownerId) {
    return { ok: false as const, code: 'NO_OWNER', message: 'No owner account is linked to this business.' };
  }
  const user = await prisma.user.findUnique({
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

export function redeemOwnerClaim(input: { token: string; businessId: string }) {
  return withClaimLock(`claim:${sha256(input.token)}`, () => redeemOwnerClaimInner(input));
}

async function redeemOwnerClaimInner(input: { token: string; businessId: string }) {
  if (!input.token || !input.businessId) {
    return { ok: false as const, code: 'MISSING_INPUT', message: 'This claim link is incomplete. Ask the owner to resend it.' };
  }
  const profile = await readProfile(input.businessId);
  const claims: JsonObject[] = Array.isArray(profile.ownerClaims) ? profile.ownerClaims : [];
  const claim = claims.find((item) => item.tokenHash === sha256(input.token));
  if (!claim) {
    return { ok: false as const, code: 'NOT_FOUND', message: 'This claim link is not valid.' };
  }
  const result = await redeemClaim(claim, input.businessId, { token: input.token });
  if (!result.ok) {
    const nextProfile = appendAudit(profile, {
      action: 'claim_redeem_failed',
      claimId: claim.id,
      code: result.code,
      businessId: input.businessId,
    });
    await writeProfile(input.businessId, nextProfile);
    return result;
  }
  const nextProfile = appendAudit(
    { ...profile, ownerClaims: claims.map((item) => (item.id === claim.id ? { ...item, usedAt: new Date().toISOString() } : item)) },
    { action: 'claim_redeemed', claimId: claim.id, businessId: input.businessId, via: 'link' },
  );
  await writeProfile(input.businessId, nextProfile);
  return result;
}

export function redeemOwnerPhonePin(input: { businessId: string; phone: string; pin: string }) {
  return withClaimLock(`phone:${input.businessId}:${normalizePhone(input.phone)}`, () => redeemOwnerPhonePinInner(input));
}

async function redeemOwnerPhonePinInner(input: { businessId: string; phone: string; pin: string }) {
  if (!input.businessId || !input.phone || !input.pin) {
    return { ok: false as const, code: 'MISSING_INPUT', message: 'Business, phone and PIN are required.' };
  }
  const profile = await readProfile(input.businessId);
  const claims: JsonObject[] = Array.isArray(profile.ownerClaims) ? profile.ownerClaims : [];
  const normalizedPhone = normalizePhone(input.phone ?? '');
  const claim = claims.find((item) =>
    item.phone === normalizedPhone
    && item.pinHash
    && item.salt
    && !item.usedAt
    && new Date(item.expiresAt).getTime() > Date.now()
    && hashPin(input.pin, item.salt) === item.pinHash
  );
  if (!claim) {
    return { ok: false as const, code: 'INVALID_PHONE_PIN', message: 'Phone/PIN does not match an active claim.' };
  }
  const result = await redeemClaim(claim, input.businessId, { phone: input.phone, pin: input.pin });
  if (!result.ok) {
    const nextProfile = appendAudit(profile, {
      action: 'claim_phone_redeem_failed',
      claimId: claim.id,
      code: result.code,
      businessId: input.businessId,
    });
    await writeProfile(input.businessId, nextProfile);
    return result;
  }
  const nextProfile = appendAudit(
    { ...profile, ownerClaims: claims.map((item) => (item.id === claim.id ? { ...item, usedAt: new Date().toISOString() } : item)) },
    { action: 'claim_phone_redeemed', claimId: claim.id, businessId: input.businessId, via: 'phone_pin' },
  );
  await writeProfile(input.businessId, nextProfile);
  return result;
}