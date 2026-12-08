"use client";

import { createAppKit } from "@reown/appkit/react";
import { SolanaAdapter } from "@reown/appkit-adapter-solana/react";
import { solanaDevnet, type AppKitNetwork } from "@reown/appkit/networks";
import { AppKitLoginBridge } from "./appkit-login";
import { AppKitSendBridge } from "./appkit-send";
import { installWalletQueue } from "./wallet-queue";

const rpcUrl = process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
const devnet = solanaDevnet as AppKitNetwork;
const SOLFLARE_WALLET_ID = "1ca0bdd4747578705b1939af023d120677c64fe6ca76add81fda36e350605e79";
const PHANTOM_WALLET_ID = "a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393";

const marker = globalThis as typeof globalThis & { __bagworkAppKit?: boolean; __bagworkAppKitError?: string };

function startAppKit() {
  if (marker.__bagworkAppKit) return;
  const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID?.trim();
  if (!projectId) {
    marker.__bagworkAppKitError = "Set NEXT_PUBLIC_REOWN_PROJECT_ID in apps/web/.env (Reown Cloud project id).";
    return;
  }
  try {
    createAppKit({
      adapters: [new SolanaAdapter()],
      networks: [devnet],
      defaultNetwork: devnet,
      metadata: {
        name: "Bagwork",
        description: "Prediction markets on Solana",
        url: window.location.origin,
        icons: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%237c6bff'/%3E%3C/svg%3E"],
      },
      projectId,
      enableNetworkSwitch: false,
      themeMode: "dark",
      themeVariables: { "--w3m-accent": "#7c6bff" },
      featuredWalletIds: [SOLFLARE_WALLET_ID, PHANTOM_WALLET_ID],
      allWallets: "SHOW",
      features: {
        analytics: false,
        swaps: false,
        onramp: false,
        email: true,
        socials: ["google"],
        emailShowWallets: true,
        connectMethodsOrder: ["social", "email", "wallet"],
      },
      customRpcUrls: {
        "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1": [{ url: rpcUrl }],
      },
    });
    marker.__bagworkAppKit = true;
    marker.__bagworkAppKitError = undefined;
  } catch (error) {
    console.error("AppKit failed to start", error);
    marker.__bagworkAppKitError = error instanceof Error ? error.message : "AppKit failed to start.";
  }
}

if (typeof window !== "undefined") {
  installWalletQueue();
  startAppKit();
}

export function AppKitRuntime() {
  const ready = Boolean(marker.__bagworkAppKit);
  const error = marker.__bagworkAppKitError ?? null;

  if (!ready) {
    return <AppKitLoginBridge appKitReady={false} appKitError={error} />;
  }

  return (
    <>
      <AppKitSendBridge />
      <AppKitLoginBridge appKitReady appKitError={null} />
    </>
  );
}
