import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (rel: string) => readFileSync(resolve(__dirname, '../src', rel), 'utf8');

describe('customer settlement projection', () => {
  it('joins the authoritative escrow state into my-bookings', () => {
    const routes = src('routes/booking.routes.ts');
    const handler = routes.slice(
      routes.indexOf("router.get('/my-bookings'"),
      routes.indexOf('// ── Business-owner booking management'),
    );
    expect(handler).toMatch(/universalEscrow\.findMany/);
    expect(handler).toMatch(/`booking:\$\{booking\.id\}`/);
    expect(handler).toMatch(/evidence: \(escrow\.metadata as any\)\?\.evidence/);
    expect(handler).toMatch(/status: escrow\.status/);
  });

  it('maps every authoritative escrow status', () => {
    const rules = src('services/booking-escrow.rules.ts');
    for (const status of ['draft', 'funded', 'conditions_met', 'released', 'refunded', 'disputed']) {
      expect(rules, `escrow status ${status}`).toContain(`'${status}'`);
    }
    const stages = readFileSync(resolve(__dirname, '../../client/src/config/settlementStages.ts'), 'utf8');
    for (const status of ['draft', 'funded', 'conditions_met', 'released', 'refunded', 'disputed']) {
      expect(stages, `client copy for ${status}`).toContain(`'${status}'`);
    }
  });
});
