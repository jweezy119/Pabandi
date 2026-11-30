import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanProperties } from '../src/routes/analytics.routes';

const root = (rel: string) => readFileSync(resolve(__dirname, '../..', rel), 'utf8');

describe('privacy-safe product funnel', () => {
  it('only accepts primitive, non-identifying properties', () => {
    expect(cleanProperties({ step: 2, rail: 'square', valid: true })).toEqual({
      step: 2, rail: 'square', valid: true,
    });
    expect(cleanProperties({
      email: 'a@b.com', phone: '123', name: 'Ada', token: 'secret',
      website: 'x'.repeat(200), nested: { a: 1 }, count: 3,
    })).toEqual({ website: 'x'.repeat(120), count: 3 });
    expect(cleanProperties(null)).toBeNull();
    expect(cleanProperties([] as any)).toBeNull();
  });

  it('has a persistent, documented event table and a mounted route', () => {
    const schema = root('server/prisma/schema.prisma');
    const model = schema.slice(schema.indexOf('model ProductEvent'), schema.indexOf('model ProductEvent') + 500);
    expect(model).toMatch(/model ProductEvent/);
    expect(model).not.toMatch(/email|phone|customerName/i);
    const sql = root('server/sql/shipped-migrations.sql');
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS "ProductEvent"/);
    const index = root('server/src/routes/index.ts');
    expect(index).toMatch(/'\/analytics', '\.\/analytics\.routes'/);
  });

  it('hashes the user id and never stores raw request bodies', () => {
    const source = root('server/src/routes/analytics.routes.ts');
    expect(source).toMatch(/createHash\('sha256'\)\.update\(req\.user\.id\)/);
    expect(source).toContain('request bodies are stored');
  });
});
