import axios from 'axios';
import { getSessionEpoch, useAuthStore } from '../store/authStore';
import { installOfflineBridge } from '../lib/offlineBridge';
import { getStoredActiveBusinessId } from '../config/workspaceTypes';
// import { getToken } from 'firebase/app-check';
// import { appCheck } from '../lib/firebase';

// @ts-ignore
// Strip any trailing /api/v1 from VITE_API_URL then always re-append it.
const _rawBase = import.meta.env.VITE_API_URL || (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') ? 'http://localhost:5000' : 'https://api.pabandi.com');
const _baseHost = _rawBase.replace(/\/api\/v\d+\/?$/, '');
export const API_HOST = _baseHost;
const API_BASE_URL = `${_baseHost}/api/v1`;

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Exported for the few components that need a verb other than the helpers below.
// Prefer the named service objects — they are the interface most of the app
// should depend on.
export { apiClient };

// Queue offline writes (auth/payment calls are deliberately excluded).
installOfflineBridge(apiClient);

// Request interceptor to add auth token and App Check token
apiClient.interceptors.request.use(async (config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const activeBizId = getStoredActiveBusinessId();
  if (activeBizId && !config.headers['X-Business-Id']) {
    config.headers['X-Business-Id'] = activeBizId;
  }
  // Try-catch block for App Check is disabled to prevent hangs on the live site/localhost
  /*
  try {
    const isLocalhost = typeof window !== 'undefined' && 
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (!isLocalhost) {
      const appCheckTokenResponse = await getToken(appCheck, false);
      if (appCheckTokenResponse.token) {
        config.headers['X-Firebase-AppCheck'] = appCheckTokenResponse.token;
      }
    }
  } catch (error) {
    console.error('Failed to get App Check token', error);
  }
  */

  return config;
});

/**
 * One in-flight refresh, shared.
 *
 * A page that makes five calls gets five 401s at once. Without this, each one
 * refreshes independently, hammers /auth/refresh, and they can land out of
 * order — so a response written by an older token overwrites a newer one.
 */
let refreshInFlight: Promise<string | null> | null = null;

const isUnauthorized = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (error as { response?: { status?: number } }).response?.status === 401;

async function refreshAccessToken(): Promise<string | null> {
  const store = useAuthStore.getState();
  if (!store.refreshToken) {
    try {
      window.localStorage.removeItem('token');
      window.localStorage.removeItem('pabandi_token');
    } catch {
      /* ignore storage errors */
    }
    return null;
  }
  // Capture the epoch: if the user logs out while this is in flight, the
  // result must not be written back — that is the "logged back in immediately"
  // failure.
  const epoch = getSessionEpoch();
  try {
    const response = await authService.refreshToken(store.refreshToken);
    if (getSessionEpoch() !== epoch) return null;
    const payload = response.data?.data ?? response.data;
    if (!payload?.token) return null;
    useAuthStore.setState({ token: payload.token, isAuthenticated: true });
    return payload.token;
  } catch (error: unknown) {
    if (isUnauthorized(error)) {
      // Refresh rejected (logged out on another device, password changed, or
      // expired): the local session is dead, so drop it rather than retrying
      // against a token the server will refuse forever.
      useAuthStore.getState().clearSession();
    }
    return null;
  }
}

// Response interceptor for error handling.
//
// 401 means the access token is stale, not that the account is signed out —
// the access token is short-lived by design and the refresh token (30d) is
// still good. So refresh once and replay the request. Only a refresh that the
// server refuses ends the session, and that is the guard's decision to make,
// not the network layer's: auto-logging-out here is what turned a stale token
// into "clicking ContactOS dumps me on the login page".
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config as (typeof error.config & { _retry?: boolean }) | undefined;
    const isRefreshCall = original?.url?.includes('/auth/refresh');
    if (error.response?.status === 401 && original && !original._retry && !isRefreshCall) {
      original._retry = true;
      refreshInFlight = refreshInFlight || refreshAccessToken();
      const token = await refreshInFlight;
      refreshInFlight = null;
      if (token) {
        original.headers = {
          ...(original.headers || {}),
          Authorization: `Bearer ${token}`,
        };
        return apiClient(original);
      }
    }
    // Compliance gate: unverified payout route → send contractor to the Verify Payout screen.
    const data = error.response?.data;
    if (error.response?.status === 403 && data?.code === 'PAYOUT_NOT_VERIFIED' && typeof window !== 'undefined') {
      const target = data.redirectTo || '/settings/payout';
      if (!window.location.pathname.startsWith(target)) {
        window.location.assign(`${target}?return=${encodeURIComponent(window.location.pathname)}`);
      }
    }
    return Promise.reject(error);
  }
);

export const authService = {
  login: (email: string, password: string) =>
    apiClient.post('/auth/login', { email, password }),
  register: (data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    code?: string;
    role?: string;
    businessName?: string;
    googlePlaceId?: string;
    vertical?: string;
    fiverrUrl?: string;
    upworkUrl?: string;
    refCode?: string;
  }) => apiClient.post('/auth/register', data),
  registerWithCode: (data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    code: string;
    role?: string;
  }) => apiClient.post('/auth/register', data),
  requestVerificationCode: (email: string) =>
    apiClient.post('/auth/request-code', { email }),
  verifyLoginCode: (email: string, code: string) =>
    apiClient.post('/auth/verify-code', { email, code }),
  completeOnboarding: (data: {
    profileType: 'SOLO_BUILDER' | 'CLIENT' | 'SERVICE_BUSINESS';
    username?: string;
    businessName?: string;
    industry?: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    location?: string;
  }) => apiClient.post('/auth/onboarding', data),
  telegramAuth: (payload: { authData?: any; initData?: string }) =>
    apiClient.post('/auth/telegram', payload),
  privyAuth: (privyAccessToken: string) =>
    apiClient.post('/auth/privy', { privyAccessToken }),
  getPhoneVerificationStatus: () => apiClient.get('/auth/phone/status'),
  getPhoneTelegramLink: () => apiClient.post('/auth/phone/telegram-link'),
  ownerClaim: (businessId: string, phone?: string, pin?: string) =>
    apiClient.post('/salon/owner-claim', { businessId, ...(phone ? { phone } : {}), ...(pin ? { pin } : {}) }),
  redeemOwnerClaim: (token: string, businessId: string) =>
    apiClient.post(`/salon-claim/owner-claim/${encodeURIComponent(token)}/redeem`, { businessId }),
  redeemOwnerPhonePin: (businessId: string, phone: string, pin: string) =>
    apiClient.post('/salon-claim/owner-claim/phone', { businessId, phone, pin }),
  salonCrudList: (kind: string) => apiClient.get(`/salon/crud/${encodeURIComponent(kind)}`),
  salonCrudCreate: (kind: string, data: any) => apiClient.post(`/salon/crud/${encodeURIComponent(kind)}`, data),
  salonCrudUpdate: (kind: string, id: string, data: any) => apiClient.put(`/salon/crud/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, data),
  refreshToken: (refreshToken: string) =>
    apiClient.post('/auth/refresh', { refreshToken }),
  getMe: () => apiClient.get('/auth/me'),
  updateProfile: (data: { firstName: string; lastName: string }) =>
    apiClient.put('/auth/profile', data),
  requestProfileChange: (data: { firstName?: string; lastName?: string; profilePictureUrl?: string }) =>
    apiClient.post('/auth/request-change', data),
  getProfileChangeStatus: () =>
    apiClient.get('/auth/change-status'),
  updatePassword: (data: { currentPassword: string; newPassword: string }) =>
    apiClient.put('/auth/update-password', data),
  sendVerificationCode: () => apiClient.post('/auth/verify/send-code'),
  verifyEmail: (code: string) => apiClient.post('/auth/verify/email', { code }),
  getWalletNonce: (walletAddress: string) =>
    apiClient.post('/auth/wallet/nonce', { walletAddress }),
  verifyWalletLogin: (data: { walletAddress: string; signature: string }) =>
    apiClient.post('/auth/wallet/verify', data),
  connectWallet: (address: string, chain: string) =>
    apiClient.put('/auth/wallet', { address, chain }),
    toggleMode: (mode: 'business' | 'personal') =>
    apiClient.post('/auth/mode', { mode }),
};

export const businessService = {
  getBusiness: (id: string) => apiClient.get(`/businesses/${id}`),
  createBusiness: (data: any) => apiClient.post('/businesses', data),
  updateBusiness: (id: string, data: any) =>
    apiClient.put(`/businesses/${id}`, data),
  getBusinessReservations: (id: string, params?: any) =>
    apiClient.get(`/businesses/${id}/reservations`, { params }),
  getBusinessAnalytics: (id: string, params?: any) =>
    apiClient.get(`/businesses/${id}/analytics`, { params }),
  getBusinessReviews: (id: string) => apiClient.get(`/businesses/${id}/reviews`),
  /** Get all distinct patrons who have booked at this business */
  getBusinessCustomers: (id: string) => apiClient.get(`/businesses/${id}/customers`),
  /** Get the logged-in owner's business */
  getMyBusiness: () => apiClient.get('/businesses/me'),
  /** Public businesses for the homepage */
  getPublicBusinesses: (params?: any) =>
    apiClient.get('/businesses', { params: { directory: '1', ...(params || {}) } }),
  /** Claim an unclaimed business */
  claimBusiness: (id: string) => apiClient.post(`/businesses/${id}/claim`),
  /** Generate short booking link */
  generateBookingLink: (id: string) => apiClient.post(`/businesses/${id}/generate-link`),
  /** Get business by slug for short booking link */
  getBusinessBySlug: (slug: string) => apiClient.get(`/businesses/slug/${slug}`),
  /** Services Management */
  getServices: (id: string) => apiClient.get(`/businesses/${id}/services`),
  createService: (id: string, data: any) => apiClient.post(`/businesses/${id}/services`, data),
  updateService: (id: string, serviceId: string, data: any) => apiClient.put(`/businesses/${id}/services/${serviceId}`, data),
  deleteService: (id: string, serviceId: string) => apiClient.delete(`/businesses/${id}/services/${serviceId}`),

  connectChannex: (businessId: string) =>
    apiClient.post(`/businesses/${businessId}/channex-connect`),
  getRaastPayoutStatus: (businessId: string, payoutReference: string) =>
    apiClient.get(`/businesses/${businessId}/payouts/raast`, { params: { payoutReference } }),
};

export const agentPassportService = {
  /** Issue a scoped Agent Capability Passport for one of the user's agents. Requires auth. */
  issue: (data: { agentId: string; capabilities: string[]; ownerUserId?: string }) =>
    apiClient.post('/agent-passport/issue', data),
  /** Public verify of any passport token, optionally checking a required capability. */
  verify: (token: string, need?: string) =>
    apiClient.get('/agent-passport/verify', { params: { token, need } }),
  /** Public audit of a passport-issuance charge by idempotency key. */
  ledger: (idempotencyKey: string) =>
    apiClient.get(`/agent-passport/ledger/${idempotencyKey}`),
  /** Discovery doc (public key + capability vocabulary). */
  discover: () => apiClient.get('/agent-passport/.well-known/ptp.json'),
  /** Public trust verification — returns JSON-LD Verifiable Credential for an agent. */
  getAgentCredentials: (passportId: string) =>
    apiClient.get(`/trust/agent/${passportId}/credentials`),
};

export const revenueService = {
  /** Underwrite a reputation-insurance policy for a booking (captures $PAB premium). */
  underwriteInsurance: (data: { providerId: string; customerId: string; reservationId: string; coverageAmount: number; coverageType?: string }) =>
    apiClient.post('/monetization/insurance/underwrite', data),
  /** Live tally of captured revenue (insurance premiums + platform/escrow fees). */
  captured: () => apiClient.get('/economy/revenue'),
  /** Actuarial stats for the insurance book. */
  insuranceStats: () => apiClient.get('/monetization/insurance/stats'),
};

// ── Pabandi Engine: session abstraction ───────────────────────────────────
//
// A session is authorised once against a limit set by the caller's Trust Score
// and then spent repeatedly without a further signature per action. The client
// should hold one open for the life of a checkout rather than reopening one per
// action.

/** What the caller must do after an engine action. */
export type ActionRequired = 'none' | 'deposit_required';

export interface EngineSession {
  sessionId: string;
  totalLimit: number;
  spent: number;
  remaining: number;
  currency: string;
  status: 'active' | 'closed' | 'exhausted';
  tier: string;
  expiresAt: string;
}

export interface EngineReceipt {
  id: string;
  actionType: string;
  amount: number;
  payloadHash: string;
  signature: string;
  createdAt: string;
}

export interface DepositRequirement {
  /** What the user must fund before the booking settles. */
  amount: number;
  currency: string;
  /** Band that shaped the amount, for display. */
  band: string | null;
  /** The score that chose the band (0-1000 platform scale). */
  score: number | null;
  explanation: string;
  /**
   * Where to fund, from the business's own payment rail. The engine only
   * demands a deposit it can name a URL for; null here means the business
   * collects it directly and the UI must say so rather than link anywhere.
   */
  checkoutUrl: string | null;
  /** Platform escrow origination fee rate (2.0%). */
  platformFeeRate?: number;
  /** Platform escrow origination fee in currency. */
  platformFeeAmount?: number;
  /** Deposit + platform origination fee in currency. */
  totalPayableAmount?: number;
}

export interface EngineActionResult {
  receipt: EngineReceipt;
  session: {
    id: string;
    spent: number;
    totalLimit: number;
    remaining: number;
    status: 'active' | 'closed' | 'exhausted';
    expiresAt: string;
  };
  actionRequired: ActionRequired;
  /** Present when actionRequired is 'deposit_required'. Absent otherwise. */
  deposit?: DepositRequirement | null;
  idempotentReplay: boolean;
}

/**
 * The engine's failure shape. `error` is the machine-readable code (LIMIT_EXCEEDED,
 * SESSION_EXPIRED, ...) and `message` is for a human. Branch on `error`, never
 * on `message` -- the codes are what the server maps to status codes and they
 * are what the UI has to react to.
 */
export interface EngineActionError {
  error: string;
  message?: string;
  spent?: number;
  totalLimit?: number;
  requested?: number;
  /** Present on LIMIT_EXCEEDED. */
  remedy?: { action: string; endpoint: string };
}

export const engineService = {
  /**
   * Open a tab. The server resolves the Trust Score itself -- a caller-supplied
   * score is only ever able to lower the tier, never raise it -- so do not send
   * one.
   */
  openSession: (data: {
    ownerType: 'user' | 'agent';
    ownerId: string;
    currency?: string;
  }) => apiClient.post<{ success: true; data: EngineSession }>('/engine/session/open', data),

  /**
   * The high-frequency endpoint. One call per action; the server decides
   * deposits, so the client only ever reads `actionRequired` and, when a
   * deposit is asked for, `deposit.checkoutUrl`.
   */
  executeAction: (data: {
    sessionId: string;
    actionType: 'booking' | 'invoice_pay' | 'escrow';
    amount: number;
    payload?: Record<string, unknown>;
    idempotencyKey?: string;
  }) => apiClient.post<{ success: true; data: EngineActionResult }>('/engine/action', data),

  closeSession: (data: { sessionId: string; settle?: boolean }) =>
    apiClient.post('/engine/session/close', data),
};

export const reservationService = {
  createReservation: (data: any) =>
    apiClient.post('/reservations', data),
  getReservation: (id: string) => apiClient.get(`/reservations/${id}`),
  updateReservation: (id: string, data: any) =>
    apiClient.put(`/reservations/${id}`, data),
  cancelReservation: (id: string) =>
    apiClient.post(`/reservations/${id}/cancel`),
  getUserReservations: (params?: any) =>
    apiClient.get('/reservations/user', { params }),
  completeReservation: (id: string) =>
    apiClient.patch(`/reservations/${id}/complete`),
  markNoShow: (id: string) =>
    apiClient.patch(`/reservations/${id}/noshow`),
};

export const bookingPaymentService = {
  createBooking: (data: {
    businessId: string;
    reservationDate: string;
    reservationTime: string;
    numberOfGuests: number;
    customerName: string;
    customerEmail?: string;
    customerPhone?: string;
    depositAmount: number;
    specialRequests?: string;
    paymentMethod?: string;
  }) => apiClient.post('/booking/create', data),

  confirmBooking: (bookingReference: string) =>
    apiClient.post('/booking/confirm', { bookingReference }),

  getBookingStatus: (reference: string) =>
    apiClient.get(`/booking/${reference}/status`),

  releaseEscrow: (escrowId: string) =>
    apiClient.post('/booking/escrow/release', { escrowId }),
};

export const paymentService = {
  createPayment: (data: any) => apiClient.post('/payments', data),
  getPayment: (id: string) => apiClient.get(`/payments/${id}`),
  createSubscriptionCheckout: (data: { planId?: string; amount: number; planName?: string }) => apiClient.post('/payments/subscription-checkout', data),
};

export const analyticsService = {
  /** Fetches the full AI-powered dashboard analytics for the logged-in business owner */
  getDashboardAnalytics: () => apiClient.get('/analytics'),
  /** Fetches extended time-series, deposit, and customer analytics for the dedicated analytics page */
  getDetailedAnalytics: () => apiClient.get('/analytics/detailed'),
};

export const cryptoService = {
  getRewardRules: () => apiClient.get('/crypto/reward-rules'),
  getWallet: () => apiClient.get('/crypto/wallet'),
  getBusinessRewards: () => apiClient.get('/crypto/rewards/business'),
  connectSolana: (address: string) =>
    apiClient.put('/crypto/wallet/solana', { address }),
  requestSolanaTransfer: (amount?: number) =>
    apiClient.post('/crypto/wallet/solana/transfer', { amount }),
  /** Get deployed contract addresses (public) */
  getContractAddresses: () => apiClient.get('/crypto/contracts'),
  /** Mint soulbound NFT badge for the user's connected wallet */
  mintBadge: () => apiClient.post('/crypto/mint-badge'),
};

export const socialService = {
  getIdentities: () => apiClient.get('/social/identities'),
  /** Get the full computed badge with social boost applied */
  getMyBadge: () => apiClient.get('/social/my-badge'),
  connect: (platform: string, platformHandle?: string) => apiClient.post(`/social/connect/${platform}`, { platformHandle }),
  disconnect: (platform: string) => apiClient.delete(`/social/disconnect/${platform}`),
  connectMeta: () => apiClient.post('/social/connect/META'),
  disconnectMeta: () => apiClient.delete('/social/disconnect/META'),
};

export const walletService = {
  getBalances: () => apiClient.get('/wallet/balances'),
  getWallet: () => apiClient.get('/wallet'),
  createWallet: () => apiClient.post('/wallet/create'),
  claimAirdrop: () => apiClient.post('/wallet/claim-airdrop'),
  send: (data: { to: string; amount: number; currency: string }) => apiClient.post('/wallet/send', data),
  getTransactions: () => apiClient.get('/wallet/transactions'),
  /**
   * Pabandi Engine settlement sessions opened by the authenticated account.
   * Owner-scoped server read — the wallet cannot spend through it.
   */
  getEngineSessions: () => apiClient.get('/engine/sessions?limit=10'),
  /** Recent engine receipts across all sessions the account opened. */
  getEngineReceipts: () => apiClient.get('/engine/receipts?limit=20'),
};

export const pabService = {
  getWallet: () => apiClient.get('/pab/wallet'),
  earn: (payload: any) => apiClient.post('/pab/earn', payload),
  spend: (payload: any) => apiClient.post('/pab/spend', payload),
  stake: (tier: string) => apiClient.post('/pab/stake', tier),
  unstake: () => apiClient.post('/pab/unstake'),
  getStats: () => apiClient.get('/pab/stats'),
  getTreasury: () => apiClient.get('/pab/treasury'),
};

export const pabStakingService = {
  getPosition: () => apiClient.get('/pab-staking/position'),
  stake: (data: { amountPab: number; durationDays: number }) => apiClient.post('/pab-staking/stake', data),
  unstake: (stakingRecordId: string) => apiClient.post('/pab-staking/unstake', { stakingRecordId }),
  getTreasury: () => apiClient.get('/pab-staking/treasury'),
  createReferral: (email: string) => apiClient.post('/pab-staking/referral', { email }),
  getReferrals: () => apiClient.get('/pab-staking/referrals'),
};

export const reliabilityService = {
  getGuidelines: () => apiClient.get('/reliability/guidelines'),
  getHistory: () => apiClient.get('/reliability/history'),
};

export const stakingService = {
  stake: (data: { reservationId: string; amount: number }) => apiClient.post('/staking/stake', data),
  slash: (data: { reservationId: string }) => apiClient.post('/staking/slash', data),
  // Yield Staking Pool
  getPoolStatus: () => apiClient.get('/staking/pool/status'),
  stakeYield: (amount: number) => apiClient.post('/staking/pool/stake', { amount }),
  unstakeYield: (positionId: string) => apiClient.post('/staking/pool/unstake', { positionId }),
};

// $PAB Token Staking for Trust Multipliers
export const tokenStakingService = {
  stake: (data: { amount: number; txHash?: string }) => apiClient.post('/token-staking/stake', data).then(res => res.data),
  unstake: (positionId: string) => apiClient.post('/token-staking/unstake', { positionId }).then(res => res.data),
  getPositions: () => apiClient.get('/token-staking/positions').then(res => res.data),
  getMultiplier: (userId: string) => apiClient.get(`/token-staking/multiplier/${userId}`).then(res => res.data),
  getDepositMultiplier: (userId: string, baseDeposit: number) =>
    apiClient.get(`/token-staking/deposit-multiplier/${userId}?baseDeposit=${baseDeposit}`).then(res => res.data),
};

export const disputeService = {
  fileDispute: (data: { reservationId: string; againstId: string; reason: string; stakedAmount: number; evidenceUrls?: string[] }) => apiClient.post('/disputes', data).then(res => res.data),
  fileContext: (data: { contextType: string; contextId: string; againstId: string; description: string; evidenceUrls?: string[] }) =>
    apiClient.post('/disputes/context', data).then(res => res.data),
  list: (status?: string) =>
    apiClient.get(`/disputes${status ? `?status=${status}` : ''}`).then(res => res.data),
  get: (id: string) => apiClient.get(`/disputes/${id}`).then(res => res.data),
  vote: (disputeId: string, data: { voteForId: string; businessBps?: number; reason?: string }) => apiClient.post(`/disputes/${disputeId}/vote`, data).then(res => res.data),
  addEvidence: (disputeId: string, evidenceUrls: string[]) =>
    apiClient.post(`/disputes/${disputeId}/evidence`, { evidenceUrls }).then(res => res.data),
  requestRecommendation: (disputeId: string) =>
    apiClient.post(`/disputes/${disputeId}/recommendation`).then(res => res.data),
  resolve: (disputeId: string, data: { businessBps?: number; reason?: string }) =>
    apiClient.post(`/disputes/${disputeId}/resolve`, data).then(res => res.data),
  appeal: (disputeId: string, reason: string) =>
    apiClient.post(`/disputes/${disputeId}/appeal`, { reason }).then(res => res.data),
  queue: () => apiClient.get('/disputes/queue').then(res => res.data),
  arbiters: () => apiClient.get('/disputes/arbiters').then(res => res.data),
  registerArbiter: (data: { userId: string; expertise?: string[]; stakePab?: number; notes?: string }) =>
    apiClient.post('/disputes/arbiters', data).then(res => res.data),
  deactivateArbiter: (userId: string) =>
    apiClient.delete(`/disputes/arbiters/${userId}`).then(res => res.data),
};

export const payoutService = {
  quote: (amountUsdc: number) => apiClient.get(`/payouts/quote?amount=${amountUsdc}`).then(res => res.data),
  request: (data: { amountUsdc: number; method?: string; destinationRef?: string }) => apiClient.post('/payouts/request', data).then(res => res.data),
  history: () => apiClient.get('/payouts/history').then(res => res.data),
};

export const loanService = {
  getPower: () => apiClient.get('/loans/power').then(res => res.data),
  requestLoan: (data: { usdcAmount: number }) => apiClient.post('/loans/request', data).then(res => res.data),
  repayLoan: (loanId: string) => apiClient.post(`/loans/${loanId}/repay`).then(res => res.data),
  getReputationQuote: () => apiClient.get('/loans/reputation/quote').then(res => res.data),
  requestReputationLoan: (data: { usdcAmount: number }) => apiClient.post('/loans/reputation/request', data).then(res => res.data),
};

export const sourcingService = {
  analyzeDemand: () => apiClient.get('/sourcing/analyze'),
  confirmOrder: (orderId: string) => apiClient.post(`/sourcing/order/${orderId}/confirm`),
  getTrends: () => apiClient.get('/sourcing/trends'),
  launchTrend: (trendId: string) => apiClient.post(`/sourcing/trends/${trendId}/launch`),
  consultAdvisor: (message: string) => apiClient.post('/sourcing/consult', { message }),
};

export const userService = {
  searchUsers: (params?: any) => apiClient.get('/users/search', { params }),
  getPublicProfile: (id: string) => apiClient.get(`/users/${id}/public`),
};

export const passportService = {
  getPublicSummary: (sellerId: string) =>
    apiClient.get(`/passport/public/${encodeURIComponent(sellerId)}`),
  getPublicReviews: (sellerId: string) =>
    apiClient.get(`/passport/public/${encodeURIComponent(sellerId)}/reviews`),
  getMyPassport: () => apiClient.get('/passport/me'),
  getVCs: () => apiClient.get('/passport/vc').then(res => res.data),
  createPresentation: (vcId: string, disclosedFields: string[]) =>
    apiClient.post('/passport/vc/presentation', { vcId, disclosedFields }).then(res => res.data),
  verifyCredential: (jwtProof: string) =>
    apiClient.post('/passport/vc/verify', { jwtProof }).then(res => res.data),
  computeScore: (userId: string, category: string = 'general') =>
    apiClient.post('/passport/score', { userId, category }),
  vouchForUser: (sourceUserId: string, targetUserId: string) =>
    apiClient.post('/passport/vouch', { sourceUserId, targetUserId }),
  recordWhatsAppChannelSignal: (data: unknown) =>
    apiClient.post('/passport/signal/whatsapp-channel', data),
  recordSocialGraphSignal: (data: unknown) =>
    apiClient.post('/passport/signal/social-graph', data),
  recordWeb3Stake: ({ userId, stakeAmount }: { userId: string; stakeAmount: number }) =>
    apiClient.post('/passport/web3/stake', { userId, stakeAmount }),
  exportPassport: () => apiClient.get('/passport/export'),
  dynamicEscrow: (data: { userId: string; category: string; transactionValue: number; currency?: string }) => apiClient.post('/passport/dynamic-escrow', data),
};

export const passportVerificationService = {
  summary: (holderId: string) =>
    apiClient.get(`/passport/${encodeURIComponent(holderId)}/summary`),
  queue: (params: Record<string, string | number | undefined>) =>
    apiClient.get('/verification/queue', { params }),
  detail: (evidenceId: string) => apiClient.get(`/verification/evidence/${evidenceId}`),
  result: (evidenceId: string, body: Record<string, unknown>) =>
    apiClient.post(`/verification/evidence/${evidenceId}/result`, body),
  revoke: (evidenceId: string, reason: string) =>
    apiClient.post(`/verification/evidence/${evidenceId}/revoke`, { reason }),
  requirements: (params: Record<string, string | undefined>) =>
    apiClient.get('/verification/requirements', { params }),
  mine: () => apiClient.get('/passport/evidence/mine'),
  submitEvidence: (body: Record<string, unknown>) => apiClient.post('/passport/evidence', body),
};

export const popService = {
  recordIntent: (data: { userId: string; reservationId: string; businessId?: string; meta?: Record<string, any> }) =>
    apiClient.post('/pop/intent', data),
  recordArrived: (data: { userId: string; reservationId: string; businessId?: string }) =>
    apiClient.post('/pop/arrived', data),
  getReservation: (reservationId: string) =>
    apiClient.get(`/pop/reservation/${encodeURIComponent(reservationId)}`),
};

export const textSearchService = {
  getSuggestions: (query: string) =>
    apiClient.get(`/text-search/suggestions`, { params: { q: query } }),
  getCategories: (query: string) =>
    apiClient.get(`/text-search/categories`, { params: { q: query } }),
};

export const tapService = {
  createIntent: (data: { sellerId: string; amount: number; currency?: string; memo?: string; reference?: string }) =>
    apiClient.post('/tap/intents', data),
  verifyPayment: (data: { signature: string; sellerId: string; expectedAmount: number; mint?: string }) =>
    apiClient.post('/tap/verify', data),
  getMerchant: (sellerId: string) =>
    apiClient.get(`/tap/merchant/${encodeURIComponent(sellerId)}`),
};

export const liveSellerService = {
  list: () => apiClient.get('/integrations/livesell'),
  connect: (platform: string) => apiClient.get(`/integrations/livesell/connect/${platform}`),
  disconnect: (platform: string) => apiClient.delete(`/integrations/livesell/${platform}`),
  getShowState: (platform: string) => apiClient.get(`/integrations/livesell/${platform}/state`),
  patchShowState: (platform: string, data: any) => apiClient.patch(`/integrations/livesell/${platform}/state`, data),
  addOrder: (platform: string, order: any) => apiClient.post(`/integrations/livesell/${platform}/orders`, order),
  getShowCatalog: (platform: string) => apiClient.get(`/integrations/livesell/${platform}/catalog`),
  getSchedule: (platform: string) => apiClient.get(`/integrations/livesell/${platform}/schedule`),
  setSchedule: (platform: string, schedule: any[]) => apiClient.post(`/integrations/livesell/${platform}/schedule`, { schedule }),
};

export const hospitalityService = {
  /** Connect a property's PMS to Pabandi escrow */
  connectProperty: (data: {
    provider: string;
    pmsPropertyId: string;
    apiKey: string;
    propertyName: string;
    propertyType: string;
    country?: string;
  }) => apiClient.post('/hospitality/connect', data),
  /** List all connected properties for the current business */
  getProperties: () => apiClient.get('/hospitality/properties'),
  /** Get a single connected property */
  getProperty: (id: string) => apiClient.get(`/hospitality/property/${id}`),
  /** Verify a connected property's health/connection status */
  getHealth: () => apiClient.get('/hospitality/health'),
  /** Get availability for a business on a date */
  getAvailability: (businessId: string, date: string, guests?: number) => apiClient.get(`/hospitality/property/${encodeURIComponent(businessId)}/availability`, { params: { date, guests } }),
  /** Create receptionist checkout session from chat */
  createReceptionistCheckout: (data: { businessId: string; customerPhone: string; summary?: string }) => apiClient.post('/hospitality/receptionist/checkout', data),
  /** Receptionist analytics for a business */
  receptionistAnalytics: (businessId: string) => apiClient.get(`/hospitality/receptionist/analytics/${encodeURIComponent(businessId)}`),
};

export const adminService = {
  getProfileRequests: () => apiClient.get('/admin/profile-requests'),
  approveProfileRequest: (id: string) => apiClient.put(`/admin/profile-requests/${id}/approve`),
  rejectProfileRequest: (id: string) => apiClient.put(`/admin/profile-requests/${id}/reject`),
};
export const partnerService = {
  getDashboard: () => apiClient.get('/partners/dashboard'),
  createInvite: (data: { code?: string; note?: string }) => apiClient.post('/partners/invite/create', data),
};

export const openwaService = {
  getStatus: () => apiClient.get('/openwa/status'),
};

export const linkedinSeedService = {
  seedProfiles: () => apiClient.post('/linkedin/seed'),
  seedWithWallets: () => apiClient.post('/linkedin/seed/with-wallets'),
  getStats: () => apiClient.get('/linkedin/seed/stats'),
  simulateEconomy: () => apiClient.post('/linkedin/seed/simulate-economy'),
  getBadge: (linkedinId: string) => apiClient.get(`/linkedin/seed/badge/${encodeURIComponent(linkedinId)}`),
  getAgentLoopStatus: () => apiClient.get('/linkedin/seed/agent-loop/status'),
};

export const backgroundCheckService = {
  create: (payload: any) => apiClient.post('/background-check', payload),
  preBooking: (payload: any) => apiClient.post('/background-check/pre-booking', payload),
  get: (id: string) => apiClient.get(`/background-check/${id}`),
  list: (params?: any) => apiClient.get('/background-check', { params }),
  batch: (requests: any[]) => apiClient.post('/background-check/batch', { requests }),
  recheckDue: () => apiClient.post('/background-check/recheck-due'),
};

export const ppdService = {
  createMilestoneProject: (payload: any) => apiClient.post('/ppd/milestone-project', payload),
  releaseMilestone: (id: string, payload: any) => apiClient.post(`/ppd/milestone/${id}/release`, payload),
  underwriteBond: (payload: any) => apiClient.post('/ppd/bond', payload),
  claimBond: (id: string, payload: any) => apiClient.post(`/ppd/bond/${id}/claim`, payload),
  createCommunityPool: (payload: any) => apiClient.post('/ppd/community-pool', payload),
  routeDepositToPool: (poolId: string, payload: any) => apiClient.post(`/ppd/community-pool/${poolId}/route-deposit`, payload),
  proposeGrant: (poolId: string, payload: any) => apiClient.post(`/ppd/community-pool/${poolId}/grant`, payload),
  approveGrant: (grantId: string, payload: any) => apiClient.post(`/ppd/community-grant/${grantId}/approve`, payload),
  getCommunityDashboard: (poolId: string) => apiClient.get(`/ppd/community-pool/${poolId}/dashboard`),
  getWorkerPayouts: () => apiClient.get('/ppd/worker-payouts').then(res => res.data),
};

export const trustPassportService = {
  create: (payload: any) => apiClient.post('/trust-passport', payload),
  getPublic: (handle: string) => apiClient.get(`/trust-passport/${handle}`),
  getRequestContext: (handle: string) => apiClient.get(`/trust-passport/${handle}/request`),
  list: (params?: any) => apiClient.get('/trust-passport/directory', { params }),
  getMyPassport: () => apiClient.get('/trust-passport/me'),
  getPassportByUserId: (userId: string) => apiClient.get(`/trust-passport/user/${userId}`),
  updatePrivacy: (data: { visibility?: string; privacySettings?: any }) =>
    apiClient.put('/trust-passport/privacy', data),
};

export const treasuryService = {
  getSummary: () => apiClient.get('/treasury/summary'),
};

export const economyService = {
  getStats: () => apiClient.get('/economy/stats'),
  runDemoBooking: (body: { amountPab?: number }) => apiClient.post('/economy/demo-book', body),
};

export const accountManagerService = {
  getSummary: () => apiClient.get('/account-manager/summary'),
  getReferrals: () => apiClient.get('/account-manager/referrals'),
  getLedger: () => apiClient.get('/account-manager/ledger'),
  generateCode: () => apiClient.post('/account-manager/generate-code'),
};

export const offrampLpService = {
  getIntents: (lpWallet: string, apiKey: string) => 
    apiClient.get('/offramp/lp/intents', { 
      params: { wallet: lpWallet },
      headers: { 'x-api-key': apiKey } 
    }),
  submitProof: (intentId: string, lpWallet: string, imageBase64: string, apiKey: string) => 
    apiClient.post('/offramp/lp/submit-proof', { intentId, lpWallet, imageBase64 }, {
      headers: { 'x-api-key': apiKey }
    }),
  createStreamUrl: (lpWallet: string, apiKey: string) => `${API_HOST}/api/v1/offramp/lp/stream?wallet=${lpWallet}&apiKey=${apiKey}`
};

// Refer & Earn — partner (account manager) program.
// NOTE: router is mounted at /account-manager (singular) in index.ts.
export const referralService = {
  enroll: () => apiClient.post('/account-manager/enroll'),
  validateCode: (code: string) => apiClient.get(`/account-manager/validate/${encodeURIComponent(code)}`),
  getMe: () => apiClient.get('/account-manager/me'),
  getLedger: () => apiClient.get('/account-manager/ledger'),
  getReferrals: () => apiClient.get('/account-manager/referrals'),
  getPayouts: () => apiClient.get('/account-manager/payouts'),
  requestPayout: () => apiClient.post('/account-manager/payout/request'),
};

// Marketplace partner / secured local-sale escrow (FB Marketplace, OfferUp, Craigslist, etc.)
export const marketplaceService = {
  validatePartner: (code: string) => apiClient.get(`/marketplace/validate/${encodeURIComponent(code)}`),
  openLocalSale: (payload: {
    referralCode?: string;
    listingUrl?: string;
    itemTitle?: string;
    amount: number;
    currency?: string;
    sellerEmail: string;
    buyerEmail?: string;
  }) => apiClient.post('/marketplace/escrow/local-sale', payload),
  getLocalSale: (id: string) => apiClient.get(`/marketplace/escrow/local-sale/${id}`),
  fundLocalSale: (id: string, buyerEmail: string) => apiClient.post(`/marketplace/escrow/local-sale/${id}/fund`, { buyerEmail }),
  releaseLocalSale: (id: string) => apiClient.post(`/marketplace/escrow/local-sale/${id}/release`),
  scheduleMeetup: (id: string, payload: { meetupLocation: string; meetupLat?: number; meetupLng?: number; meetupAt?: string }) => apiClient.post(`/marketplace/escrow/local-sale/${id}/meetup`, payload),
  fileDispute: (id: string, payload: { reportedByEmail: string; reason: string; type?: string; evidenceUrls?: string[] }) => apiClient.post(`/marketplace/escrow/local-sale/${id}/dispute`, payload),
  safeMeetSpots: () => apiClient.get('/marketplace/safe-meet'),
  // New unified marketplace
  listings: (params?: { type?: string; category?: string; city?: string; q?: string; page?: number; limit?: number; sort?: string }) => apiClient.get('/marketplace/listings', { params }),
  getListing: (id: string) => apiClient.get(`/marketplace/listings/${id}`),
  createListing: (payload: any) => apiClient.post('/marketplace/listings', payload),
  updateListing: (id: string, payload: any) => apiClient.patch(`/marketplace/listings/${id}`, payload),
  deleteListing: (id: string) => apiClient.delete(`/marketplace/listings/${id}`),
  bookListing: (id: string, payload: { buyerEmail: string; buyerName?: string; scheduledAt: string; notes?: string }) => apiClient.post(`/marketplace/listings/${id}/book`, payload),
  categories: () => apiClient.get('/marketplace/categories'),
};

// Escrow state machine: PENDING → FUNDED → COMPLETED | DISPUTED | CANCELLED
export const escrowService = {
  create: (payload: { itemTitle: string; amount: number; currency?: string; sellerEmail: string; buyerEmail?: string; listingUrl?: string; referralCode?: string; meetupLocation?: string; meetupLat?: number; meetupLng?: number; meetupAt?: string }) => apiClient.post('/escrow', payload),
  get: (id: string) => apiClient.get(`/escrow/${id}`),
  fund: (id: string) => apiClient.post(`/escrow/${id}/fund`),
  release: (id: string) => apiClient.post(`/escrow/${id}/release`),
  dispute: (id: string) => apiClient.post(`/escrow/${id}/dispute`),
  cancel: (id: string) => apiClient.post(`/escrow/${id}/cancel`),
  list: (email: string, status?: string) => apiClient.get('/escrow', { params: { email, status } }),
};

// Property Manager CRM + White Label (landlords, property managers).
export const propertyManagerService = {
  enroll: (payload?: { companyName?: string; phone?: string; role?: string; propertyCount?: number; propertyName?: string; address?: string; rentAmount?: number; petFee?: number; lateFee?: number; lateGraceDays?: number; utilities?: string[]; screeningEnabled?: boolean; backgroundCheckRequired?: boolean; paymentRemindersEnabled?: boolean; slug?: string; brandColor?: string; tagline?: string; businessType?: string }) => apiClient.post('/property-manager/enroll', payload || {}),
  getMe: () => apiClient.get('/property-manager/me'),
  updateProfile: (payload: any) => apiClient.patch('/property-manager/profile', payload),
  dashboard: () => apiClient.get('/property-manager/dashboard'),
  addProperty: (payload: any) => apiClient.post('/property-manager/properties', payload),
  addTenant: (payload: any) => apiClient.post('/property-manager/tenants', payload),
  screenTenant: (payload: { tenantEmail: string; tenantName?: string; source?: string; band?: string; state?: string }) => apiClient.post('/property-manager/screen', payload),
  addAppointment: (payload: { propertyId?: string; tenantEmail: string; tenantName?: string; startsAt: string; endsAt?: string; notes?: string }) => apiClient.post('/property-manager/appointments', payload),
  updateAppointment: (id: string, payload: { status?: string; notes?: string }) => apiClient.patch(`/property-manager/appointments/${id}`, payload),
  addLease: (payload: any) => apiClient.post('/property-manager/leases', payload),
  updateLease: (id: string, payload: { status?: string; notes?: string }) => apiClient.patch(`/property-manager/leases/${id}`, payload),
  addMaintenance: (payload: any) => apiClient.post('/property-manager/maintenance', payload),
  updateMaintenance: (id: string, payload: { status?: string; notes?: string }) => apiClient.patch(`/property-manager/maintenance/${id}`, payload),
  updateApplication: (id: string, payload: { status?: string; decisionNotes?: string }) => apiClient.patch(`/property-manager/applications/${id}`, payload),
  webhooks: () => apiClient.get('/property-manager/webhooks'),
  addWebhook: (payload: { url: string; events?: string[] }) => apiClient.post('/property-manager/webhooks', payload),
  deleteWebhook: (id: string) => apiClient.delete(`/property-manager/webhooks/${id}`),
  activity: () => apiClient.get('/property-manager/activity'),
  portal: (slug: string) => apiClient.get(`/property-manager/portal/${slug}`),
  // Property-specific
  units: (propertyId: string) => apiClient.get(`/property/units?propertyId=${propertyId}`),
  addUnit: (payload: any) => apiClient.post('/property/units', payload),
  rentPayments: (propertyId: string) => apiClient.get(`/property/rent-payments?propertyId=${propertyId}`),
  addRentPayment: (payload: any) => apiClient.post('/property/rent-payments', payload),
  inspections: (propertyId: string) => apiClient.get(`/property/inspections?propertyId=${propertyId}`),
  addInspection: (payload: any) => apiClient.post('/property/inspections', payload),
  financials: (propertyId: string) => apiClient.get(`/property/financials?propertyId=${propertyId}`),
  addFinancial: (payload: any) => apiClient.post('/property/financials', payload),
  financialSummary: (propertyId: string) => apiClient.get(`/property/financials/summary?propertyId=${propertyId}`),
  documents: (tenantEmail?: string) => apiClient.get(`/documents${tenantEmail ? `?tenantEmail=${tenantEmail}` : ''}`),
  uploadDocument: (payload: any) => apiClient.post('/documents', payload),
  deleteDocument: (id: string) => apiClient.delete(`/documents/${id}`),
  // AI Real Estate
  analyzeLease: (text: string) => apiClient.post('/ai/realestate/analyze-lease', { text }),
  maintenanceAdvice: (issue: string, propertyType?: string, budget?: string, urgency?: string) => apiClient.post('/ai/realestate/maintenance-advice', { issue, propertyType, budget, urgency }),
  marketInsights: (city: string, state?: string, propertyType?: string) => apiClient.post('/ai/realestate/market-insights', { city, state, propertyType }),
  generateDocument: (type: string, params: any) => apiClient.post('/ai/realestate/generate-document', { type, params }),
  propertyValuation: (payload: any) => apiClient.post('/ai/realestate/property-valuation', payload),
  aiChat: (message: string, context?: any) => apiClient.post('/ai/realestate/chat', { message, context }),
  // Booking.com hotel search
  searchHotels: (payload: any) => apiClient.post('/booking/search', payload),
  autocompleteLocation: (payload: any) => apiClient.post('/booking/autocomplete', payload),
  hotelDetails: (payload: any) => apiClient.post('/booking/details', payload),
  seedHotels: (payload: any) => apiClient.post('/booking/seed', payload),
};

// AI Real Estate Service (separate export)
export const aiRealEstateService = {
  analyzeLease: (text: string) => apiClient.post('/ai/realestate/analyze-lease', { text }),
  maintenanceAdvice: (issue: string, propertyType?: string, budget?: string, urgency?: string) => apiClient.post('/ai/realestate/maintenance-advice', { issue, propertyType, budget, urgency }),
  marketInsights: (city: string, state?: string, propertyType?: string) => apiClient.post('/ai/realestate/market-insights', { city, state, propertyType }),
  generateDocument: (type: string, params: any) => apiClient.post('/ai/realestate/generate-document', { type, params }),
  propertyValuation: (payload: any) => apiClient.post('/ai/realestate/property-valuation', payload),
  aiChat: (message: string, context?: any) => apiClient.post('/ai/realestate/chat', { message, context }),
  chat: (message: string, context?: any) => apiClient.post('/ai/realestate/chat', { message, context }),
  analyzeProperty: (payload: any) => apiClient.post('/ai/analyze-property', payload),
  analyzeInvestment: (payload: any) => apiClient.post('/ai/analyze-investment', payload),
  optimizeRent: (payload: any) => apiClient.post('/ai/optimize-rent', payload),
  matchProperties: (payload: any) => apiClient.post('/ai/match-properties', payload),
  screenTenant: (payload: any) => apiClient.post('/ai/screen-tenant', payload),
  generateListing: (payload: any) => apiClient.post('/ai/generate-listing', payload),
  maintenanceAssistant: (problem: string, propertyType?: string) => apiClient.post('/ai/maintenance', { problem, propertyType }),
};

// Tenant experience (tenant-facing endpoints).
export const tenantService = {
  portal: (slug: string) => apiClient.get(`/tenant/portal/${slug}`),
  apply: (payload: { slug: string; propertyId?: string; email: string; firstName?: string; lastName?: string; phone?: string; message?: string; desiredMoveIn?: string; monthlyIncome?: number }) => apiClient.post('/tenant/apply', payload),
  dashboard: () => apiClient.get('/tenant/dashboard'),
  applications: () => apiClient.get('/tenant/applications'),
  application: (id: string) => apiClient.get(`/tenant/applications/${id}`),
  documents: () => apiClient.get('/tenant/documents'),
  rentPayments: () => apiClient.get('/tenant/rent-payments'),
  payRent: (paymentId: string) => apiClient.post(`/property/rent/${paymentId}/pay`),
  get: (id: string) => apiClient.get(`/property-manager/tenants/${id}`),
};

// Generic CRM endpoints for sales/property management.
/**
 * CRM service.
 *
 * This previously advertised ~50 endpoints (`/crm/deals`, `/crm/campaigns`,
 * `/crm/sequences`, `/crm/ai/*`, …) that have never existed on the server. Every
 * one returned 404, and because callers wrapped the requests in
 * `.catch(() => ({ data: {} }))` the failures were invisible — the CRM simply
 * rendered empty. Only endpoints the server actually serves are listed here, so
 * a call that fails now fails loudly.
 *
 * Note there is no `businessId` parameter anywhere in this object: the server
 * resolves the caller's business from the auth token, so passing one was both
 * unnecessary and a way to address another business.
 */
/**
 * Subscription endpoints.
 *
 * `me` and `pricing` existed on the server and nothing in the client called either, so
 * no page could know what tier the account was on or what the tiers cost. Anything
 * gating on a paid plan was guessing — see utils/subscriptionTier.ts for what that
 * looked like in practice.
 */
/**
 * The merchant's OWN SMS provider (bring your own).
 *
 * Note there is no `businessId` parameter anywhere in here, and that is deliberate: the
 * server resolves the tenant from the verified session, so there is nothing for a caller
 * to point at someone else's account. An earlier version of this area took businessId from
 * a query string, which is the pattern the server no longer accepts.
 *
 * The credential is write-only. There is no read that returns it, so the UI never has a
 * secret to accidentally render, log, or put in a component's state after a re-mount.
 */
export const smsSettingsService = {
  /** Connection status. `connected: false` is a normal state, not an error. */
  get: () => apiClient.get('/settings/sms'),
  /** Verify against the provider, then store. Resolves even when verification fails. */
  connect: (payload: {
    provider: 'TWILIO' | 'VONAGE';
    fromNumber: string;
    accountSid?: string;
    authToken?: string;
    apiKey?: string;
    apiSecret?: string;
  }) => apiClient.post('/settings/sms', payload),
  /** Re-check a stored credential. */
  verify: () => apiClient.post('/settings/sms/verify'),
  /** Remove the connection and the stored ciphertext. */
  disconnect: () => apiClient.delete('/settings/sms'),
};

export const subscriptionService = {
  /** Authoritative tier + usage for the caller's business. */
  me: () => apiClient.get('/subscriptions/me'),
  /** Public price list, with `purchasable` so the UI can say "coming soon". */
  pricing: () => apiClient.get('/subscriptions/pricing'),
  checkout: (tier: string) => apiClient.post('/subscriptions/checkout', { tier }),
};

export const crmService = {
  // Enrollment
  enroll: (payload: {
    businessName: string;
    ownerName: string;
    serviceType: string;
    phone?: string;
    address?: string;
    // The server reissues the token on enrollment so its `businessId` claim matches the
    // business just created — see the note in crm.controller. The caller is responsible
    // for storing it; see store/authStore.enrollBusiness.
  }) => apiClient.post('/crm/enroll', payload),

  // Dashboard
  dashboard: () => apiClient.get('/crm/dashboard'),

  // Team
  employees: () => apiClient.get('/crm/employees'),
  addEmployee: (payload: {
    name: string;
    email?: string;
    phone?: string;
    role: string;
    payRate?: number;
    payType?: string;
  }) => apiClient.post('/crm/employees', payload),
  updateEmployee: (
    id: string,
    payload: Partial<{
      name: string;
      email: string;
      phone: string;
      role: string;
      payRate: number;
      payType: string;
      isActive: boolean;
    }>
  ) => apiClient.put(`/crm/employees/${id}`, payload),
  deleteEmployee: (id: string) => apiClient.delete(`/crm/employees/${id}`),

  // Clients
  clients: () => apiClient.get('/crm/clients'),
  addClient: (payload: {
    name: string;
    email?: string;
    phone?: string;
    address?: string;
    notes?: string;
  }) => apiClient.post('/crm/clients', payload),
  clientStage: (id: string) => apiClient.get(`/crm/clients/${id}/stage`),
  clientInvoices: (id: string) => apiClient.get(`/crm/clients/${id}/invoices`),

  // Jobs
  jobs: (params?: { status?: string; dateFrom?: string; dateTo?: string }) =>
    apiClient.get(`/crm/jobs${params ? '?' + new URLSearchParams(params as any).toString() : ''}`),
  addJob: (payload: {
    clientId: string;
    serviceType: string;
    scheduledDate: string;
    scheduledTime: string;
    durationMinutes?: number;
    address: string;
    notes?: string;
    price: number;
  }) => apiClient.post('/crm/jobs', payload),
  updateJobStatus: (id: string, status: string) => apiClient.patch(`/crm/jobs/${id}/status`, { status }),
  assignJob: (id: string, employeeId: string) => apiClient.post(`/crm/jobs/${id}/assign`, { employeeId }),
  checkIn: (id: string, latitude?: number, longitude?: number) =>
    apiClient.post(`/crm/jobs/${id}/checkin`, { latitude, longitude }),
  checkOut: (id: string) => apiClient.post(`/crm/jobs/${id}/checkout`),
  markNoShow: (id: string) => apiClient.post(`/crm/jobs/${id}/noshow`),

  // Money
  expenses: (params?: { category?: string; dateFrom?: string; dateTo?: string }) =>
    apiClient.get(`/crm/expenses${params ? '?' + new URLSearchParams(params as any).toString() : ''}`),
  addExpense: (payload: {
    category: string;
    amount: number;
    description: string;
    vendor?: string;
    date?: string;
  }) => apiClient.post('/crm/expenses', payload),
  payroll: (params?: { employeeId?: string; status?: string }) =>
    apiClient.get(`/crm/payroll${params ? '?' + new URLSearchParams(params as any).toString() : ''}`),
  addPayroll: (payload: {
    employeeId: string;
    periodStart: string;
    periodEnd: string;
    hoursWorked: number;
    jobsCompleted: number;
    grossPay: number;
    deductions?: number;
  }) => apiClient.post('/crm/payroll', payload),

  // Escrow & Milestone Quotes
  openJobEscrow: (jobId: string, payload: { amount: number; trustScore?: number; deadline?: string; rail?: 'CARD' | 'BANK' | 'SOLANA' }) =>
    apiClient.post(`/crm/jobs/${jobId}/escrow`, payload),
  releaseJobEscrow: (jobId: string) => apiClient.post(`/crm/jobs/${jobId}/escrow/release`),
  disputeJobEscrow: (jobId: string) => apiClient.post(`/crm/jobs/${jobId}/escrow/dispute`),
  jobEscrow: (jobId: string) => apiClient.get(`/crm/jobs/${jobId}/escrow`),
  createQuote: (payload: {
    clientId?: string;
    title: string;
    description?: string;
    totalAmount: number;
    currency?: string;
    milestones: Array<{ title: string; amount: number; description?: string; order: number }>;
    depositPercentage?: number;
  }) => apiClient.post('/crm/quotes', payload),
  getQuotes: () => apiClient.get('/crm/quotes'),
  getQuoteById: (quoteId: string) => apiClient.get(`/crm/quotes/${quoteId}`),

  // Invoices
  invoices: (params?: { status?: string }) =>
    apiClient.get(`/crm/invoices${params?.status ? '?status=' + params.status : ''}`),
  invoice: (id: string) => apiClient.get(`/crm/invoices/${id}`),
  addInvoice: (payload: {
    clientId: string;
    dateDue: string;
    lineItems: { description: string; amount: number }[];
    subtotal: number;
    notes?: string;
  }) => apiClient.post('/crm/invoices', payload),
  setInvoiceStatus: (id: string, status: string) => apiClient.patch(`/crm/invoices/${id}/status`, { status }),
  deleteInvoice: (id: string) => apiClient.delete(`/crm/invoices/${id}`),

  // Trust-aware alerts
  alerts: () => apiClient.get('/crm/alerts'),
  dismissAlert: (id: string) => apiClient.post(`/crm/alerts/${id}/dismiss`),
};

/**
 * Service Coordinator — AI-assisted dispatch & work-order system
 * Commercial roofing, HVAC, plumbing, electrical.
 */
export const coordinatorService = {
  getWorkOrders: (params?: { status?: string; priority?: string; issueType?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.status && params.status !== 'all') q.append('status', params.status);
    if (params?.priority && params.priority !== 'all') q.append('priority', params.priority);
    if (params?.issueType && params.issueType !== 'all') q.append('issueType', params.issueType);
    if (params?.search) q.append('search', params.search);
    const qs = q.toString();
    return apiClient.get(`/coordinator/work-orders${qs ? '?' + qs : ''}`);
  },
  getWorkOrder: (id: string) => apiClient.get(`/coordinator/work-orders/${id}`),
  createWorkOrder: (payload: any, idempotencyKey?: string) =>
    apiClient.post('/coordinator/work-orders', payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
  updateWorkOrder: (id: string, payload: any, idempotencyKey?: string) =>
    apiClient.patch(`/coordinator/work-orders/${id}`, payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
  assignTechnician: (id: string, payload: { technicianId: string; notifyWhatsApp?: boolean }, idempotencyKey?: string) =>
    apiClient.post(`/coordinator/work-orders/${id}/assign`, payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
  // The real revert behind Undo. Removing an assignment is a server-side
  // change, not a dismissed toast.
  unassignTechnician: (id: string, payload: { technicianId?: string }, idempotencyKey?: string) =>
    apiClient.post(`/coordinator/work-orders/${id}/unassign`, payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
  runAiTriage: (id: string, payload?: { commercialBuildingType?: string; roofSystem?: string }) =>
    apiClient.post(`/coordinator/work-orders/${id}/triage-ai`, payload || {}),
  // Point risk prediction. The response carries the feature vector the what-if
  // strip needs to place its sliders.
  predictWorkOrderRisk: (id: string) =>
    apiClient.post(`/coordinator/work-orders/${id}/predict`, {}),
  // Counterfactual range. The body is a per-feature delta in the feature's own
  // units, so "one more job today" is `{ schedule_density: 1 }`.
  simulateWorkOrderRisk: (id: string, perturbation: Record<string, number>) =>
    apiClient.post(`/coordinator/work-orders/${id}/simulate`, perturbation),
  addAttachment: (id: string, payload: { kind: 'photo' | 'report' | 'signature'; url: string }, idempotencyKey?: string) =>
    apiClient.post(`/coordinator/work-orders/${id}/attachments`, payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
  completeWorkOrder: (id: string, payload: { completionNotes: string; photoUrls?: string[]; readyForInvoice?: boolean }, idempotencyKey?: string) =>
    apiClient.post(`/coordinator/work-orders/${id}/complete`, payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
  getTechnicians: () => apiClient.get('/coordinator/technicians'),
  createTechnician: (payload: { name: string; phone: string; skills: string[]; active?: boolean }, idempotencyKey?: string) =>
    apiClient.post('/coordinator/technicians', payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
  getCustomers: () => apiClient.get('/coordinator/customers'),
  createCustomer: (payload: { name: string; email?: string; phone?: string; address?: string; notes?: string }, idempotencyKey?: string) =>
    apiClient.post('/coordinator/customers', payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
};

/**
 * Agentic Auto Repair Vertical — VIN Decoder, Bay Orders, Fair-Price Estimates,
 * US Supplemental Change Orders, and AI Vision Proof-of-Work DVI Photos.
 */
export const autoRepairService = {
  decodeVin: (vin: string) => apiClient.get(`/vehicles/decode-vin/${encodeURIComponent(vin.trim())}`),
  getOrders: () => apiClient.get('/auto-repair/orders'),
  createOrder: (payload: {
    vin: string;
    year?: number | null;
    make?: string | null;
    model?: string | null;
    licensePlate?: string;
    clientName: string;
    clientPhone: string;
    serviceType: string;
    odometerIn?: number | null;
    obdCodes?: string | string[];
  }) => apiClient.post('/auto-repair/orders', payload),
  updateStatus: (id: string, payload: { status: string; note?: string; odometerOut?: number | null }) =>
    apiClient.patch(`/auto-repair/orders/${id}/status`, payload),
  submitEstimate: (
    id: string,
    payload: {
      items: Array<{ serviceKey?: string; description: string; partName?: string; partCost: number; laborHours: number; laborRate: number }>;
      depositPercent?: number;
      taxRatePct?: number;
      shopSuppliesFee?: number;
      odometerIn?: number | null;
      odometerOut?: number | null;
      obdCodes?: string[];
    }
  ) => apiClient.post(`/auto-repair/orders/${id}/estimate`, payload),
  addChangeOrder: (
    id: string,
    payload: {
      items: Array<{ serviceKey?: string; description: string; partName?: string; partCost: number; laborHours: number; laborRate: number }>;
      reason: string;
      depositPercent?: number;
    }
  ) => apiClient.post(`/auto-repair/orders/${id}/change-order`, payload),
  uploadPhotos: (
    id: string,
    photos: Array<{ kind: 'before' | 'after' | 'inspection'; url: string; label?: string }>
  ) => apiClient.post(`/auto-repair/orders/${id}/photos`, { photos }),
  uploadCameraPhoto: (
    id: string,
    payload: { kind: 'before' | 'after' | 'inspection'; label?: string; base64Data: string; mimeType?: string }
  ) => apiClient.post(`/auto-repair/orders/${id}/upload-photo`, payload),
};

/**
 * Contact OS — the sales pipeline.
 *
 * Serves `/contact`, which is where leads, deals and activities actually live.
 * `crmService` (above) is the operational CRM: clients, jobs, payroll, expenses.
 * They are different surfaces and were being conflated.
 *
 * `SalesCRMPage` previously called 39 methods on `crmService` for this data —
 * contacts, deals, campaigns, sequences, tickets, AI insights and so on. None of
 * them existed. Every call threw, and because each was wrapped in a
 * `.catch(() => fallback)` the page rendered a complete, plausible, permanently
 * empty HubSpot. The five operations below are the ones the backend genuinely
 * implements; everything else in that page is not built.
 */
export const contactOsService = {
  // Leads / contacts
  contacts: () => apiClient.get('/contact/contacts'),
  createContact: (payload: {
    name: string;
    email?: string;
    phone?: string;
    company?: string;
    source?: string;
    notes?: string;
    value?: number;
    stage?: string;
  }) => apiClient.post('/contact/contacts', payload),
  updateContact: (id: string, payload: Partial<{
    name: string; email: string; phone: string; company: string;
    stage: string; notes: string; value: number | null;
  }>) => apiClient.put(`/contact/contacts/${id}`, payload),
  deleteContact: (id: string) => apiClient.delete(`/contact/contacts/${id}`),
  setLeadStage: (id: string, stage: string) =>
    apiClient.put(`/contact/leads/${id}/stage`, { stage }),

  // Deals
  deals: () => apiClient.get('/contact/deals'),
  createDeal: (payload: { leadId: string; title: string; amount: number; stage?: string; closeDate?: string }) =>
    apiClient.post('/contact/deals', payload),
  updateDeal: (id: string, payload: Partial<{ title: string; amount: number; stage: string; closeDate: string | null }>) =>
    apiClient.put(`/contact/deals/${id}`, payload),
  getDeal: (id: string) => apiClient.get(`/contact/deals`),

  // Activities
  activities: (leadId: string) => apiClient.get(`/contact/contacts/${leadId}/activities`),
  createActivity: (payload: { leadId: string; type: string; content?: string; dueAt?: string }) =>
    apiClient.post('/contact/activities', payload),

  stats: () => apiClient.get('/contact/stats'),
};

/**
 * Business OS — the unified cross-layer surface.
 *
 * One call returns every installed module's contribution plus a merged timeline,
 * so a dashboard does not have to fan out itself (and cannot end up disagreeing
 * with itself about the same number).
 */
export type ModuleStatus = 'ok' | 'empty' | 'unavailable' | 'error';

export interface ModuleFactsDto {
  counts: Record<string, number | null>;
  money: Record<string, { gross: number; net: number; outstanding: number; currency: string }>;
  series?: { key: string; points: { t: string; v: number }[] }[];
}

export interface PulseDto {
  businessId: string;
  serviceBusinessId: string | null;
  generatedAt: string;
  range: { from: string; to: string };
  modules: { id: string; status: ModuleStatus; reason?: string; facts?: ModuleFactsDto }[];
  totals: {
    revenue: number;
    cost: number;
    margin: number;
    outstanding: number;
    currency: string;
    /** True when a module failed and was excluded from the totals. */
    partial: boolean;
  };
  trust: {
    available: boolean;
    passportId?: string;
    level?: string | null;
    overall?: number | null;
    verified?: boolean;
    fraudFlag?: boolean;
    scoped?: { dimension: string; score: number | null; sampleSize: number | null }[];
  };
  timeline: {
    at: string;
    moduleId: string;
    kind: string;
    subject?: { id: string; label: string; href?: string };
    summary: string;
    impact?: { trustDelta?: number; amount?: number; currency?: string };
  }[];
  flows: { capitalRaised: number; settledPayments: number; treasuryTotal: number };
}

export interface ModuleCatalogueDto {
  modules: {
    id: string;
    key: string;
    label: string;
    blurb: string;
    requires: string[];
    installed: boolean;
    satisfiable: boolean;
    requiresInstalled: string[];
  }[];
}

export const businessOsService = {
  modules: () => apiClient.get<ModuleCatalogueDto>('/business-os/modules'),
  pulse: (params?: { range?: string; from?: string; to?: string }) =>
    apiClient.get<PulseDto>(
      `/business-os/pulse${params ? '?' + new URLSearchParams(params as any).toString() : ''}`
    ),
  timeline: (params?: { range?: string; limit?: number }) =>
    apiClient.get<PulseDto['timeline']>(
      `/business-os/timeline${params ? '?' + new URLSearchParams(params as any).toString() : ''}`
    ),
  moduleFacts: (key: string, params?: { range?: string }) =>
    apiClient.get(`/business-os/modules/${key}/facts${params?.range ? '?range=' + params.range : ''}`),
  installModule: (key: string) => apiClient.post(`/business-os/modules/${key}/install`),
  uninstallModule: (key: string) => apiClient.post(`/business-os/modules/${key}/uninstall`),
  health: () => apiClient.get('/business-os/health'),
};

// Real-estate court screening (CourtListener eviction / litigation).
export const courtCheckService = {
  // On-demand screen of both parties of a reservation.
  screenBooking: (reservationId: string) =>
    apiClient.post('/realestate/screen-booking', { reservationId }),
  // Fetch persisted screening results for a reservation.
  getByReservation: (reservationId: string) =>
    apiClient.get(`/realestate/court-checks/${reservationId}`),
  // Direct name-based CourtListener search (for demo / on-demand checks).
  courtCheckByName: (name: string, state?: string, options?: {
    court?: string;
    dateFiledAfter?: string;
    dateFiledBefore?: string;
    docketNumber?: string;
    partyName?: string;
    attorneyName?: string;
  }) => apiClient.post('/realestate/court-check', { name, state, role: 'TENANT', ...options }),
  // Pakistan trust screening (BackgroundCheck-based; CourtListener is US-only).
  pakScreen: (payload: {
    businessId?: string;
    customerId?: string;
    landlordName?: string;
    tenantName?: string;
    landlordNtn?: string;
    tenantNtn?: string;
    reservationId?: string;
  }) => apiClient.post('/realestate/pak-screen', payload),
};

export const promoService = {
  stats: () => apiClient.get('/promo/stats'),
  listAmbassadors: (params?: { workType?: string; minReputation?: number; active?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.workType) q.set('workType', params.workType);
    if (params?.minReputation) q.set('minReputation', String(params.minReputation));
    if (params?.active !== undefined) q.set('active', String(params.active));
    return apiClient.get(`/promo/ambassadors?${q.toString()}`);
  },
  getAmbassador: (id: string) => apiClient.get(`/promo/ambassadors/${id}`),
  createAmbassador: (payload: any) => apiClient.post('/promo/ambassadors', payload),
  listJobs: (params?: { workType?: string; status?: string; brandId?: string }) => {
    const q = new URLSearchParams();
    if (params?.workType) q.set('workType', params.workType);
    if (params?.status) q.set('status', params.status);
    if (params?.brandId) q.set('brandId', params.brandId);
    return apiClient.get(`/promo/jobs?${q.toString()}`);
  },
  getJob: (id: string) => apiClient.get(`/promo/jobs/${id}`),
  createJob: (payload: any) => apiClient.post('/promo/jobs', payload),
  updateJobStatus: (id: string, status: string) => apiClient.patch(`/promo/jobs/${id}/status`, { status }),
  listSubmissions: (params?: { jobId?: string; ambassadorId?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.jobId) q.set('jobId', params.jobId);
    if (params?.ambassadorId) q.set('ambassadorId', params.ambassadorId);
    if (params?.status) q.set('status', params.status);
    return apiClient.get(`/promo/submissions?${q.toString()}`);
  },
  createSubmission: (payload: any) => apiClient.post('/promo/submissions', payload),
  updateSubmissionStatus: (id: string, status: string, reviewNotes?: string) => apiClient.patch(`/promo/submissions/${id}/status`, { status, reviewNotes }),
  listReviews: (params?: { workType?: string; verified?: boolean; minRating?: number }) => {
    const q = new URLSearchParams();
    if (params?.workType) q.set('workType', params.workType);
    if (params?.verified !== undefined) q.set('verified', String(params.verified));
    if (params?.minRating) q.set('minRating', String(params.minRating));
    return apiClient.get(`/promo/reviews?${q.toString()}`);
  },
  createReview: (payload: any) => apiClient.post('/promo/reviews', payload),
  generateCommitment: (payload: any) => apiClient.post('/promo/zk/commitment', payload),
  verifyCommitment: (payload: any) => apiClient.post('/promo/zk/verify', payload),
  generateWorkProof: (payload: any) => apiClient.post('/promo/zk/work-proof', payload),
  // Payout & earnings
  submitWork: (payload: any) => apiClient.post('/promo/payout/submit-work', payload),
  acceptAndPay: (payload: any) => apiClient.post('/promo/payout/accept-and-pay', payload),
  submitReview: (payload: any) => apiClient.post('/promo/payout/review', payload),
  getEarnings: (ambassadorId: string) => apiClient.get(`/promo/payout/earnings/${ambassadorId}`),
  fundJob: (payload: any) => apiClient.post('/promo/payout/fund-job', payload),
  connectWallet: (ambassadorId: string, walletAddress: string) => apiClient.post(`/promo/ambassadors/${ambassadorId}/connect-wallet`, { walletAddress }),
  getMintStatus: (ambassadorId: string) => apiClient.get(`/promo/payout/mint-status/${ambassadorId}`),
};

export const businessImportService = {
  searchAndImport: (params: { query: string; location?: string; radius?: number; type?: string }) =>
    apiClient.post('/businesses/import/search', params),
  importByPlaceId: (placeId: string) =>
    apiClient.post('/businesses/import/place', { placeId }),
  bulkImport: (params: { cities?: string[]; type?: string }) =>
    apiClient.post('/businesses/import/bulk', params),
  getStatus: () => apiClient.get('/businesses/import/status'),
};

export const partnerRewardsService = {
  listOffers: (params?: { category?: string; businessId?: string }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.businessId) q.set('businessId', params.businessId);
    return apiClient.get(`/rewards/offers?${q.toString()}`);
  },
  getOffer: (id: string) => apiClient.get(`/rewards/offers/${id}`),
  redeem: (id: string) => apiClient.post(`/rewards/offers/${id}/redeem`),
  confirmRedemption: (code: string, purchaseAmount: number) =>
    apiClient.post(`/rewards/rewards/${code}/confirm`, { purchaseAmount }),
  getMyRewards: () => apiClient.get('/rewards/rewards'),
  verifyCode: (code: string) => apiClient.get(`/rewards/rewards/verify/${code}`),
  // Partner endpoints
  createOffer: (payload: any) => apiClient.post('/rewards/partner/offers', payload),
  getPartnerOffers: () => apiClient.get('/rewards/partner/offers'),
  getPartnerAnalytics: (businessId: string) =>
    apiClient.get('/rewards/partner/analytics', { params: { businessId } }),
  getStats: () => apiClient.get('/rewards/stats'),
};

export const venuesService = {
  search: (params: { lat: number; lng: number; q?: string; category?: string; radius?: number; limit?: number }) => {
    const query = new URLSearchParams({ ...params } as any).toString();
    return fetch(`${API_HOST}/api/v1/venues/search?${query}`).then(r => r.json());
  },
  getDetails: (source: string, id: string) => fetch(`${API_HOST}/api/v1/venues/${source}/${id}`).then(r => r.json()),
  getReviews: (source: string, id: string) => fetch(`${API_HOST}/api/v1/venues/reviews/${source}/${id}`).then(r => r.json()),
  getPhotos: (source: string, id: string) => fetch(`${API_HOST}/api/v1/venues/photos/${source}/${id}`).then(r => r.json()),
  getMenu: (name: string, lat?: number, lng?: number) => {
    const params = new URLSearchParams({ name, ...(lat && lng ? { lat: lat.toString(), lng: lng.toString() } : {}) } as any);
    return fetch(`${API_HOST}/api/v1/venues/menu?${params}`).then(r => r.json());
  },
};

export const freightService = {
  listLoads: (params?: any) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.shipperId) q.set('shipperId', params.shipperId);
    if (params?.originCity) q.set('originCity', params.originCity);
    if (params?.destCity) q.set('destCity', params.destCity);
    if (params?.cargoType) q.set('cargoType', params.cargoType);
    if (params?.minWeight) q.set('minWeight', params.minWeight);
    if (params?.maxWeight) q.set('maxWeight', params.maxWeight);
    if (params?.pickupDate) q.set('pickupDate', params.pickupDate);
    return apiClient.get(`/freight/loads?${q.toString()}`);
  },
  getLoad: (id: string) => apiClient.get(`/freight/loads/${id}`),
  createLoad: (payload: any) => apiClient.post('/freight/loads', payload),
  updateLoadStatus: (id: string, status: string, location?: string) => apiClient.patch(`/freight/loads/${id}/status`, { status, location }),
  placeBid: (payload: any) => apiClient.post('/freight/bids', payload),
  acceptBid: (id: string) => apiClient.post(`/freight/bids/${id}/accept`),
  rejectBid: (id: string) => apiClient.post(`/freight/bids/${id}/reject`),
  addTracking: (id: string, payload: any) => apiClient.post(`/freight/loads/${id}/tracking`, payload),
  getTracking: (id: string) => apiClient.get(`/freight/loads/${id}/tracking`),
  uploadDocument: (payload: any) => apiClient.post('/freight/documents', payload),
  getDocuments: (loadId?: string, carrierId?: string) => {
    const q = new URLSearchParams();
    if (loadId) q.set('loadId', loadId);
    if (carrierId) q.set('carrierId', carrierId);
    return apiClient.get(`/freight/documents?${q.toString()}`);
  },
  sendMessage: (payload: any) => apiClient.post('/freight/messages', payload),
  getMessages: (loadId: string) => apiClient.get(`/freight/messages/${loadId}`),
  createEscrow: (payload: any) => apiClient.post('/freight/escrow', payload),
  fundEscrow: (loadId: string) => apiClient.post(`/freight/escrow/${loadId}/fund`),
  releaseEscrow: (loadId: string) => apiClient.post(`/freight/escrow/${loadId}/release`),
  disputeEscrow: (loadId: string, reason: string) => apiClient.post(`/freight/escrow/${loadId}/dispute`, { reason }),
  purchaseInsurance: (payload: any) => apiClient.post('/freight/insurance', payload),
  getInsurance: (loadId: string) => apiClient.get(`/freight/insurance/${loadId}`),
  createScorecard: (payload: any) => apiClient.post('/freight/scorecards', payload),
  listCarriers: (params?: any) => {
    const q = new URLSearchParams();
    if (params?.verified) q.set('verified', 'true');
    if (params?.state) q.set('state', params.state);
    if (params?.equipmentType) q.set('equipmentType', params.equipmentType);
    return apiClient.get(`/freight/carriers?${q.toString()}`);
  },
  getCarrier: (id: string) => apiClient.get(`/freight/carriers/${id}`),
  createCarrierProfile: (payload: any) => apiClient.post('/freight/carriers', payload),
  verifyCarrier: (id: string) => apiClient.patch(`/freight/carriers/${id}/verify`),
  updateAvailability: (id: string, payload: any) => apiClient.patch(`/freight/carriers/${id}/availability`, payload),
  createRateCard: (payload: any) => apiClient.post('/freight/rate-cards', payload),
  getRateCards: (carrierId: string) => apiClient.get(`/freight/rate-cards/${carrierId}`),
  getStats: () => apiClient.get('/freight/stats'),
  getCarrierStats: (carrierId: string) => apiClient.get(`/freight/stats/${carrierId}`),
};

export const promotionsService = {
  listPromotions: (params?: { businessId?: string; active?: boolean; segment?: string }) => {
    const q = new URLSearchParams();
    if (params?.businessId) q.set('businessId', params.businessId);
    if (params?.active) q.set('active', 'true');
    if (params?.segment) q.set('segment', params.segment);
    return apiClient.get(`/promotions/promotions?${q.toString()}`);
  },
  getAvailable: () => apiClient.get('/promotions/promotions/available'),
  redeem: (id: string) => apiClient.post(`/promotions/promotions/${id}/redeem`),
  usePromotion: (code: string, purchaseAmount: number) =>
    apiClient.post(`/promotions/promotions/use/${code}`, { purchaseAmount }),
  getMyRedemptions: () => apiClient.get('/promotions/promotions/my'),
  // Vendor endpoints
  createPromotion: (payload: any) => apiClient.post('/promotions/vendor/promotions', payload),
  getMyPromotions: () => apiClient.get('/promotions/vendor/promotions'),
  getVendorAnalytics: (businessId: string) =>
    apiClient.get(`/promotions/vendor/analytics?businessId=${businessId}`),
  // Loyalty
  getMembership: (businessId: string) => apiClient.get(`/promotions/loyalty/${businessId}`),
  redeemPoints: (businessId: string, points: number) =>
    apiClient.post(`/promotions/loyalty/${businessId}/redeem`, { points }),
};

export default apiClient;

// AI Advanced Service
export const aiAdvancedService = {
  propertyIntelligence: (payload: any) => apiClient.post('/ai/advanced/property-intelligence', payload),
  scenarioPlanner: (payload: any) => apiClient.post('/ai/advanced/scenario-planner', payload),
  portfolioAnalyzer: (payload: any) => apiClient.post('/ai/advanced/portfolio-analyzer', payload),
  tenantIntelligence: (payload: any) => apiClient.post('/ai/advanced/tenant-intelligence', payload),
  marketIntelligence: (payload: any) => apiClient.post('/ai/advanced/market-intelligence', payload),
  maintenancePredictor: (payload: any) => apiClient.post('/ai/advanced/maintenance-predictor', payload),
};

// Nightlife Venues Service
export const nightlifeVenuesService = {
  search: (params: { city?: string; type?: string; genre?: string; amenities?: string[]; priceRange?: string; limit?: number; offset?: number }) => {
    const q = new URLSearchParams();
    if (params.city) q.set('city', params.city);
    if (params.type) q.set('type', params.type);
    if (params.genre) q.set('genre', params.genre);
    if (params.amenities?.length) q.set('amenities', params.amenities.join(','));
    if (params.priceRange) q.set('priceRange', params.priceRange);
    if (params.limit) q.set('limit', String(params.limit));
    if (params.offset) q.set('offset', String(params.offset));
    return apiClient.get(`/nightlife/venues?${q.toString()}`);
  },
  getDetails: (id: string) => apiClient.get(`/nightlife/venues/${id}`),
  getReviews: (id: string) => apiClient.get(`/nightlife/venues/${id}/reviews`),
  getEvents: (id: string) => apiClient.get(`/nightlife/venues/${id}/events`),
  getTables: (id: string) => apiClient.get(`/nightlife/venues/${id}/tables`),
  getBottles: (id: string) => apiClient.get(`/nightlife/venues/${id}/bottles`),
  joinGuestList: (id: string, data: { name: string; partySize: number; date: string }) =>
    apiClient.post(`/nightlife/venues/${id}/guest-list`, data),
};

// Nightlife Bookings Service
export const nightlifeBookingService = {
  create: (data: {
    venueId: string;
    tableId?: string;
    bottleId?: string;
    guestName: string;
    guestEmail: string;
    guestPhone: string;
    partySize: number;
    date: string;
    specialRequests?: string;
    promoCode?: string;
    depositPercent: number;
  }) => apiClient.post('/nightlife/bookings', data),
  getMyBookings: (params?: { status?: string; from?: string; to?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.from) q.set('from', params.from);
    if (params?.to) q.set('to', params.to);
    return apiClient.get(`/nightlife/bookings/me${q.toString() ? `?${q.toString()}` : ''}`);
  },
  getBooking: (id: string) => apiClient.get(`/nightlife/bookings/${id}`),
  cancelBooking: (id: string) => apiClient.post(`/nightlife/bookings/${id}/cancel`),
  getQRCode: (id: string) => apiClient.get(`/nightlife/bookings/${id}/qr`),
};

// Promoter Service
export const promoterService = {
  getDashboard: () => apiClient.get('/promoter/dashboard'),
  getReferralLink: () => apiClient.get('/promoter/referral-link'),
  getStats: () => apiClient.get('/promoter/stats'),
  getRecentBookings: () => apiClient.get('/promoter/bookings'),
  getWallet: () => apiClient.get('/promoter/wallet'),
  withdraw: (data: { amount: number; method?: string; destination?: string }) =>
    apiClient.post('/promoter/withdraw', data),
  getLeaderboard: (limit?: number) =>
    apiClient.get(`/promoter/leaderboard${limit ? `?limit=${limit}` : ''}`),
  getTier: () => apiClient.get('/promoter/tier'),
  getActivePromoCode: () => apiClient.get('/promoter/promo-code'),
};

// Guest List Service
export const guestListService = {
  getMyEntries: (params?: { status?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    return apiClient.get(`/guest-list/me${q.toString() ? `?${q.toString()}` : ''}`);
  },
  join: (venueId: string, data: { name: string; partySize: number; date: string }) =>
    apiClient.post(`/guest-list/${venueId}`, data),
  cancel: (entryId: string) => apiClient.post(`/guest-list/${entryId}/cancel`),
  getQRCode: (entryId: string) => apiClient.get(`/guest-list/${entryId}/qr`),
};

// Notifications Service
export const notificationsService = {
  getNotifications: (email: string, limit?: number) =>
    apiClient.get(`/notifications`, { params: { email, limit } }),
  markRead: (ids: string[]) =>
    apiClient.post('/notifications/read', { ids }),
};

// Team management service
export const teamService = {
  listMembers: () => apiClient.get('/team/members'),
  invite: (payload: { email: string; firstName?: string; lastName?: string; role?: string }) =>
    apiClient.post('/team/invite', payload),
  updateRole: (memberId: string, role: string) =>
    apiClient.patch(`/team/members/${memberId}/role`, { role }),
  remove: (memberId: string) => apiClient.delete(`/team/members/${memberId}`),
};

// Webhook service
export const webhookService = {
  list: () => apiClient.get('/team/webhooks'),
  create: (payload: { url: string; events: string[]; secret?: string }) =>
    apiClient.post('/team/webhooks', payload),
  update: (webhookId: string, payload: { url?: string; events?: string[]; isActive?: boolean }) =>
    apiClient.patch(`/team/webhooks/${webhookId}`, payload),
  delete: (webhookId: string) => apiClient.delete(`/team/webhooks/${webhookId}`),
};

// Document AI service
export const documentAIService = {
  analyze: (payload: { fileName: string; textContent: string; documentType: string; fileUrl?: string }) =>
    apiClient.post('/documents/analyze', payload),
  history: () => apiClient.get('/documents/analyses'),
};

// User Profile / Trust Passport service
export const userProfileService = {
  getProfile: () => apiClient.get('/profile/me'),
  updateProfile: (data: Record<string, unknown>) => apiClient.patch('/profile/me', data),
  getPublicProfile: (username: string) => apiClient.get(`/profile/${encodeURIComponent(username)}`),
  getPublicAttestations: (username: string, page = 1, limit = 20) =>
    apiClient.get(`/trust/resolve/${encodeURIComponent(username)}`, { params: { page, limit } }),
  getPublicActivity: (username: string, page = 1, limit = 20) =>
    apiClient.get(`/trust/resolve/${encodeURIComponent(username)}`, { params: { page, limit } }),
  createSocialLink: (data: { platform: string; url: string; displayName?: string }) =>
    apiClient.patch('/profile/me', { socialLinks: { [data.platform.toLowerCase()]: data.url } }),
  updateSocialLink: (_id: string, data: Record<string, unknown>) => apiClient.patch('/profile/me', data),
  verifySocialLink: (id: string) => apiClient.get(`/profile/me`, { params: { verifyLink: id } }),
  deleteSocialLink: (id: string) => apiClient.patch('/profile/me', { socialLinks: { [id]: '' } }),
  reorderSocialLinks: (ids: string[]) => apiClient.patch('/profile/me', { socialLinkOrder: ids }),
  createPortfolioItem: (data: { title: string; description?: string; mediaUrl?: string; linkUrl?: string }) =>
    apiClient.patch('/profile/me', { portfolioItems: [data] }),
  updatePortfolioItem: (_id: string, data: Record<string, unknown>) => apiClient.patch('/profile/me', data),
  deletePortfolioItem: (_id: string) => apiClient.patch('/profile/me', { portfolioItems: [] }),
  reorderPortfolioItems: (ids: string[]) => apiClient.patch('/profile/me', { portfolioOrder: ids }),
};

/**
 * Pull-based Privy trust-band sync.
 *
 * Privy webhooks are Enterprise-only, so the server cannot be pushed events.
 * Instead it verifies the Privy access token we hand it, re-reads our identity
 * from Privy and records the resulting band. Requires an authenticated Pabandi
 * session (the interceptor attaches it) — the score is written to *that* user.
 */
export const privyTrustService = {
  sync: (privyAccessToken: string) => apiClient.post('/privy/sync', { privyAccessToken }),
  rules: () => apiClient.get('/privy/trust-band-rules'),
  attestationKey: () => apiClient.get('/privy/attestation-key'),
  verifyAttestation: (attestation: Record<string, unknown>) =>
    apiClient.post('/privy/verify-attestation', { attestation }),
  verifySdJwt: (sdJwtPresentation: string) =>
    apiClient.post('/privy/verify-sd-jwt', { presentation: sdJwtPresentation, sdJwtPresentation }),
  listAgentWallets: () => apiClient.get('/privy/agent-wallets'),
  provisionAgentWallet: (data: {
    agentName: string;
    maxPerTransactionUsdc: number;
    dailyBudgetUsdc: number;
    expiresInHours: number;
  }) => apiClient.post('/privy/agent-wallets/provision', data),
  generateMcpAgentKey: () => apiClient.post('/agents/generate-key', {}),
  quoteMcpTopup: (amountUsdc: number, apiKey?: string) =>
    apiClient.post('/billing/mcp-topup/quote', { amountUsdc, apiKey }),
  confirmMcpTopup: (data: {
    amountUsdc: number;
    txHash: string;
    apiKey?: string;
    fromWallet?: string;
    referenceId?: string;
  }) => apiClient.post('/billing/mcp-topup/confirm', data),
  quoteTrustDossier: (businessId: string) =>
    apiClient.post('/billing/trust-dossier/quote', { businessId }),
  unlockTrustDossier: (data: {
    businessId: string;
    txHash?: string;
    fromWallet?: string;
    referenceId?: string;
  }) => apiClient.post('/billing/trust-dossier/unlock', data),
  testMcpToolCall: (toolName: string, args: Record<string, unknown>, apiKey?: string) => {
    const mcpUrl = `${API_BASE_URL.replace(/\/api\/v1\/?$/, '')}/mcp`;
    return axios.post(
      mcpUrl,
      {
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/call',
        params: { name: toolName, arguments: args },
      },
      {
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
      }
    );
  },
};
