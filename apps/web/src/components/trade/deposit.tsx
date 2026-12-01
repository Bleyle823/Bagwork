"use client";

import { useState } from "react";

const CHAINS = [
  { title: "USDC on Solana devnet", detail: "Bagwork test mint. Not a mainnet deposit.", address: "devnet faucet" },
  { title: "Another chain", detail: "Solana devnet only in this build" },
  { title: "Wallet", detail: "Privy, Phantom, Backpack" },
  { title: "Exchange", detail: "Not available on devnet" },
];

export function DepositDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<"crypto" | "card">("crypto");
  const [copied, setCopied] = useState(false);
  const configured = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-24" role="dialog" aria-label="Deposit">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#2a2a2e] p-5 text-[#f4f4f5] shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold">Deposit</h2>
          <button type="button" onClick={onClose} className="text-[#c8c8d0]" aria-label="Close">×</button>
        </div>
        <div className="mt-4 flex gap-6 text-sm">
          <button type="button" className={tab === "crypto" ? "border-b-2 border-white pb-2" : "pb-2 text-[#9a9aa6]"} onClick={() => setTab("crypto")}>Crypto</button>
          <button type="button" className={tab === "card" ? "border-b-2 border-white pb-2" : "pb-2 text-[#9a9aa6]"} onClick={() => setTab("card")}>Card or bank</button>
        </div>
        {tab === "crypto" ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-2xl bg-black/25 p-3">
              <p className="font-medium">{CHAINS[0].title}</p>
              <p className="text-sm text-[#9a9aa6]">{CHAINS[0].detail}</p>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-[#1a1a1e] px-3 py-2 text-sm">
                <span className="font-mono text-xs">{process.env.NEXT_PUBLIC_USDC_MINT || "Mint address appears after the devnet deploy"}</span>
                <button
                  type="button"
                  className="text-xs text-[#ffb088]"
                  onClick={() => {
                    const mint = process.env.NEXT_PUBLIC_USDC_MINT || "";
                    if (mint) void navigator.clipboard.writeText(mint);
                    setCopied(true);
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="mt-2 text-xs text-[#9a9aa6]">Test tokens only. This faucet does not take a card or a mainnet transfer.</p>
            </div>
            {CHAINS.slice(1).map((row) => (
              <div key={row.title} className="flex items-center justify-between rounded-2xl bg-black/20 px-3 py-3">
                <span>
                  <span className="block font-medium">{row.title}</span>
                  <span className="text-sm text-[#9a9aa6]">{row.detail}</span>
                </span>
                <span className="text-[#9a9aa6]">›</span>
              </div>
            ))}
            {!configured ? <p className="text-xs text-[#ffb088]">Privy is not configured. Set NEXT_PUBLIC_PRIVY_APP_ID to enable the embedded wallet.</p> : null}
          </div>
        ) : (
          <p className="mt-6 text-sm text-[#c8c8d0]">Card and bank deposits are not enabled. Use the devnet faucet on the Crypto tab. Nothing here charges a card.</p>
        )}
      </div>
    </div>
  );
}
