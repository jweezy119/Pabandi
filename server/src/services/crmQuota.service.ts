import { prisma } from '../utils/database';
import { CustomError } from '../middleware/errorHandler';

export const FREE_TIER_LIMITS = {
  clients: 50,
  invoicesPerMonth: 25,
  customObjects: 3,
} as const;

export type CrmQuotaResource = 'clients' | 'invoices' | 'custom_objects';

const PAID_TIERS = new Set(['STARTER', 'PRO', 'BUSINESS', 'ENTERPRISE']);
const INACTIVE_STATUSES = new Set(['CANCELLED', 'CANCELED', 'EXPIRED', 'INACTIVE']);

const UPGRADE_URL = 'https://pabandi.com/contact/settings/subscription';

const scope = (businessId: string) => ({
  OR: [{ businessId }, { serviceBusinessId: businessId }],
});

/**
 * Enforces Contact OS Free-tier creation quotas with HTTP 402 Payment Required.
 * Paid MerchantSubscription tiers (STARTER, PRO, BUSINESS, ENTERPRISE) with an
 * active/trialing subscription have unlimited creation capacity.
 */
export async function assertCrmQuota(businessId: string, resource: CrmQuotaResource): Promise<void> {
  if (!businessId) return;

  const findSub = prisma.merchantSubscription?.findUnique;
  if (typeof findSub === 'function') {
    const subscription = await prisma.merchantSubscription.findUnique({
      where: { businessId },
      select: { tier: true, status: true },
    });
    const tier = String(subscription?.tier ?? 'free').toUpperCase();
    const status = String(subscription?.status ?? 'inactive').toUpperCase();
    if (PAID_TIERS.has(tier) && !INACTIVE_STATUSES.has(status)) {
      return;
    }
  }

  if (resource === 'clients') {
    if (typeof prisma.crmClient?.count !== 'function') return;
    const count = await prisma.crmClient.count({ where: scope(businessId) });
    if (count >= FREE_TIER_LIMITS.clients) {
      throw new CustomError(
        `Free plan limit reached (${FREE_TIER_LIMITS.clients} clients). Upgrade at ${UPGRADE_URL} to add unlimited clients.`,
        402,
      );
    }
    return;
  }

  if (resource === 'invoices') {
    if (typeof prisma.invoice?.count !== 'function') return;
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const count = await prisma.invoice.count({
      where: { businessId, createdAt: { gte: monthStart } },
    });
    if (count >= FREE_TIER_LIMITS.invoicesPerMonth) {
      throw new CustomError(
        `Free plan limit reached (${FREE_TIER_LIMITS.invoicesPerMonth} invoices/month). Upgrade at ${UPGRADE_URL} to send unlimited invoices.`,
        402,
      );
    }
    return;
  }

  if (resource === 'custom_objects') {
    if (typeof prisma.crmObjectDefinition?.count !== 'function') return;
    const count = await prisma.crmObjectDefinition.count({ where: scope(businessId) });
    if (count >= FREE_TIER_LIMITS.customObjects) {
      throw new CustomError(
        `Free plan limit reached (${FREE_TIER_LIMITS.customObjects} custom CRM objects). Upgrade at ${UPGRADE_URL} to build unlimited custom objects.`,
        402,
      );
    }
  }
}
