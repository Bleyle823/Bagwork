"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Connection, Transaction } from "@solana/web3.js";
import bs58 from "bs58";

const PUBLIC_DEVNET = "https://api.devnet.solana.com";

export function rpcUrl() {
  return process.env.NEXT_PUBLIC_SOLANA_RPC?.trim() || PUBLIC_DEVNET;
}

export function decodeTransaction(base64: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return Transaction.from(bytes);
}

export async function broadcastSigned(signed: Transaction) {
  const signature = await new Connection(rpcUrl(), "confirmed").sendRawTransaction(signed.serialize(), {
    skipPreflight: false,
  });
  if (!signature) throw new Error("Wallet did not return a signature.");
  return signature;
}

export async function signAndBroadcast(
  signTransaction: (transaction: Transaction) => Promise<Transaction>,
  base64: string,
) {
  const signed = await signTransaction(decodeTransaction(base64));
  return broadcastSigned(signed);
}

function injectedWallet() {
  return (
    window as Window & {
      solana?: {
        publicKey?: { toBase58?: () => string; toString?: () => string };
        signTransaction?: (tx: import("@solana/web3.js").Transaction) => Promise<import("@solana/web3.js").Transaction>;
      };
    }
  ).solana;
}

export function solanaAddress(value: string | undefined) {
  if (!value) return undefined;
  const raw = value.includes(":") ? (value.split(":").pop() ?? value) : value;
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw) ? raw : undefined;
}

export function pickSolanaAddress(account: {
  address?: string;
  caipAddress?: string;
  allAccounts?: { address?: string; caipAddress?: string; namespace?: string }[];
}) {
  const fromList = account.allAccounts?.find((item) => item.namespace === "solana" || Boolean(solanaAddress(item.address) || solanaAddress(item.caipAddress)));
  return solanaAddress(account.address) ?? solanaAddress(account.caipAddress) ?? solanaAddress(fromList?.address) ?? solanaAddress(fromList?.caipAddress);
}

export function injectedSignerAddress() {
  const key = injectedWallet()?.publicKey;
  if (!key) return undefined;
  const text = typeof key.toBase58 === "function" ? key.toBase58() : typeof key.toString === "function" ? key.toString() : "";
  return solanaAddress(text);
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
