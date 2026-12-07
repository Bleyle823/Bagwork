"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./state";

type Health = {
  mode: string;
  publicRpc: boolean;
  keelOnline: boolean;
  keelFreeUsd: number;
  cluster: string;
};

export function ChainPill() {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    fetch("/api/v1/health")
      .then((response) => response.json())
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);
  if (!health) return null;
  const live = health.keelOnline;
  return (
    <span className="hidden rounded-full bg-card px-3 py-1.5 text-xs text-muted sm:inline">
      {health.cluster === "mainnet-beta" ? "Solana" : "Devnet"}
      {live ? " · live" : ""}
    </span>
  );
}

export function DemoStrip({ signedIn, cashMicro }: { signedIn: boolean; cashMicro: number }) {
  const openAuth = useAuth();
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    fetch("/api/v1/health")
      .then((response) => response.json())
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const step = !signedIn ? 1 : cashMicro < 1_000_000 ? 2 : 3;
  return (
    <aside className="mb-4 rounded-2xl border border-[#7c6bff]/40 bg-purple/10 px-4 py-3 text-sm text-muted">
      <p className="font-medium text-ink">Try a Combo</p>
      <ol className="mt-2 grid gap-1 text-muted sm:grid-cols-3">
        <li className={step === 1 ? "text-ink font-medium" : ""}>1. Sign in with email or a wallet</li>
        <li className={step === 2 ? "text-ink font-medium" : ""}>2. Deposit free test USDC</li>
        <li className={step === 3 ? "text-ink font-medium" : ""}>3. Combine two markets and confirm in your wallet</li>
      </ol>
      <p className="mt-2 text-xs text-faint">
        Test USDC on Solana
        {health?.cluster && health.cluster !== "mainnet-beta" ? ` ${health.cluster}` : ""}. Odds are from Kalshi and Polymarket; the lock and payout sit in your Bagwork vault. Cash out from Portfolio anytime.
      </p>
      {!signedIn ? (
        <button type="button" onClick={openAuth} className="mt-3 rounded-full bg-[#7c6bff] px-4 py-2 text-sm font-medium text-white">
          Get started
        </button>
      ) : null}
    </aside>
  );
}
