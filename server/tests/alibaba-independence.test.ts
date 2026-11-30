import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = (rel: string) => resolve(__dirname, '../..', rel);
const src = (rel: string) => readFileSync(root(rel), 'utf8');

const walk = (dir: string, exts: RegExp): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) return walk(full, exts);
    return exts.test(entry.name) ? [full] : [];
  });

/** The database stays on Aliyun RDS for this billing period; everything else
 *  (AI providers, vision fallback, UI copy) must be vendor-neutral. */
describe('Alibaba/Aliyun independence outside the paid database', () => {
  it('has no DashScope provider in the AI router, status endpoint or model list', () => {
    for (const file of [
      'server/src/services/ai/aiProvider.router.ts',
      'server/src/services/ai.nlp.service.ts',
      'server/src/routes/ai.routes.ts',
      'server/src/app.ts',
      'server/.env.example',
      'docs/RENDER_ENV_AND_ENCRYPTION.md',
    ]) {
      const text = src(file);
      expect(text.toLowerCase(), `${file} must not reference DashScope`).not.toMatch(/dashscope|qwen|aliyuncs/);
    }
  });

  it('tries every configured vision provider without cross-vendor gating', () => {
    const verifier = src('server/src/services/ai.payment.verifier.service.ts');
    expect(verifier).not.toMatch(/dashscope|qwen|aliyuncs/i);
    expect(verifier).toMatch(/nvidiaKey/);
    expect(verifier).toMatch(/geminiKey/);
    expect(verifier).toMatch(/for \(const provider of providers\)/);
  });

  it('no longer ships the dead Qwen screenshot rail', () => {
    expect(existsSync(root('server/src/services/rails/qwen.rail.ts'))).toBe(false);
    expect(src('server/src/services/offramp.service.ts')).not.toMatch(/qwen/i);
  });

  it('has no Alibaba/Qwen copy in the client source or served bundle', () => {
    const offenders = [
      ...walk(root('client/src'), /\.(ts|tsx|html|css)$/),
      ...walk(root('server/src/public/app'), /\.(js|html)$/),
    ].filter((file) => /alibaba|qwen|accio|aliyun/i.test(readFileSync(file, 'utf8')));
    expect(offenders.map((file) => file.replace(root(''), ''))).toEqual([]);
  });
});
