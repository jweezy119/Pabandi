import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authService, crmService } from '../services/api';
import { syncBusinessId } from '../utils/businessContext';

export type ProfileType = 'SOLO_BUILDER' | 'CLIENT' | 'SERVICE_BUSINESS';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  name?: string;
  username?: string | null;
  phone?: string;
  location?: string | null;
  role: string;
  profileType?: ProfileType | null;
  /**
   * The tenant every ContactOS query is scoped by. ContactOS pages read this
   * directly, and it is mirrored into localStorage by syncBusinessId() — see
   * the comment on that function for why there are two copies.
   */
  businessId?: string | null;
  business?: { id: string; name?: string } | null;
  profilePictureUrl?: string;
  reliabilityScore?: number;
  trustScore?: number;
  disputeRate?: number;
  verificationTier?: string;
  isEmailVerified?: boolean;
  commerceScore?: number;
  hospitalityScore?: number;
  appointmentScore?: number;
  freelanceScore?: number;
  encryptedDietaryData?: string;
  walletAddress?: string;
  preferredMode?: 'business' | 'personal';
}

interface WalletState {
  address: string | null;
  type: 'phantom' | 'metamask' | null;
  pabBalance: number;
  totalEarned: number;
}

interface AuthState {
  user: User | null;
  token: string | null;
  /**
   * Long-lived session credential (30d server-side). The access token above is
   * short-lived, so without this an expired access token means a dead session
   * even though the server would happily reissue one. See refreshSession().
   */
  refreshToken: string | null;
  isAuthenticated: boolean;
  wallet: WalletState;
  login: (email: string, password: string) => Promise<void>;
  loginWithWallet: (walletAddress: string, signature: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
  clearSession: () => void;
  setUser: (user: User) => void;
  setToken: (token: string) => void;
  setAuth: (user: User, token: string, refreshToken?: string) => void;
  /**
   * Trade the refresh token for a new access token, keeping the session alive.
   * Resolves false when there is nothing to trade or the server refuses it; the
   * caller decides what a failure means. It deliberately does NOT log out:
   * a failed refresh while offline is not the same statement as "this account
   * is signed out", and clearing the session on a flaky network is how users
   * get silently ejected from the app.
   */
  refreshSession: () => Promise<boolean>;
  connectWallet: (address: string, type: 'phantom' | 'metamask') => void;
  disconnectWallet: () => void;
  setPabBalance: (balance: number, totalEarned?: number) => void;
  fetchWalletData: () => Promise<void>;
  updateProfile: (updatedUser: Partial<User>) => void;
  toggleMode: (mode: 'business' | 'personal') => Promise<void>;

  enrollBusiness: (payload: {
    businessName: string;
    ownerName: string;
    serviceType: string;
    phone?: string;
    address?: string;
  }) => Promise<unknown>;
}

interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role?: string;
  businessName?: string;
  googlePlaceId?: string;
  vertical?: string;
  fiverrUrl?: string;
  upworkUrl?: string;
  refCode?: string;
}

const LOGGED_OUT_FLAG = 'pabandi_logged_out';

const markLoggedOut = () => {
  if (typeof localStorage !== 'undefined') localStorage.setItem(LOGGED_OUT_FLAG, '1');
};

const clearLoggedOutFlag = () => {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(LOGGED_OUT_FLAG);
};

export const hasLoggedOutFlag = (): boolean => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(LOGGED_OUT_FLAG) === '1';
  } catch {
    return false;
  }
};

/**
 * Monotonic session counter, kept outside the store so it is not persisted and
 * so the fixture objects in tests do not have to carry it.
 *
 * logout() bumps it. Any refresh that captured the old value discards its
 * result when it resolves, which is what stops a slow /auth/refresh from
 * writing a new access token back after the user has signed out — the
 * "logged back in immediately" failure.
 *
 * A separate localStorage marker prevents Telegram's zero-click
 * `initData` auth from resurrecting the session after an explicit logout.
 * Telegram can re-sign the same login on every app open, so the only reliable
 * way to honour "sign out" there is to remember that the user asked to be
 * signed out and require an explicit tap.
 */
let sessionEpoch = 0;
export const getSessionEpoch = () => sessionEpoch;
const bumpSessionEpoch = () => {
  sessionEpoch += 1;
  return sessionEpoch;
};

const defaultWallet: WalletState = {
  address: null,
  type: null,
  pabBalance: 0,
  totalEarned: 0,
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      wallet: { ...defaultWallet },
      login: async (email: string, password: string) => {
        const response = await authService.login(email, password);
        const payload = response.data?.data ?? response.data; // support both shapes
        // Mirror the tenant for the ContactOS pages that read it from
        // localStorage. See utils/businessContext.ts for why both copies exist.
        syncBusinessId(payload.user?.businessId ?? payload.user?.business?.id);
        clearLoggedOutFlag();
        set({
          user: payload.user,
          token: payload.token,
          refreshToken: payload.refreshToken ?? get().refreshToken,
          isAuthenticated: true,
        });
      },
      loginWithWallet: async (walletAddress: string, signature: string) => {
        const response = await authService.verifyWalletLogin({ walletAddress, signature });
        const payload = response.data?.data ?? response.data;
        syncBusinessId(payload.user?.businessId ?? payload.user?.business?.id);
        clearLoggedOutFlag();
        set({
          user: payload.user,
          token: payload.token,
          refreshToken: payload.refreshToken ?? get().refreshToken,
          isAuthenticated: true,
        });
      },
      register: async (data: RegisterData) => {
        const response = await authService.register(data);
        const payload = response.data?.data ?? response.data; // support both shapes
        syncBusinessId(payload.user?.businessId ?? payload.user?.business?.id);
        clearLoggedOutFlag();
        set({
          user: payload.user,
          token: payload.token,
          refreshToken: payload.refreshToken ?? get().refreshToken,
          isAuthenticated: true,
        });
      },
      // Drops every credential the app uses to consider itself signed in. No
      // network call: the caller decides whether the server should also revoke
      // (logoutUser does), and this must work when the refresh token is dead.
      clearSession: () => {
        bumpSessionEpoch();
        if (typeof localStorage !== 'undefined') {
          // Older builds wrote these and App.tsx reads them on mount.
          localStorage.removeItem('pabandi_token');
          localStorage.removeItem('pabandi_user');
          // Remember the explicit sign-out so Telegram's zero-click auth
          // cannot silently put the user back in on the next open.
          markLoggedOut();
        }
        set({
          user: null,
          token: null,
          refreshToken: null,
          isAuthenticated: false,
          wallet: { ...defaultWallet },
        });
        syncBusinessId(null);
      },
      logout: () => {
        get().clearSession();
      },
      // Every caller that replaces the user (onboarding, OTP verification,
      // enrollment, mode switches) goes through here. Mirroring the tenant at
      // this single point fixes the post-onboarding blank CRM pages caused by
      // localStorage.businessId never being written.
      setUser: (user: User) => {
        syncBusinessId((user as any)?.businessId ?? (user as any)?.business?.id);
        set({ user });
      },
      setToken: (token: string) => {
        // An empty token (a component re-reading the now-cleared storage) must
        // not erase the explicit sign-out marker.
        if (token) clearLoggedOutFlag();
        set({ token, isAuthenticated: true });
      },
      setAuth: (user: User, token: string, refreshToken?: string) => {
        syncBusinessId((user as any)?.businessId ?? (user as any)?.business?.id);
        clearLoggedOutFlag();
        set({
          user,
          token,
          ...(refreshToken ? { refreshToken } : {}),
          isAuthenticated: true,
        });
      },

      refreshSession: async () => {
        const { refreshToken: current } = get();
        const epoch = getSessionEpoch();
        if (!current) return false;
        try {
          const response = await authService.refreshToken(current);
          // Logged out (or a new session started) while the request was in
          // flight: discard the result instead of logging the user back in.
          if (getSessionEpoch() !== epoch) return false;
          const payload = response.data?.data ?? response.data;
          if (!payload?.token) return false;
          set({ token: payload.token, isAuthenticated: true });
          return true;
        } catch {
          return false;
        }
      },
      connectWallet: (address: string, type: 'phantom' | 'metamask') =>
        set((state) => ({
          wallet: { ...state.wallet, address, type },
        })),
      disconnectWallet: () =>
        set((state) => ({
          wallet: { ...state.wallet, address: null, type: null },
        })),
      setPabBalance: (balance: number, totalEarned?: number) =>
        set((state) => ({
          wallet: {
            ...state.wallet,
            pabBalance: balance,
            ...(totalEarned !== undefined ? { totalEarned } : {}),
          },
        })),
      fetchWalletData: async () => {
        const { isAuthenticated, user } = get();
        if (!isAuthenticated) return;
        const walletAddress = user?.walletAddress || null;
        if (walletAddress) {
          set((state) => ({
            wallet: {
              ...state.wallet,
              address: state.wallet.address || walletAddress,
            },
          }));
        }
      },
      updateProfile: (updatedUser: Partial<User>) =>
        set((state) => {
          const merged = state.user ? { ...state.user, ...updatedUser } : null;
          if (merged) {
            syncBusinessId((merged as any)?.businessId ?? (merged as any)?.business?.id);
          }
          return { user: merged };
        }),
      /**
       * Enroll this account as a service business, and adopt the reissued token.
       *
       * The server now signs a fresh token on enrollment because `businessId` is a claim
       * baked in at login, and enrollment happens after it. Nine server call sites read
       * `req.user.businessId`; without the new token they saw null and
       * `POST /api/v1/invoices/:id/pay` failed with a 500. Calling crmService.enroll
       * directly and ignoring the token left the session broken until the next login,
       * which is why this goes through the store rather than being called inline.
       */
      enrollBusiness: async (payload: {
        businessName: string;
        ownerName: string;
        serviceType: string;
        phone?: string;
        address?: string;
      }) => {
        const response = await crmService.enroll(payload);
        const body = response.data ?? {};
        const data = body?.data ?? body;
        // The token sits at the top level of the body, beside `data`.
        if (body?.token) {
          set(() => ({ token: body.token as string }));
        }
        const businessId = data?.business?.id ?? null;
        if (businessId) {
          syncBusinessId(businessId);
          set((state) => ({
            user: state.user ? { ...state.user, businessId } : state.user,
          }));
        }
        return data;
      },
      toggleMode: async (mode: 'business' | 'personal') => {
        // Optimistically update local state immediately so the mode switch never blocks
        // or strands the user in Business mode if the network or session is stale.
        set((state) => ({
          user: state.user
            ? { ...state.user, preferredMode: mode }
            : ({ id: 'local', email: '', firstName: 'User', lastName: '', role: mode === 'business' ? 'BUSINESS_OWNER' : 'CUSTOMER', preferredMode: mode } as User),
        }));
        try {
          const response = await authService.toggleMode(mode);
          const payload = response.data?.data ?? response.data;
          if (payload?.user) {
            syncBusinessId(payload.user.businessId ?? payload.user.business?.id);
            set((state) => ({
              user: {
                ...state.user,
                ...payload.user,
                preferredMode: payload.user.preferredMode || mode,
              },
              // The server reissues the token because the JWT carries `mode`.
              // Keeping the old one meant the client and the server disagreed
              // about the active mode until the original token expired.
              ...(payload.token ? { token: payload.token } : {}),
            }));
          }
        } catch (err) {
          console.warn('[Auth] Backend mode sync failed; keeping local mode switch:', err);
        }
      },
    }),
    {
      name: 'auth-storage',
    }
  )
);
