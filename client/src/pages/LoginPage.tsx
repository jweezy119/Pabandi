import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Mail, ArrowRight, ShieldCheck, Terminal, AlertCircle, Loader2, KeyRound } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { authService, API_HOST } from '../services/api';
import { withAuthErrorHint } from '../utils/authErrors';
import { signMessageWithPhantom } from '../utils/web3';
import { needsOnboarding, safeInternalPath } from '../utils/accountMode';
import { usePrivy } from '@privy-io/react-auth';
import { hasLoggedOutFlag } from '../store/authStore';
import '../styles/pbn-tokens.css';
import '../styles/login-light.css';

const GitHubIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);

const TelegramIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path
      fill="#2AABEE"
      d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z"
    />
  </svg>
);

const MicrosoftIcon = () => (
  <svg width="20" height="20" viewBox="0 0 23 23" aria-hidden="true">
    <rect x="1" y="1" width="10" height="10" fill="#F25022" />
    <rect x="12" y="1" width="10" height="10" fill="#7FBA00" />
    <rect x="1" y="12" width="10" height="10" fill="#00A4EF" />
    <rect x="12" y="12" width="10" height="10" fill="#FFB900" />
  </svg>
);

const WalletIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
    <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
    <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
  </svg>
);

const SERVICE_UNAVAILABLE_MSG =
  'Authentication service is temporarily unavailable. Please try again in a moment.';

// The production bot. Override with VITE_TELEGRAM_BOT_ID if you deploy against
// a different bot; the OAuth popup requires the numeric bot ID.
const TELEGRAM_BOT_ID =
  (import.meta.env.VITE_TELEGRAM_BOT_ID as string) || '9037959556';

export function formatAuthError(err: any, fallback: string): string {
  const status = err?.response?.status;
  if (
    err?.code === 'ERR_NETWORK' ||
    err?.message === 'Network Error' ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    const serverMsg = typeof err?.response?.data?.message === 'string' ? err.response.data.message : '';
    if (serverMsg && status === 503) {
      return serverMsg;
    }
    return SERVICE_UNAVAILABLE_MSG;
  }
  return err?.response?.data?.message || err?.message || fallback;
}

function parseTelegramAuthHash(hash: string): any | null {
  if (!hash || !hash.includes('tgAuthResult=')) return null;
  try {
    const match = hash.match(/tgAuthResult=([^&]+)/);
    if (!match?.[1]) return null;
    const raw = decodeURIComponent(match[1]);
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(b64);
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

// Decide whether to use the Telegram OAuth popup or continue in this tab.
// Popup blockers are common; the old t.me fallback only opened a chat and
// never authenticated the user. The OAuth page returns #tgAuthResult to this
// page, which the effect above handles.
export function telegramAuthResult(
  popup: Window | null,
  authUrl: string,
  redirect: (url: string) => void
): 'popup' | 'redirect' {
  if (popup && !popup.closed) return 'popup';
  redirect(authUrl);
  return 'redirect';
}

// Inner helper that uses Privy if configured
function PrivyButtonInner({ onAuthenticated, onError, loading, setLoading }: {
  onAuthenticated: (user: any, token: string, refreshToken?: string) => void;
  onError: (msg: string) => void;
  loading: boolean;
  setLoading: (val: boolean) => void;
}) {
  const { login, authenticated, user, getAccessToken } = usePrivy();
  const syncingRef = React.useRef(false);

  // Automatically exchange Privy token with Pabandi backend when Privy completes auth
  React.useEffect(() => {
    let mounted = true;

    async function handlePrivySession() {
      if (!authenticated || !user || syncingRef.current) return;
      syncingRef.current = true;
      try {
        setLoading(true);
        const privyToken = await getAccessToken();
        if (!privyToken) {
          throw new Error('Could not retrieve Privy authentication token');
        }
        const res = await authService.privyAuth(privyToken);
        const { user: authedUser, token, refreshToken } = res.data.data;
        if (mounted) {
          onAuthenticated(authedUser, token, refreshToken);
        }
      } catch (err: any) {
        syncingRef.current = false;
        if (mounted) {
          onError(formatAuthError(err, 'Privy wallet authentication failed'));
          setLoading(false);
        }
      }
    }

    if (authenticated && user) {
      handlePrivySession();
    }

    return () => { mounted = false; };
  }, [authenticated, user]);

  const handlePrivyClick = async () => {
    try {
      setLoading(true);
      onError('');
      if (authenticated && user) {
        const privyToken = await getAccessToken();
        if (privyToken) {
          const res = await authService.privyAuth(privyToken);
          const { user: authedUser, token, refreshToken } = res.data.data;
          onAuthenticated(authedUser, token, refreshToken);
          return;
        }
      }
      await login();
      // If modal was dismissed or closed without completing
      setTimeout(() => {
        if (!authenticated) {
          setLoading(false);
        }
      }, 1500);
    } catch (err: any) {
      onError(err?.message || 'Privy wallet connection failed');
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handlePrivyClick}
      disabled={loading}
      className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-surface)] px-4 py-3 text-sm font-semibold text-[var(--pbn-text)] transition-all hover:bg-[var(--pbn-surface-hover)] hover:border-[var(--pbn-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)]/50 active:scale-[0.99] disabled:opacity-50"
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin text-[var(--pbn-accent)]" /> : <WalletIcon />}
      <span>Connect Wallet</span>
    </button>
  );
}

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setAuth, loginWithWallet, user, isAuthenticated } = useAuthStore();

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [showEmailForm, setShowEmailForm] = useState(true);
  const [codeSent, setCodeSent] = useState(false);
  const [walletLoading, setWalletLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [telegramLoading, setTelegramLoading] = useState(false);
  const isAnyLoading = walletLoading || emailLoading || telegramLoading;
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState(() =>
    withAuthErrorHint(searchParams.get('message') || '')
  );
  // The server owns this flag: Entra credentials are never baked into the
  // client bundle, so no VITE_ variable is needed and it stays hidden unless
  // a real app registration exists.
  const [microsoftEnabled, setMicrosoftEnabled] = useState(false);

  React.useEffect(() => {
    let active = true;
    fetch(`${API_HOST}/api/v1/auth/social/microsoft/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (active) setMicrosoftEnabled(Boolean(data?.data?.enabled)); })
      .catch(() => { if (active) setMicrosoftEnabled(false); });
    return () => { active = false; };
  }, []);

  const privyAppId = import.meta.env.VITE_PRIVY_APP_ID;
  const isPrivyConfigured = Boolean(privyAppId && typeof privyAppId === 'string' && privyAppId.length === 25);

  const location = useLocation();
  const intentParam = searchParams.get('intent');
  const rawReturnTarget =
    searchParams.get('return_to') ||
    searchParams.get('redirect') ||
    (location.state as { from?: string } | null)?.from ||
    null;
  const safeReturnTo = safeInternalPath(rawReturnTarget);

  const buildOnboardingUrl = React.useCallback(() => {
    const qs = new URLSearchParams();
    if (intentParam) qs.set('intent', intentParam);
    if (safeReturnTo) qs.set('return_to', safeReturnTo);
    const str = qs.toString();
    return str ? `/onboarding?${str}` : '/onboarding';
  }, [intentParam, safeReturnTo]);

  // If already authenticated, redirect appropriately
  React.useEffect(() => {
    if (isAuthenticated && user) {
      if (needsOnboarding(user)) {
        navigate(buildOnboardingUrl(), { replace: true });
      } else {
        navigate(safeReturnTo || '/dashboard', { replace: true });
      }
    }
  }, [isAuthenticated, user, navigate, buildOnboardingUrl, safeReturnTo]);

  // 1. GitHub OAuth
  const handleGitHubAuth = () => {
    const origin = encodeURIComponent(window.location.origin);
    const returnTo = encodeURIComponent(buildOnboardingUrl());
    window.location.href = `${API_HOST}/api/v1/auth/social/github?origin=${origin}&return_to=${returnTo}`;
  };

  // 1b. Microsoft Entra ID — fully independent of Google/Privy.
  const handleMicrosoftAuth = () => {
    const params = new URLSearchParams({
      origin: window.location.origin,
      return_to: buildOnboardingUrl(),
    });
    window.location.href = `${API_HOST}/api/v1/auth/social/microsoft?${params.toString()}`;
  };

  // 2. Telegram Authentication (Widget & WebApp / Mini App)

  const handleTelegramAuth = async (payload: { authData?: any; initData?: string }) => {
    try {
      setTelegramLoading(true);
      setErrorMessage('');
      setStatusMessage('Authenticating via Telegram...');
      const res = await authService.telegramAuth(payload);
      const { user: authedUser, token, refreshToken } = res.data.data;
      setAuth(authedUser, token, refreshToken);
      setStatusMessage('Telegram authenticated! Routing...');
      if (needsOnboarding(authedUser)) {
        navigate(buildOnboardingUrl(), { replace: true });
      } else {
        navigate(safeReturnTo || '/dashboard', { replace: true });
      }
    } catch (err: any) {
      const msg = formatAuthError(err, 'Telegram authentication failed');
      setErrorMessage(msg);
      setStatusMessage('');
    } finally {
      setTelegramLoading(false);
    }
  };

  React.useEffect(() => {
    // 1. Check if opened inside a Telegram WebApp. After an explicit sign-out
    // we deliberately do not use Telegram's initData silently; the user must
    // tap the sign-in control so logout cannot be undone by reopening the app.
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.initData) {
      if (!hasLoggedOutFlag()) {
        handleTelegramAuth({ initData: tg.initData });
      }
      return;
    }

    // 2. Handle Telegram OAuth redirect fallback (#tgAuthResult=<base64json>)
    const hashAuth = parseTelegramAuthHash(window.location.hash);
    if (hashAuth) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
      handleTelegramAuth({ authData: hashAuth });
    }

    // 3. Handle Telegram OAuth popup postMessage ({ event: 'auth_result', result })
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://oauth.telegram.org') return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.event === 'auth_result' && data?.result) {
          handleTelegramAuth({ authData: data.result });
        }
      } catch {
        // Ignore malformed non-JSON messages
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleTelegramLoginClick = () => {
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.initData) {
      handleTelegramAuth({ initData: tg.initData });
      return;
    }

    // Set global callback for Telegram Widget
    (window as any).onTelegramAuth = (tgUser: any) => {
      handleTelegramAuth({ authData: tgUser });
    };

    // Open Telegram OAuth authorization window, or continue in this tab when
    // the popup is blocked. The old t.me fallback only opened a chat and never
    // authenticated the user.
    const authUrl = `https://oauth.telegram.org/auth?bot_id=${TELEGRAM_BOT_ID}&origin=${encodeURIComponent(window.location.origin)}&return_to=${encodeURIComponent(window.location.origin + '/login')}&request_access=write`;
    let popup: Window | null = null;
    try {
      popup = window.open(authUrl, 'telegram_login', 'width=550,height=470,scrollbars=yes');
    } catch {
      popup = null;
    }
    telegramAuthResult(popup, authUrl, (url) => {
      window.location.href = url;
    });
  };

  // 3. Fallback Phantom Wallet Connection (if Privy not configured)
  const handleDirectWalletAuth = async () => {
    try {
      setWalletLoading(true);
      setErrorMessage('');
      setStatusMessage('Connecting Solana wallet...');
      const provider = (window as any).solana;
      if (!provider || !provider.isPhantom || !provider.connect) {
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        if (isMobile) {
          const url = encodeURIComponent(window.location.href);
          const ref = encodeURIComponent(window.location.origin);
          window.location.href = `https://phantom.app/ul/browse/${url}?ref=${ref}`;
          return;
        }
        throw new Error('Phantom wallet not found. Please install the Phantom browser extension.');
      }
      const resp = await provider.connect();
      const walletAddress = resp.publicKey.toString();
      setStatusMessage('Requesting sign-in challenge...');
      const nonceRes = await authService.getWalletNonce(walletAddress);
      const nonce = nonceRes.data?.data?.nonce || nonceRes.data?.nonce;
      if (!nonce) {
        throw new Error('Could not retrieve wallet sign-in challenge.');
      }
      const message = `Welcome to Pabandi!\n\nClick to sign in and accept the Pabandi Terms of Service: https://pabandi.app/tos\n\nThis request will not trigger a blockchain transaction or cost any gas fees.\n\nWallet address:\n${walletAddress}\n\nNonce:\n${nonce}`;
      const { address, signature } = await signMessageWithPhantom(message);
      setStatusMessage('Verifying signature on-chain...');
      await loginWithWallet(address, signature);
      setStatusMessage('Authenticated successfully!');
      const authedUser = useAuthStore.getState().user;
      if (authedUser && !needsOnboarding(authedUser)) {
        navigate(safeReturnTo || '/dashboard', { replace: true });
      } else {
        navigate(buildOnboardingUrl(), { replace: true });
      }
    } catch (err: any) {
      setErrorMessage(formatAuthError(err, 'Wallet connection cancelled or failed.'));
      setStatusMessage('');
    } finally {
      setWalletLoading(false);
    }
  };

  // 3. Send Magic Code
  const handleSendCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    try {
      setEmailLoading(true);
      setErrorMessage('');
      setStatusMessage('Sending magic verification code...');
      const res = await authService.requestVerificationCode(cleanEmail);
      const devCode = import.meta.env.DEV ? (res?.data?.devCode as string | undefined) : undefined;
      setCodeSent(true);
      setStatusMessage(
        devCode
          ? `Dev mode code for ${cleanEmail}: ${devCode}`
          : `6-digit code sent to ${cleanEmail}`
      );
    } catch (err: any) {
      const msg = formatAuthError(err, 'Failed to send login code.');
      setErrorMessage(msg);
      setStatusMessage('');
      // Only advance to code input on 429 (a valid code was likely sent moments ago).
      // Do NOT advance on 5xx / 503 / network outages when no email was sent.
      if (err?.response?.status === 429) {
        setCodeSent(true);
      }
    } finally {
      setEmailLoading(false);
    }
  };

  // Verify Magic Code
  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Please enter your email address.');
      return;
    }
    const cleanCode = code.trim().replace(/\D/g, '').slice(0, 6);
    if (!cleanCode || cleanCode.length < 6) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }

    try {
      setEmailLoading(true);
      setErrorMessage('');
      setStatusMessage('Verifying magic code...');
      const res = await authService.verifyLoginCode(cleanEmail, cleanCode);
      const { user: authedUser, token, refreshToken } = res.data.data;
      setAuth(authedUser, token, refreshToken);

      setStatusMessage('Authentication successful! Routing...');
      if (needsOnboarding(authedUser)) {
        navigate(buildOnboardingUrl(), { replace: true });
      } else {
        navigate(safeReturnTo || '/dashboard', { replace: true });
      }
    } catch (err: any) {
      const msg = formatAuthError(err, 'Invalid or expired verification code.');
      setErrorMessage(msg);
      setStatusMessage('');
    } finally {
      setEmailLoading(false);
    }
  };

  return (
    <div className="login-light flex min-h-screen flex-col items-center justify-center bg-[#0a1118] px-4 py-12 text-[#e8eef4] selection:bg-[var(--pbn-accent)]/30">
      {/* Live accessibility region */}
      <div className="sr-only" aria-live="polite">
        {statusMessage || errorMessage}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="w-full max-w-[420px]"
      >
        {/* Brand Header */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--pbn-accent)]/10 text-[var(--pbn-accent)] border border-[var(--pbn-accent)]/20 shadow-lg shadow-[var(--pbn-accent)]/5">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#e8eef4] sm:text-3xl">
            Sign in to Pabandi
          </h1>
          <p className="mt-2 text-sm text-[#8a9aa8]">
            The trust layer for the agent economy.
          </p>
        </div>

        {/* Error / Status Alerts */}
        <AnimatePresence mode="wait">
          {errorMessage && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-4 flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </motion.div>
          )}
          {statusMessage && !errorMessage && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-4 flex items-center gap-2.5 rounded-xl border border-[var(--pbn-accent)]/30 bg-[var(--pbn-accent)]/10 p-3.5 text-xs text-[var(--pbn-accent)]"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Auth Action Stack */}
        <div className="space-y-3 rounded-2xl border border-[var(--pbn-border)] bg-[#101a24]/90 p-6 shadow-2xl backdrop-blur-sm">
          {/* 1. Continue with GitHub (Crucial for builders) */}
          <button
            type="button"
            onClick={handleGitHubAuth}
            disabled={isAnyLoading}
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-surface)] px-4 py-3 text-sm font-semibold text-[var(--pbn-text)] transition-all hover:bg-[var(--pbn-surface-hover)] hover:border-[var(--pbn-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)]/50 active:scale-[0.99] disabled:opacity-50"
          >
            <GitHubIcon />
            <span>Continue with GitHub</span>
          </button>

          {/* 1b. Continue with Microsoft — only when the server is configured */}
          {microsoftEnabled && (
            <button
              type="button"
              onClick={handleMicrosoftAuth}
              disabled={isAnyLoading}
              className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-surface)] px-4 py-3 text-sm font-semibold text-[var(--pbn-text)] transition-all hover:bg-[var(--pbn-surface-hover)] hover:border-[var(--pbn-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)]/50 active:scale-[0.99] disabled:opacity-50"
            >
              <MicrosoftIcon />
              <span>Continue with Microsoft</span>
            </button>
          )}

          {/* 2. Continue with Telegram (Native for AI agents & bots) */}
          <button
            type="button"
            onClick={handleTelegramLoginClick}
            disabled={isAnyLoading}
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-surface)] px-4 py-3 text-sm font-semibold text-[var(--pbn-text)] transition-all hover:bg-[var(--pbn-surface-hover)] hover:border-[var(--pbn-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)]/50 active:scale-[0.99] disabled:opacity-50"
          >
            {telegramLoading ? <Loader2 className="h-5 w-5 animate-spin text-[var(--pbn-accent)]" /> : <TelegramIcon />}
            <span>Continue with Telegram</span>
          </button>

          {/* 3. Connect Wallet */}
          {isPrivyConfigured ? (
            <PrivyButtonInner
              onAuthenticated={(u, t, r) => {
                setAuth(u, t, r);
                if (needsOnboarding(u)) {
                  navigate(buildOnboardingUrl(), { replace: true });
                } else {
                  navigate(safeReturnTo || '/dashboard', { replace: true });
                }
              }}
              onError={(msg) => setErrorMessage(msg)}
              loading={walletLoading}
              setLoading={setWalletLoading}
            />
          ) : (
            <button
              type="button"
              onClick={handleDirectWalletAuth}
              disabled={isAnyLoading}
              className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[var(--pbn-border)] bg-[var(--pbn-surface)] px-4 py-3 text-sm font-semibold text-[var(--pbn-text)] transition-all hover:bg-[var(--pbn-surface-hover)] hover:border-[var(--pbn-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)]/50 active:scale-[0.99] disabled:opacity-50"
            >
              {walletLoading ? <Loader2 className="h-5 w-5 animate-spin text-[var(--pbn-accent)]" /> : <WalletIcon />}
              <span>Connect Wallet</span>
            </button>
          )}

          {/* 4. Continue with Email */}
          <div className="pt-2 border-t border-[var(--pbn-border)]">
            {/* Step Selector Tabs */}
            <div className="flex rounded-xl bg-[#0a1118] p-1 border border-[var(--pbn-border)] mb-4">
              <button
                type="button"
                onClick={() => {
                  setCodeSent(false);
                  setErrorMessage('');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  !codeSent
                    ? 'bg-[var(--pbn-surface)] text-[var(--pbn-accent)] shadow border border-[var(--pbn-border)]'
                    : 'text-[#8a9aa8] hover:text-white'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                <span>1. Request Code</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCodeSent(true);
                  setErrorMessage('');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  codeSent
                    ? 'bg-[var(--pbn-surface)] text-[var(--pbn-accent)] shadow border border-[var(--pbn-border)]'
                    : 'text-[#8a9aa8] hover:text-white'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>2. Enter 6-Digit Code</span>
              </button>
            </div>

            {!codeSent ? (
              <form onSubmit={handleSendCode} className="space-y-3">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-medium text-[#8a9aa8] mb-1.5">
                    Your Email Address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoFocus
                    required
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={emailLoading}
                    className="w-full min-h-[48px] rounded-xl border border-[var(--pbn-border)] bg-[#0a1118] px-4 py-3 text-sm text-[#e8eef4] placeholder-[#5a6a78] focus:border-[var(--pbn-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)]/30 disabled:opacity-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={emailLoading || !email}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--pbn-accent)] px-4 py-3 text-sm font-semibold text-[#0a1118] transition-all hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)] active:scale-[0.99] disabled:opacity-50"
                >
                  {emailLoading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <>
                      <span>Send Magic Code</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCodeSent(true);
                      setErrorMessage('');
                    }}
                    className="text-xs text-[var(--pbn-accent)] hover:underline transition-colors font-medium"
                  >
                    Already have a 6-digit code in your email? Click to enter it →
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleVerifyCode} className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="login-email-verify" className="block text-xs text-[#8a9aa8]">
                    Email address
                  </label>
                  <input
                    id="login-email-verify"
                    type="email"
                    required
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={emailLoading}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--pbn-border)] bg-[#0a1118] px-4 py-2.5 text-sm text-[#e8eef4] placeholder-[#5a6a78] focus:border-[var(--pbn-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)]/30 disabled:opacity-50"
                  />
                  {email && (
                    <p className="text-[11px] text-[#8a9aa8]">
                      Enter the 6-digit code sent to <span className="text-[#e8eef4] font-semibold">{email}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="login-code" className="block text-xs font-semibold text-[var(--pbn-accent)] mb-1">
                    6-Digit Verification Code
                  </label>
                  <input
                    id="login-code"
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    required
                    maxLength={6}
                    placeholder="286715"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    disabled={emailLoading}
                    className="w-full min-h-[52px] rounded-xl border-2 border-[var(--pbn-accent)] bg-[#0a1118] px-4 py-3 text-center font-mono text-2xl tracking-[0.35em] font-bold text-[#e8eef4] placeholder-[#3a4a58] focus:border-[var(--pbn-accent)] focus:outline-none focus:ring-4 focus:ring-[var(--pbn-accent)]/30 disabled:opacity-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={emailLoading || code.trim().length !== 6 || !email}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--pbn-accent)] px-4 py-3 text-sm font-bold text-[#0a1118] transition-all hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-[var(--pbn-accent)] active:scale-[0.99] disabled:opacity-50 shadow-lg shadow-[var(--pbn-accent)]/20"
                >
                  {emailLoading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <>
                      <span>Verify Code & Sign In</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
                <div className="flex justify-between items-center text-xs text-[#8a9aa8] pt-1 px-1">
                  <button
                    type="button"
                    onClick={() => setCodeSent(false)}
                    className="hover:text-[var(--pbn-accent)] underline transition-colors"
                  >
                    ← Request new code
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendCode()}
                    disabled={emailLoading || !email}
                    className="text-[var(--pbn-accent)] hover:underline transition-colors font-medium disabled:opacity-50"
                  >
                    Resend code
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Footer Link: Developer Sandbox */}
        <div className="mt-8 text-center">
          <Link
            to="/developers"
            className="inline-flex items-center gap-1.5 text-xs text-[#8a9aa8] transition-colors hover:text-[var(--pbn-accent)]"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>Just want to test the API? Go to the Developer Sandbox</span>
          </Link>
        </div>
      </motion.div>
    </div>
  );
}

