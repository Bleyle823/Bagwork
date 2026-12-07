"use client";

import dynamic from "next/dynamic";
import { type ReactNode } from "react";
import { SendTxProvider } from "./send-chain";

const AppKitRuntime = dynamic(() => import("./appkit").then((mod) => mod.AppKitRuntime), { ssr: false });

export function WalletProviders({ children }: { children: ReactNode }) {
  return (
    <SendTxProvider>
      <AppKitRuntime />
      {children}
    </SendTxProvider>
  );
}
