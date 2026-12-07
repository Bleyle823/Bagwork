"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { explorerTx } from "@/lib/explorer";
import { formatUsd } from "@/lib/money";
import { useSendTx } from "./send-chain";

export function WithdrawDialog({
  open,
  onClose,
  cashMicro,
}: {
  open: boolean;
  onClose: () => void;
  cashMicro: number;
}) {
  const router = useRouter();
  const sendTx = useSendTx();
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open) return null;
  const maxUsd = Math.max(0, cashMicro / 1_000_000);

  async function submit() {
    const dollars = Number(amount);
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/withdraw", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountUsd: dollars }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Withdraw failed.");
      if (body.transaction) {
        setMessage("Sign the withdraw in your wallet.");
        const signature = await sendTx(body.transaction);
        const confirm = await fetch("/api/withdraw", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ signature }),
        });
        const done = await confirm.json().catch(() => ({}));
        if (!confirm.ok) throw new Error(done.error ?? "Withdraw landed but Bagwork could not record it.");
        const href = explorerTx(signature);
        setMessage(href ? "Sent to your wallet token account." : "Sent to your wallet token account.");
        if (href) window.open(href, "_blank", "noreferrer");
      } else {
        setMessage("Sent to your wallet token account.");
      }
      router.refresh();
      onClose();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Withdraw failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-24" role="dialog" aria-label="Withdraw">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#2a2a2e] p-5 text-[#f4f4f5] shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold">Withdraw</h2>
          <button type="button" onClick={onClose} className="text-[#c8c8d0]" aria-label="Close">
            ×
          </button>
        </div>
        <p className="mt-3 text-sm text-[#9a9aa6]">Free vault USDC goes to your wallet ATA on Solana devnet. Open Combos stay locked.</p>
        <p className="mt-2 text-sm">Available {formatUsd(cashMicro)}</p>
        <label className="mt-4 block text-sm text-[#9a9aa6]">
          Amount
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            className="mt-1 w-full rounded-xl bg-[#1a1a1e] px-3 py-2 text-lg text-white outline-none"
          />
        </label>
        <button type="button" className="mt-2 text-xs text-[#c4b6ff]" onClick={() => setAmount(String(maxUsd))}>
          Max
        </button>
        <button type="button" disabled={busy || !Number(amount)} onClick={() => void submit()} className="mt-4 w-full rounded-xl bg-[#7c6bff] py-3 font-medium text-white disabled:opacity-60">
          {busy ? "Sending…" : "Withdraw"}
        </button>
        {message ? <p className="mt-3 text-sm text-[#d7d7de]">{message}</p> : null}
      </div>
    </div>
  );
}
