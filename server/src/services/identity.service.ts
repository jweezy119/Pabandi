import { prisma } from '../utils/database';
import crypto from 'crypto';

export function withActiveBusiness<T extends Record<string, any> | null>(user: T): T & { business?: any } {
  if (!user) return user as any;
  const list: any[] = Array.isArray((user as any).businesses) ? (user as any).businesses : [];
  const active =
    ((user as any).activeBusinessId && list.find((b) => b.id === (user as any).activeBusinessId)) ||
    (user as any).business ||
    list[0] ||
    null;
  return Object.assign(user, { business: active });
}

export async function findOrCreateUser({
  provider,
  providerId,
  email,
  metadata,
}: {
  provider: string;
  providerId: string;
  email?: string;
  metadata?: any;
}) {
  // 1. Try provider column match
  let existingUser: any = null;
  if (provider === 'github') {
    existingUser = await prisma.user.findFirst({ where: { githubId: providerId }, include: { businesses: true } });
  } else if (provider === 'telegram') {
    existingUser = await prisma.user.findFirst({ where: { telegramId: providerId }, include: { businesses: true } });
  } else if (provider === 'google') {
    existingUser = await prisma.user.findFirst({ where: { googleId: providerId }, include: { businesses: true } });
  }

  if (existingUser) return withActiveBusiness(existingUser);

  // 2. Try email match
  if (email) {
    existingUser = await prisma.user.findUnique({
      where: { email },
      include: { businesses: true },
    });
    if (existingUser) {
      if (provider === 'github' || provider === 'telegram') {
        existingUser = await prisma.user.update({
          where: { id: existingUser.id },
          data: {
            ...(provider === 'github' && { githubId: providerId }),
            ...(provider === 'telegram' && { telegramId: providerId }),
          },
          include: { businesses: true },
        });
      }
      return withActiveBusiness(existingUser);
    }
  }

  // 3. Create new user
  const displayName: string =
    (metadata?.name as string) ||
    (metadata?.displayName as string) ||
    (metadata?.first_name ? `${metadata.first_name}${metadata.last_name ? ' ' + metadata.last_name : ''}` : '') ||
    (email ? email.split('@')[0] : `${provider}_${providerId}`);
  const [givenName, ...rest] = displayName.trim().split(/\s+/);

  const isGithub = provider === 'github';
  const isTelegram = provider === 'telegram';

  const newUser = await prisma.user.create({
    data: {
      email: email ?? `${provider}_${providerId}@pabandi.local`,
      passwordHash: crypto.randomBytes(32).toString('hex'),
      firstName: givenName || displayName || 'Member',
      lastName: rest.length ? rest.join(' ') : 'Member',
      trustScore: 70.0,
      disputeRate: 0.0,
      profilePictureUrl: metadata?.photo_url || metadata?.avatarUrl || null,
      ...(isGithub && { githubId: providerId }),
      ...(isTelegram && {
        telegramId: providerId,
        ...(metadata?.username && { username: metadata.username.toLowerCase() }),
      }),
    },
    include: { businesses: true },
  });

  return withActiveBusiness(newUser);
}

export function getActiveBusinessId(user: any): string | null {
  if (user?.activeBusinessId) {
    if (!Array.isArray(user?.businesses) || user.businesses.some((b: any) => b.id === user.activeBusinessId)) {
      return user.activeBusinessId;
    }
  }
  if (user?.business?.id) return user.business.id;
  if (Array.isArray(user?.businesses) && user.businesses[0]?.id) return user.businesses[0].id;
  if (user?.businessId) return user.businessId;
  return null;
}
