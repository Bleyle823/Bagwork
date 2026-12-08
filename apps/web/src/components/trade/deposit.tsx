"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { explorerTx } from "@/lib/explorer";
import { useSendTx } from "./send-chain";
import { notifySessionUpdated } from "@/lib/session-sync";
import { useAuth, useSession } from "./state";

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

function shorten(address: string) {
  if (address.length <= 12) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function DepositDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const sendTx = useSendTx();
  const session = useSession();
  const openAuth = useAuth();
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

  const address = session?.address ?? "";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-24" role="dialog" aria-label="Deposit">
      <div className="w-full max-w-md rounded-2xl bg-[#2a2a2e] p-5 text-[#f4f4f5] shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold tracking-tight">Deposit</h2>
          <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-[#c8c8d0] hover:bg-white/5" aria-label="Close">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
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
          <div className="mt-4 space-y-2">
            <div className="rounded-2xl bg-[#232328] p-4">
              <p className="font-medium">USDC on Solana</p>
              <p className="mt-1 text-sm text-[#9a9aa6]">Test USDC on Solana devnet. You sign the mint.</p>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-[#1a1a1e] px-3 py-2.5 text-sm">
                <span className="font-mono text-xs">{address ? shorten(address) : "Sign in to see your address"}</span>
                <button
                  type="button"
                  className="text-xs text-[#c4b6ff]"
                  disabled={!address}
                  onClick={() => {
                    void navigator.clipboard.writeText(address);
                    setCopied(true);
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[25, 100, 1000].map((value) => (
                  <button key={value} type="button" disabled={busy} onClick={() => faucet(value)} className="rounded-xl bg-[#7c6bff] py-2 text-sm font-medium text-white disabled:opacity-60">
                    ${value}
                  </button>
                ))}
              </div>
            </div>
            <DepositRow
              title="Another chain"
              detail="Solana devnet only"
              onClick={() => setMessage("Solana devnet only. Other chains are not enabled.")}
            />
            <DepositRow
              title="Wallet"
              detail="Email, Google, or a Solana wallet"
              onClick={() => {
                onClose();
                openAuth();
              }}
            />
            <DepositRow title="Exchange" detail="Not available" onClick={() => setMessage("Exchange deposits are not available.")} />
          </div>
        ) : (
          <div className="mt-6 space-y-3 text-sm text-[#c8c8d0]">
            <p>Card and bank deposits are not enabled. The button below mints the same Solana devnet test USDC.</p>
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

function DepositRow({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between rounded-2xl bg-[#232328] px-4 py-3 text-left hover:bg-[#2c2c32]">
      <span>
        <span className="block font-medium">{title}</span>
        <span className="text-sm text-[#9a9aa6]">{detail}</span>
      </span>
      <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#9a9aa6]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="m9 6 6 6-6 6" />
      </svg>
    </button>
  );
}
