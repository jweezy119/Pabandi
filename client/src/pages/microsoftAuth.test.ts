import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');

describe('Microsoft sign-in UI', () => {
  it('hides the button until the API reports Entra is configured', () => {
    for (const file of ['LoginPage.tsx', 'AuthPage.tsx']) {
      const source = read(file);
      expect(source, file).toMatch(/auth\/social\/microsoft\/config/);
      expect(source, file).toMatch(/microsoftEnabled/);
      expect(source, file).toMatch(/Continue with Microsoft|name: 'Microsoft'/);
      expect(source, file).not.toMatch(/VITE_MICROSOFT/);
    }
  });

  it('hands the callback off to the existing token consumer', () => {
    const login = read('LoginPage.tsx');
    const auth = read('AuthPage.tsx');
    expect(login).toMatch(/auth\/social\/microsoft\?/);
    expect(auth).toMatch(/auth\/social\/microsoft\?/);
    expect(login).toMatch(/origin: window\.location\.origin/);
    expect(auth).toMatch(/origin: window\.location\.origin/);
  });
});
