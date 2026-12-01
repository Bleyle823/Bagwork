"use client";

/**
 * Privy is wired here, and it stays off until NEXT_PUBLIC_PRIVY_APP_ID is set
 * and `@privy-io/react-auth` is installed. That package pulls a large wallet
 * tree; it was left out of the default install so the workspace still fits
 * on a small disk. When both are present, mount PrivyProvider with
 * appearance.theme "dark", accentColor "#ff5a1f", loginMethods email and
 * wallet, and embeddedWallets.solana.createOnLogin "users-without-wallets".
 */
export function WalletProviders({ children }: { children: React.ReactNode }) {
  return children;
}
