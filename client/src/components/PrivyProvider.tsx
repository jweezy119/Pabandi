import React from 'react';
import { PrivyProvider as PrivyReactProvider, type PrivyClientConfig } from '@privy-io/react-auth';

/**
 * Privy's provider is mounted once above the app shell so it stays mounted and
 * stable across route/data changes. Do not remount it per screen, and do not
 * wrap it in a broad error boundary: a provider failure should surface, not be
 * converted into an app that silently runs without wallets.
 */
export function PrivyProvider({ children }: { children: React.ReactNode }) {
  const appId = import.meta.env.VITE_PRIVY_APP_ID;

  // Privy strictly enforces a 25-character app ID string.
  // When no valid Privy App ID is configured, render children directly without throwing.
  if (!appId || typeof appId !== 'string' || appId.length !== 25) {
    return <>{children}</>;
  }

  // Privy 3.53.1's type requires rpcSubscriptions even for RPC-only use. Rather
  // than send an empty subscriptions object at runtime, cast the finished config.
  const config = {
    solana: {
      rpcs: {
        'solana:mainnet': {
          rpc: import.meta.env.VITE_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
        },
      },
    },
    appearance: {
      walletChainType: 'solana-only',
      showWalletLoginFirst: false,
    },
    loginMethods: ['email', 'google', 'apple', 'wallet'],
    embeddedWallets: {
      solana: { createOnLogin: 'users-without-wallets' },
    },
  } as unknown as PrivyClientConfig;

  return (
    <PrivyReactProvider appId={appId} config={config}>
      {children}
    </PrivyReactProvider>
  );
}
