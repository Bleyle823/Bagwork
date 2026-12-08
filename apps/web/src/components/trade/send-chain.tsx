"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import bs58 from "bs58";

const PUBLIC_DEVNET = "https://api.devnet.solana.com";

export function rpcUrl() {
  return process.env.NEXT_PUBLIC_SOLANA_RPC?.trim() || PUBLIC_DEVNET;
}

export async function signAndBroadcast(
  signTransaction: (transaction: import("@solana/web3.js").Transaction) => Promise<import("@solana/web3.js").Transaction>,
  base64: string,
) {
  const { Connection, Transaction } = await import("@solana/web3.js");
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const signed = await signTransaction(Transaction.from(bytes));
  const signature = await new Connection(rpcUrl(), "confirmed").sendRawTransaction(signed.serialize(), {
    skipPreflight: false,
  });
  if (!signature) throw new Error("Wallet did not return a signature.");
  return signature;
}

function injectedWallet() {
  return (
    window as Window & {
      solana?: { signTransaction?: (tx: import("@solana/web3.js").Transaction) => Promise<import("@solana/web3.js").Transaction> };
    }
  ).solana;
}

export function hasInjectedSigner() {
  return typeof window !== "undefined" && typeof injectedWallet()?.signTransaction === "function";
}

export async function sendInjected(base64: string): Promise<string> {
  const injected = injectedWallet();
  if (!injected?.signTransaction) throw new Error("Approve the lock in Reown or your wallet.");
  return signAndBroadcast((transaction) => injected.signTransaction!(transaction), base64);
}

export function encodeSignature(value: unknown): string {
  if (typeof value === "string" && value.length > 0) return value;
  if (value && typeof value === "object" && "signature" in value) {
    return encodeSignature((value as { signature: unknown }).signature);
  }
  if (value instanceof Uint8Array) return bs58.encode(value);
  if (Array.isArray(value) && value.every((item) => typeof item === "number")) {
    return bs58.encode(Uint8Array.from(value));
  }
  throw new Error("Wallet did not return a signature.");
}

type SendFn = (transaction: string) => Promise<string>;

const SendTx = createContext<SendFn>(sendInjected);
const SetSendTx = createContext<(send: SendFn) => void>(() => undefined);

export function SendTxProvider({ send = sendInjected, children }: { send?: SendFn; children: ReactNode }) {
  const [current, setCurrent] = useState<SendFn>(() => send);
  const setSend = useCallback((next: SendFn) => {
    setCurrent(() => next);
  }, []);
  return (
    <SetSendTx.Provider value={setSend}>
      <SendTx.Provider value={current}>{children}</SendTx.Provider>
    </SetSendTx.Provider>
  );
}

export function useRegisterSendTx(send: SendFn) {
  const setSend = useContext(SetSendTx);
  useEffect(() => {
    setSend(send);
    return () => setSend(sendInjected);
  }, [send, setSend]);
}

export function useSendTx() {
  return useContext(SendTx);
}
