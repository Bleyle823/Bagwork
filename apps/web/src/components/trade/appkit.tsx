"use client";

import { useEffect, useState } from "react";
import { createAppKit } from "@reown/appkit/react";
import { SolanaAdapter } from "@reown/appkit-adapter-solana/react";
import { solanaDevnet, type AppKitNetwork } from "@reown/appkit/networks";
import { AppKitLoginBridge } from "./appkit-login";
import { AppKitSendBridge } from "./appkit-send";
import { installWalletQueue } from "./wallet-queue";

const rpcUrl = process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
const devnet = solanaDevnet as AppKitNetwork;

const marker = globalThis as typeof globalThis & { __bagworkAppKit?: boolean };

export function initAppKit(origin: string) {
  if (marker.__bagworkAppKit) return { ok: true as const };
  const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID?.trim();
  if (!projectId) {
    return { ok: false as const, error: "Set NEXT_PUBLIC_REOWN_PROJECT_ID in apps/web/.env (Reown Cloud project id)." };
  }
  try {
    createAppKit({
      adapters: [new SolanaAdapter()],
      networks: [devnet],
      defaultNetwork: devnet,
      metadata: {
        name: "Bagwork",
        description: "Prediction markets on Solana",
        url: origin,
        icons: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%237c6bff'/%3E%3C/svg%3E"],
      },
      projectId,
      enableNetworkSwitch: false,
      themeMode: "dark",
      themeVariables: { "--w3m-accent": "#7c6bff" },
      featuredWalletIds: ["a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393"],
      features: {
        analytics: false,
        swaps: false,
        onramp: false,
        email: true,
        socials: ["google"],
        connectMethodsOrder: ["social", "wallet", "email"],
      },
      customRpcUrls: {
        "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1": [{ url: rpcUrl }],
      },
    });
    marker.__bagworkAppKit = true;
    return { ok: true as const };
  } catch (error) {
    console.error("AppKit failed to start", error);
    const message = error instanceof Error ? error.message : "AppKit failed to start.";
    return { ok: false as const, error: message };
  }
}

export function AppKitRuntime() {
  const [ready, setReady] = useState(Boolean(marker.__bagworkAppKit));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    installWalletQueue();
    const result = initAppKit(window.location.origin);
    if (result.ok) setReady(true);
    else setError(result.error);
  }, []);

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