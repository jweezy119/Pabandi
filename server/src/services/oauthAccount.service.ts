import crypto from 'crypto';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { encrypt, decrypt } from '../utils/encryption';

/**
 * Google OAuth2 for Gmail and Calendar, implemented with fetch so no SDK is
 * needed. Tokens are encrypted at rest with ENCRYPTION_KEY.
 */

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export type OAuthProvider = 'google_gmail' | 'google_calendar';

const SCOPES: Record<OAuthProvider, string> = {
  google_gmail: 'https://www.googleapis.com/auth/gmail.readonly openid email',
  google_calendar: 'https://www.googleapis.com/auth/calendar.readonly openid email',
};

function credentials() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '';
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '';
  if (!clientId || !clientSecret) throw new Error('Google OAuth credentials are not configured');
  return { clientId, clientSecret };
}

export function redirectUri(): string {
  return (
    process.env.GOOGLE_OAUTH_REDIRECT_URI ||
    `${process.env.API_PUBLIC_URL || process.env.APP_URL || process.env.FRONTEND_URL || 'https://pabandi.onrender.com'}/api/v1/channels/oauth/callback`
  );
}

function signState(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 10 * 60 * 1000 }))
    .toString('base64url');
  const secret = process.env.JWT_SECRET || process.env.CHANNEL_INGEST_SECRET || '';
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyState(state: string): { businessId: string; provider: OAuthProvider } {
  const [body, signature] = state.split('.');
  if (!body || !signature) throw new Error('Invalid OAuth state');
  const secret = process.env.JWT_SECRET || process.env.CHANNEL_INGEST_SECRET || '';
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Invalid OAuth state signature');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (!payload.businessId || !payload.provider || payload.exp < Date.now()) throw new Error('Expired OAuth state');
  return { businessId: String(payload.businessId), provider: payload.provider as OAuthProvider };
}

export function buildAuthUrl(businessId: string, provider: OAuthProvider): string {
  const { clientId } = credentials();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES[provider],
    state: signState({ businessId, provider }),
    access_type: 'offline',
    prompt: 'consent',
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function completeOAuth(
  businessId: string,
  provider: OAuthProvider,
  code: string,
): Promise<void> {
  const { clientId, clientSecret } = credentials();
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri(),
      grant_type: 'authorization_code',
    }),
  });
  if (!response.ok) throw new Error(`Token exchange failed (${response.status})`);
  const tokens = await response.json() as any;
  if (!tokens.access_token) throw new Error('Google did not return an access token');

  let email: string | null = null;
  try {
    const profile = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    }).then((r) => r.json() as Promise<{ email?: string }>);
    email = profile.email || null;
  } catch {
    // Email is cosmetic; sync still works without it.
  }

  await prisma.crmOAuthAccount.upsert({
    where: { businessId_provider: { businessId, provider } },
    create: {
      businessId,
      provider,
      email,
      accessToken: encrypt(String(tokens.access_token)),
      refreshToken: tokens.refresh_token ? encrypt(String(tokens.refresh_token)) : null,
      expiresAt: tokens.expires_in ? new Date(Date.now() + Number(tokens.expires_in) * 1000) : null,
      scope: tokens.scope ? String(tokens.scope) : null,
    },
    update: {
      email,
      accessToken: encrypt(String(tokens.access_token)),
      ...(tokens.refresh_token ? { refreshToken: encrypt(String(tokens.refresh_token)) } : {}),
      expiresAt: tokens.expires_in ? new Date(Date.now() + Number(tokens.expires_in) * 1000) : null,
      scope: tokens.scope ? String(tokens.scope) : null,
      enabled: true,
      lastError: null,
    },
  });
}

async function validAccessToken(accountId: string): Promise<string> {
  const account = await prisma.crmOAuthAccount.findUnique({ where: { id: accountId } });
  if (!account) throw new Error('OAuth account not found');
  if (account.expiresAt && account.expiresAt.getTime() > Date.now() + 60_000) {
    return decrypt(account.accessToken);
  }
  if (!account.refreshToken) throw new Error('OAuth access token expired and no refresh token is stored');
  const { clientId, clientSecret } = credentials();
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: decrypt(account.refreshToken),
      grant_type: 'refresh_token',
    }),
  });
  if (!response.ok) throw new Error(`Token refresh failed (${response.status})`);
  const tokens = await response.json() as any;
  await prisma.crmOAuthAccount.update({
    where: { id: accountId },
    data: {
      accessToken: encrypt(String(tokens.access_token)),
      expiresAt: tokens.expires_in ? new Date(Date.now() + Number(tokens.expires_in) * 1000) : null,
    },
  });
  return String(tokens.access_token);
}

export function publicAccount(account: any) {
  return {
    id: account.id,
    businessId: account.businessId,
    provider: account.provider,
    email: account.email,
    enabled: account.enabled,
    lastSyncAt: account.lastSyncAt,
    lastError: account.lastError,
  };
}

function headerValue(headers: Array<{ name: string; value: string }>, name: string): string {
  return headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
}

async function findClient(businessId: string, email: string) {
  if (!email) return null;
  return prisma.crmClient.findFirst({
    where: {
      email: { equals: email, mode: 'insensitive' },
      OR: [{ businessId }, { serviceBusinessId: businessId }],
    },
    select: { id: true },
  });
}

async function syncGmail(accountId: string, token: string): Promise<number> {
  const account = await prisma.crmOAuthAccount.findUnique({ where: { id: accountId } });
  if (!account) return 0;
  const q = account.lastSyncAt
    ? `after:${Math.floor(account.lastSyncAt.getTime() / 1000)}`
    : 'newer_than:7d';
  const list = await fetch(
    `${GMAIL_API}/messages?maxResults=50&q=${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!list.ok) throw new Error(`Gmail list failed (${list.status})`);
  const messages = (await list.json() as any).messages || [];
  let imported = 0;
  for (const item of messages) {
    if (await prisma.channelMessage.findFirst({
      where: { businessId: account.businessId, channel: 'EMAIL', externalId: String(item.id) },
      select: { id: true },
    })) continue;
    const detail = await fetch(`${GMAIL_API}/messages/${item.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => (r.ok ? r.json() as Promise<any> : null));
    if (!detail) continue;
    const headers = detail.payload?.headers || [];
    const from = headerValue(headers, 'From').replace(/<.*>/, '').trim();
    const subject = headerValue(headers, 'Subject') || '(no subject)';
    const matched = await findClient(account.businessId, from);
    await prisma.channelMessage.create({
      data: {
        businessId: account.businessId,
        customerId: matched?.id || from || item.id,
        channel: 'EMAIL',
        direction: 'INCOMING',
        content: `${subject}\n${detail.snippet || ''}`.slice(0, 4000),
        status: 'RECEIVED',
        externalId: String(item.id),
      },
    });
    if (matched) {
      await prisma.crmActivity.create({
        data: {
          serviceBusinessId: account.businessId,
          type: 'EMAIL',
          description: `${subject}: ${detail.snippet || ''}`.slice(0, 2000),
          clientId: matched.id,
        },
      });
    }
    imported += 1;
  }
  return imported;
}

async function syncGoogleCalendar(accountId: string, token: string): Promise<number> {
  const account = await prisma.crmOAuthAccount.findUnique({ where: { id: accountId } });
  if (!account) return 0;
  const timeMin = (account.lastSyncAt || new Date(Date.now() - 7 * 86400_000)).toISOString();
  const timeMax = new Date(Date.now() + 30 * 86400_000).toISOString();
  const url = `${CALENDAR_API}?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&maxResults=100&singleEvents=true`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Calendar sync failed (${response.status})`);
  const events = (await response.json() as any).items || [];
  let imported = 0;
  for (const event of events) {
    const externalId = String(event.id || '');
    if (await prisma.crmActivity.findFirst({
      where: { serviceBusinessId: account.businessId, type: 'MEETING', description: { contains: externalId } },
      select: { id: true },
    })) continue;
    const attendee = event.attendees?.[0]?.email || '';
    const matched = await findClient(account.businessId, attendee);
    const description = `${event.summary || 'Meeting'} (${externalId})`;
    await prisma.crmActivity.create({
      data: {
        serviceBusinessId: account.businessId,
        type: 'MEETING',
        description,
        clientId: matched?.id || null,
      },
    });
    const start = event.start?.dateTime || event.start?.date;
    if (start && !Number.isNaN(Date.parse(start))) {
      await prisma.crmTask.create({
        data: {
          title: event.summary || 'Meeting',
          serviceBusinessId: account.businessId,
          status: 'TODO',
          priority: 'MEDIUM',
          dueDate: new Date(start),
          clientId: matched?.id || null,
        },
      }).catch(() => undefined);
    }
    imported += 1;
  }
  return imported;
}

export async function syncOAuthAccount(accountId: string): Promise<void> {
  const account = await prisma.crmOAuthAccount.findUnique({ where: { id: accountId } });
  if (!account || !account.enabled) return;
  try {
    const token = await validAccessToken(accountId);
    const imported = account.provider === 'google_gmail'
      ? await syncGmail(accountId, token)
      : account.provider === 'google_calendar'
        ? await syncGoogleCalendar(accountId, token)
        : 0;
    await prisma.crmOAuthAccount.update({
      where: { id: accountId },
      data: { lastSyncAt: new Date(), lastError: null },
    });
    logger.info(`[OAuthSync] ${account.provider}: imported ${imported} items`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`[OAuthSync] ${account.provider} failed: ${message}`);
    await prisma.crmOAuthAccount.update({ where: { id: accountId }, data: { lastError: message } }).catch(() => undefined);
  }
}

export async function syncAllOAuthAccounts(): Promise<void> {
  const accounts = await prisma.crmOAuthAccount.findMany({ where: { enabled: true }, select: { id: true } });
  for (const account of accounts) await syncOAuthAccount(account.id);
}
