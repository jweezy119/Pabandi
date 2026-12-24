import { describe, expect, it } from 'vitest';
import { authorize } from '../src/middleware/auth.middleware';

function run(role: string | undefined) {
  const req: any = { user: role ? { role } : undefined };
  let statusCode = 0;
  let body: any = null;
  let nextCalled = false;
  let nextError: any = undefined;

  const res: any = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      body = payload;
      return this;
    },
  };

  authorize('OPERATOR', 'ADMIN')(req, res, (err: any) => {
    nextCalled = true;
    nextError = err;
  });

  return { statusCode, body, nextCalled, nextError };
}

describe('reviewer role gating', () => {
  it('rejects a business owner with 403', () => {
    const result = run('BUSINESS_OWNER');
    expect(result.nextCalled).toBe(true);
    expect(result.nextError.statusCode).toBe(403);
  });

  it('rejects a customer with 403', () => {
    const result = run('CUSTOMER');
    expect(result.nextError.statusCode).toBe(403);
  });

  it('allows an operator', () => {
    const result = run('OPERATOR');
    expect(result.nextCalled).toBe(true);
    expect(result.nextError).toBeUndefined();
    expect(result.statusCode).toBe(0);
  });

  it('allows an admin', () => {
    const result = run('ADMIN');
    expect(result.nextCalled).toBe(true);
    expect(result.nextError).toBeUndefined();
  });

  it('rejects anonymous requests with 401 before the role check', () => {
    const result = run(undefined);
    expect(result.nextError.statusCode).toBe(401);
  });
});