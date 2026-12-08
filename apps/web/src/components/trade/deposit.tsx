"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { explorerTx } from "@/lib/explorer";
import { useSendTx } from "./send-chain";
import { notifySessionUpdated } from "@/lib/session-sync";

const CHAINS = [
  { title: "USDC on Solana devnet", detail: "Bagwork test USDC. Not Circle USDC and not a mainnet deposit.", address: "devnet faucet" },
  { title: "Another chain", detail: "Solana devnet only in this build" },
  { title: "Wallet", detail: "Email, Google, or Phantom" },
  { title: "Exchange", detail: "Not available on devnet" },
];

async function signAndConfirm(sendTx: (transaction: string) => Promise<string>, transaction: string, url: string, extra: Record<string, unknown> = {}) {
  const signature = await sendTx(transaction);
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...extra, signature }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? "Wallet transaction landed but Bagwork could not record it.");
  return { ...(body as { cashMicro?: number }), signature };
}

export function DepositDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const sendTx = useSendTx();
  const [tab, setTab] = useState<"crypto" | "card">("crypto");
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [explorer, setExplorer] = useState<string | null>(null);
  if (!open) return null;

  async function faucet(amountUsd: number) {
    setBusy(true);
    setMessage(null);
    setExplorer(null);
    try {
      const response = await fetch("/api/deposit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountUsd }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Sign in to use the faucet.");
      if (body.transaction) {
        setMessage("Sign the faucet in your wallet. Test USDC mints to your vault.");
        const done = await signAndConfirm(sendTx, body.transaction, "/api/deposit/confirm");
        const href = explorerTx(done.signature);
        setMessage(href ? "Test USDC minted to your vault." : "Test USDC added to your vault.");
        setExplorer(href);
      } else {
        setMessage("Test USDC added to your vault.");
      }
      notifySessionUpdated();
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Faucet failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-24" role="dialog" aria-label="Deposit">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#2a2a2e] p-5 text-[#f4f4f5] shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold">Deposit</h2>
          <button type="button" onClick={onClose} className="text-[#c8c8d0]" aria-label="Close">
            ×
          </button>
        </div>
        <div className="mt-4 flex gap-6 text-sm">
          <button type="button" className={tab === "crypto" ? "border-b-2 border-white pb-2" : "pb-2 text-[#9a9aa6]"} onClick={() => setTab("crypto")}>
            Crypto
          </button>
          <button type="button" className={tab === "card" ? "border-b-2 border-white pb-2" : "pb-2 text-[#9a9aa6]"} onClick={() => setTab("card")}>
            Card or bank
          </button>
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
                  className="text-xs text-[#c4b6ff]"
                  onClick={() => {
                    const mint = process.env.NEXT_PUBLIC_USDC_MINT || "";
                    if (mint) void navigator.clipboard.writeText(mint);
                    setCopied(true);
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="mt-2 text-xs text-[#9a9aa6]">Mints Bagwork test USDC into your vault. Sign in funds you automatically when the balance is low.</p>
              <div className="mt-3 flex gap-2">
                {[25, 100, 1000].map((value) => (
                  <button key={value} type="button" disabled={busy} onClick={() => faucet(value)} className="rounded-full bg-[#7c6bff] px-3 py-1 text-sm text-white disabled:opacity-60">
                    ${value}
                  </button>
                ))}
              </div>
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
          </div>
        ) : (
          <div className="mt-6 space-y-3 text-sm text-[#c8c8d0]">
            <p>Card and bank deposits are not enabled. Sign in mints Bagwork test USDC on Solana devnet. These buttons mint more of the same token.</p>
            <button type="button" disabled={busy} onClick={() => faucet(100)} className="w-full rounded-xl bg-[#7c6bff] py-3 font-medium text-white disabled:opacity-60">
              {busy ? "Minting…" : "Mint $100 test USDC"}
            </button>
          </div>
        )}
        {message ? <p className="mt-3 text-sm text-[#d7d7de]">{message}</p> : null}
        {explorer ? (
          <a href={explorer} target="_blank" rel="noreferrer" className="mt-2 block text-sm text-[#c4b6ff]">
            View on Solana explorer
          </a>
        ) : null}
      </div>
    </div>
  );
}
