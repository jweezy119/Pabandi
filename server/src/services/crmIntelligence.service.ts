import { prisma } from '../utils/database';
import { collectClientSignals, explainScore, getClientStage } from './trust-core.service';

/**
 * Client intelligence built from real persisted signals. Previously the CRM
 * endpoints were stubs returning `{ summary: null, signals: [] }` while the
 * scoring math already existed in trust-core — this is the adapter.
 */
export async function getClientIntelligence(clientId: string, businessId: string) {
  const client = await prisma.crmClient.findFirst({
    where: { id: clientId, OR: [{ businessId }, { serviceBusinessId: businessId }] },
    select: {
      id: true, name: true, company: true, status: true, stage: true,
      reliabilityScore: true, totalJobs: true, totalSpent: true, lastJobAt: true,
      phone: true, createdAt: true,
    },
  });
  if (!client) return null;

  const [{ signals }, jobs, invoices, activities, deals] = await Promise.all([
    collectClientSignals(clientId),
    prisma.booking.findMany({
      where: { clientId },
      select: { status: true, escrowStatus: true, slotStart: true },
      orderBy: { slotStart: 'desc' },
      take: 50,
    }),
    prisma.invoice.findMany({
      where: { clientId },
      select: { status: true, subtotal: true, dateDue: true },
      orderBy: { dateDue: 'desc' },
      take: 20,
    }),
    prisma.crmActivity.findMany({
      where: { AND: [{ OR: [{ businessId }, { serviceBusinessId: businessId }] }, { clientId }] },
      select: { type: true, description: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    prisma.crmDeal.findMany({
      where: { AND: [{ OR: [{ businessId }, { serviceBusinessId: businessId }] }, { clientId }] },
      select: { title: true, value: true, stage: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  const score = Number(client.reliabilityScore || 0);
  const stage = getClientStage(client, jobs);
  const outstanding = invoices.filter((invoice) => !['PAID', 'VOID'].includes(invoice.status));
  const factors = signals ? explainScore(signals) : [];

  const recommendations: string[] = [];
  if (stage === 'at_risk') recommendations.push('Require an escrow deposit before scheduling further work.');
  if (outstanding.length > 0) recommendations.push(`Follow up on ${outstanding.length} unpaid invoice(s).`);
  if (score >= 80) recommendations.push('Eligible for reduced deposit terms and priority scheduling.');
  if (deals.some((deal) => deal.stage === 'PROPOSAL' || deal.stage === 'NEGOTIATION')) {
    recommendations.push('An active proposal is waiting — send a reminder this week.');
  }
  if (recommendations.length === 0) recommendations.push('Maintain regular contact; no immediate risk signals.');

  return {
    clientId,
    score,
    stage,
    summary: {
      name: client.name,
      company: client.company,
      status: client.status,
      totalJobs: client.totalJobs,
      lifetimeValue: Number(client.totalSpent || 0),
      lastJobAt: client.lastJobAt,
    },
    signals: factors,
    recommendations,
    recent: { jobs: jobs.slice(0, 5), invoices: invoices.slice(0, 5), activities, deals },
  };
}

/** Deposit/terms guidance derived from the canonical 0–100 reliability score. */
export async function recommendTerms(clientId: string, businessId: string) {
  const client = await prisma.crmClient.findFirst({
    where: { id: clientId, OR: [{ businessId }, { serviceBusinessId: businessId }] },
    select: { id: true, reliabilityScore: true },
  });
  if (!client) return null;
  const score = Number(client.reliabilityScore || 0);

  let depositPercent = 100;
  let feeBps = 250;
  let label = 'Standard terms';
  if (score >= 95) { depositPercent = 10; feeBps = 30; label = 'Platinum — minimal deposit'; }
  else if (score >= 80) { depositPercent = 25; feeBps = 80; label = 'Gold — reduced deposit'; }
  else if (score >= 50) { depositPercent = 100; feeBps = 150; label = 'Standard'; }
  else { label = 'New / elevated risk — full deposit'; }

  return {
    clientId,
    score,
    terms: {
      label,
      depositPercent,
      platformFeeBps: feeBps,
      dueDays: score >= 80 ? 14 : 7,
    },
    reason: `Derived from reliability score ${score}/100 (canonical single writer: trust-core).`,
  };
}
