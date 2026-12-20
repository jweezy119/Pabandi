// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockNavigate = vi.fn();
const mockSetAuth = vi.fn();
const mockLoginWithWallet = vi.fn();
const mockRequestVerificationCode = vi.fn();
const mockVerifyLoginCode = vi.fn();
const mockTelegramAuth = vi.fn();
const mockGetWalletNonce = vi.fn();
const mockSignMessageWithPhantom = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@privy-io/react-auth', () => ({
  usePrivy: () => ({
    login: vi.fn(),
    authenticated: false,
    user: null,
    getAccessToken: vi.fn(),
  }),
}));

vi.mock('../store/authStore', () => {
  const state = {
    user: null,
    isAuthenticated: false,
    setAuth: (...args: any[]) => mockSetAuth(...args),
    loginWithWallet: (...args: any[]) => mockLoginWithWallet(...args),
  };
  const useAuthStore = (selector?: any) => (selector ? selector(state) : state);
  (useAuthStore as any).getState = () => state;
  return { useAuthStore };
});

vi.mock('../services/api', () => ({
  API_HOST: 'http://localhost:5000',
  authService: {
    requestVerificationCode: (...args: any[]) => mockRequestVerificationCode(...args),
    verifyLoginCode: (...args: any[]) => mockVerifyLoginCode(...args),
    telegramAuth: (...args: any[]) => mockTelegramAuth(...args),
    getWalletNonce: (...args: any[]) => mockGetWalletNonce(...args),
    privyAuth: vi.fn(),
  },
}));

vi.mock('../utils/web3', () => ({
  signMessageWithPhantom: (...args: any[]) => mockSignMessageWithPhantom(...args),
}));

import LoginPage, { formatAuthError, telegramAuthResult } from './LoginPage';

describe('formatAuthError', () => {
  it('returns a friendly outage message for HTTP 503 HTML responses and network errors', () => {
    expect(formatAuthError({ response: { status: 503, data: '<html>Service Suspended</html>' } }, 'fallback')).toBe(
      'Authentication service is temporarily unavailable. Please try again in a moment.'
    );
    expect(formatAuthError({ code: 'ERR_NETWORK', message: 'Network Error' }, 'fallback')).toBe(
      'Authentication service is temporarily unavailable. Please try again in a moment.'
    );
  });

  it('preserves explicit JSON error messages from the API', () => {
    expect(formatAuthError({ response: { status: 401, data: { message: 'Invalid code' } } }, 'fallback')).toBe(
      'Invalid code'
    );
  });
});

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ data: { enabled: false } }),
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    delete (window as any).solana;
  });

  it('shows service-unavailable message and stays on email step when request-code returns 503', async () => {
    mockRequestVerificationCode.mockRejectedValueOnce({
      response: { status: 503, data: '<html>Service Suspended</html>' },
      message: 'Request failed with status code 503',
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/Your Email Address/i);
    fireEvent.change(emailInput, { target: { value: 'alice@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Magic Code/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText(/Authentication service is temporarily unavailable/i).length
      ).toBeGreaterThan(0);
    });

    // Must NOT have switched to the 6-digit code entry input
    expect(screen.queryByLabelText(/6-Digit Verification Code/i)).toBeNull();
  });

  it('handles Telegram OAuth popup postMessage auth_result', async () => {
    mockTelegramAuth.mockResolvedValueOnce({
      data: {
        data: {
          user: { id: 'u-tg', email: 'tg@example.com', profileType: 'CLIENT' },
          token: 'jwt-tg',
          refreshToken: 'ref-tg',
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    const tgPayload = { id: 123456, first_name: 'Alice', hash: 'abc123' };
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://oauth.telegram.org',
        data: JSON.stringify({ event: 'auth_result', result: tgPayload }),
      })
    );

    await waitFor(() => {
      expect(mockTelegramAuth).toHaveBeenCalledWith({ authData: tgPayload });
      expect(mockSetAuth).toHaveBeenCalledWith(
        { id: 'u-tg', email: 'tg@example.com', profileType: 'CLIENT' },
        'jwt-tg',
        'ref-tg'
      );
    });
  });

  it('falls back to the Telegram OAuth URL when the popup is blocked', () => {
    const redirect = vi.fn();
    const authUrl = 'https://oauth.telegram.org/auth?bot_id=1';

    expect(telegramAuthResult(null, authUrl, redirect)).toBe('redirect');
    expect(redirect).toHaveBeenCalledWith(authUrl);
  });

  it('keeps the Telegram popup when it opens', () => {
    const redirect = vi.fn();
    const authUrl = 'https://oauth.telegram.org/auth?bot_id=1';

    expect(telegramAuthResult({ closed: false } as Window, authUrl, redirect)).toBe('popup');
    expect(redirect).not.toHaveBeenCalled();
  });

  it('shows the GitHub callback hint on a redirect_uri mismatch', () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/login?error=github&message=' +
            encodeURIComponent(
              'The redirect_uri MUST match the registered callback URL for this application.'
            ),
        ]}
      >
        <LoginPage />
      </MemoryRouter>
    );

    expect(
      screen.getAllByText(/update the callback URL to https:\/\/api\.pabandi\.com/i).length
    ).toBeGreaterThan(0);
  });

  it('requests a server nonce before signing in direct Phantom wallet fallback', async () => {
    vi.stubEnv('VITE_PRIVY_APP_ID', '');
    const fakeAddress = '5AR6fsezB8NTYQWwP1DxysuKPZAEY12yeVt22hL6FvdG';
    (window as any).solana = {
      isPhantom: true,
      connect: vi.fn().mockResolvedValue({ publicKey: { toString: () => fakeAddress } }),
    };
    mockGetWalletNonce.mockResolvedValueOnce({ data: { data: { nonce: '1700000000_xyz' } } });
    mockSignMessageWithPhantom.mockResolvedValueOnce({ address: fakeAddress, signature: 'sig-base58' });
    mockLoginWithWallet.mockResolvedValueOnce(undefined);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Connect Wallet/i }));

    await waitFor(() => {
      expect(mockGetWalletNonce).toHaveBeenCalledWith(fakeAddress);
      expect(mockSignMessageWithPhantom).toHaveBeenCalledWith(
        expect.stringContaining('Nonce:\n1700000000_xyz')
      );
      expect(mockLoginWithWallet).toHaveBeenCalledWith(fakeAddress, 'sig-base58');
    });
  });
});
