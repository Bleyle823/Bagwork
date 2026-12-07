"use client";

import { useEffect } from "react";
import { createAppKit } from "@reown/appkit/react";
import { SolanaAdapter } from "@reown/appkit-adapter-solana/react";
import { solanaDevnet, type AppKitNetwork } from "@reown/appkit/networks";
import { useTheme, type Theme } from "@/components/theme";
import { AppKitLoginBridge } from "./appkit-login";
import { AppKitSendBridge } from "./appkit-send";
import { installWalletQueue } from "./wallet-queue";

const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || "b56e18d47c72ab683b10814fe9495694";
const rpcUrl = process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
const devnet = solanaDevnet as AppKitNetwork;

const metadata = {
  name: "Bagwork",
  description: "Prediction markets on Solana",
  url: "http://localhost:3847",
  icons: ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%237c6bff'/%3E%3C/svg%3E"],
};

const marker = globalThis as typeof globalThis & {
  __bagworkAppKit?: boolean;
  __bagworkAppKitTheme?: { setThemeMode?: (mode: Theme) => void };
};
if (typeof window !== "undefined") installWalletQueue();
if (!marker.__bagworkAppKit) {
  try {
    const initialTheme: Theme = document.documentElement.classList.contains("dark") ? "dark" : "light";
    const kit = createAppKit({
      adapters: [new SolanaAdapter()],
      networks: [devnet],
      defaultNetwork: devnet,
      metadata,
      projectId,
      enableNetworkSwitch: false,
      themeMode: initialTheme,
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
    marker.__bagworkAppKitTheme = kit as { setThemeMode?: (mode: Theme) => void };
    marker.__bagworkAppKit = true;
  } catch (error) {
    console.error("AppKit failed to start", error);
  }
}

function AppKitThemeBridge() {
  const { theme } = useTheme();
  useEffect(() => {
    marker.__bagworkAppKitTheme?.setThemeMode?.(theme);
  }, [theme]);
  return null;
}

export function AppKitRuntime() {
  if (!marker.__bagworkAppKit) return null;
  return (
    <>
      <AppKitThemeBridge />
      <AppKitSendBridge />
      <AppKitLoginBridge />
    </>
  );
}
