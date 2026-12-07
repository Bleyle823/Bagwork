"use client";

import { useCallback, useEffect, useRef } from "react";
import { useAppKitProvider } from "@reown/appkit/react";
import type { Provider } from "@reown/appkit-adapter-solana/react";
import { ensureWalletSigner, setWalletSignerReady, waitForWalletModalToClose } from "./appkit-bus";
import { encodeSignature, hasInjectedSigner, rpcUrl, sendInjected, signAndBroadcast, useRegisterSendTx } from "./send-chain";

type SolanaWallet = {
  signTransaction?: (transaction: import("@solana/web3.js").Transaction) => Promise<import("@solana/web3.js").Transaction>;
  sendTransaction?: (
    transaction: import("@solana/web3.js").Transaction,
    connection: import("@solana/web3.js").Connection,
  ) => Promise<unknown>;
  signAndSendTransaction?: (transaction: import("@solana/web3.js").Transaction) => Promise<unknown>;
};

function hasAppKitSigner(provider: SolanaWallet | undefined) {
  return Boolean(provider?.signTransaction || provider?.sendTransaction || provider?.signAndSendTransaction);
}

async function signWithProvider(provider: SolanaWallet, base64: string) {
  if (typeof provider.signTransaction === "function") {
    return signAndBroadcast((transaction) => provider.signTransaction!(transaction), base64);
  }
  const { Connection, Transaction } = await import("@solana/web3.js");
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const transaction = Transaction.from(bytes);
  const connection = new Connection(rpcUrl(), "confirmed");
  if (typeof provider.sendTransaction === "function") {
    return encodeSignature(await provider.sendTransaction(transaction, connection));
  }
  if (typeof provider.signAndSendTransaction === "function") {
    return encodeSignature(await provider.signAndSendTransaction(transaction));
  }
  throw new Error("Approve the lock in Reown or your wallet.");
}

export function AppKitSendBridge() {
  const { walletProvider } = useAppKitProvider<Provider>("solana");
  const providerRef = useRef<SolanaWallet | undefined>(walletProvider as SolanaWallet | undefined);
  providerRef.current = walletProvider as SolanaWallet | undefined;
  const canSign = hasAppKitSigner(providerRef.current) || hasInjectedSigner();

  useEffect(() => {
    setWalletSignerReady(canSign);
  }, [canSign]);

  const send = useCallback(async (base64: string) => {
    const provider = providerRef.current;
    if (typeof provider?.signTransaction === "function") {
      return signWithProvider(provider, base64);
    }
    if (hasInjectedSigner()) {
      return sendInjected(base64);
    }
    if (!hasAppKitSigner(provider)) {
      await ensureWalletSigner();
      await waitForWalletModalToClose();
    }
    const started = Date.now();
    while (!hasAppKitSigner(providerRef.current) && !hasInjectedSigner() && Date.now() - started < 8_000) {
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    const next = providerRef.current;
    if (typeof next?.signTransaction === "function") return signWithProvider(next, base64);
    if (hasInjectedSigner()) return sendInjected(base64);
    if (hasAppKitSigner(next) && next) return signWithProvider(next, base64);
    throw new Error("Approve the lock in Reown or your wallet.");
  }, []);
  useRegisterSendTx(send);
  return null;
}
