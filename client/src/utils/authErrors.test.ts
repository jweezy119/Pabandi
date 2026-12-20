import { describe, it, expect } from 'vitest';
import { GITHUB_CALLBACK_HINT, withAuthErrorHint } from './authErrors';

describe('withAuthErrorHint', () => {
  it('appends the GitHub callback hint for redirect_uri mismatches', () => {
    const message =
      'The redirect_uri MUST match the registered callback URL for this application.';
    expect(withAuthErrorHint(message)).toBe(`${message} ${GITHUB_CALLBACK_HINT}`);
  });

  it('leaves unrelated messages untouched', () => {
    expect(withAuthErrorHint('Invalid code')).toBe('Invalid code');
  });
});