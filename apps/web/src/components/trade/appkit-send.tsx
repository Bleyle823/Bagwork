"use client";

import { useCallback, useEffect, useRef } from "react";
import { useAppKit, useAppKitAccount, useAppKitProvider, useAppKitState } from "@reown/appkit/react";
import { useAppKitConnection, type Provider } from "@reown/appkit-adapter-solana/react";
import { Connection } from "@solana/web3.js";
import { ensureWalletSigner, setWalletSignerReady, waitForWalletModalToClose } from "./appkit-bus";
import { broadcastSigned, decodeTransaction, encodeSignature, hasInjectedSigner, injectedSignerAddress, pickSolanaAddress, rpcUrl, sendInjected, useRegisterSendTx } from "./send-chain";

type SolanaWallet = Provider & {
  signTransaction?: (transaction: import("@solana/web3.js").Transaction) => Promise<import("@solana/web3.js").Transaction>;
  sendTransaction?: (
    transaction: import("@solana/web3.js").Transaction,
    connection: Connection,
  ) => Promise<unknown>;
  signAndSendTransaction?: (transaction: import("@solana/web3.js").Transaction) => Promise<unknown>;
};

export function hasAppKitSigner(provider: SolanaWallet | null | undefined) {
  return Boolean(provider?.signTransaction || provider?.sendTransaction || provider?.signAndSendTransaction);
}

function injectedMatches(address: string | undefined) {
  return Boolean(address && hasInjectedSigner() && injectedSignerAddress() === address);
}

const SIGN_WAIT_MS = 90_000;

function withSignTimeout<T>(run: () => Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("Approve the lock in Reown or your wallet.")), SIGN_WAIT_MS);
    run().then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("Approve the lock in Reown or your wallet."));
      },
    );
  });
}

function solanaConnection(connection: { sendRawTransaction?: Connection["sendRawTransaction"] } | undefined) {
  if (connection && typeof connection.sendRawTransaction === "function") return connection as Connection;
  return new Connection(rpcUrl(), "confirmed");
}

/** Starts the wallet request before returning. AppKit opens ApproveTransaction from sendTransaction. */
function startSend(provider: SolanaWallet, connection: Connection, base64: string) {
  const transaction = decodeTransaction(base64);
  if (typeof provider.sendTransaction === "function") {
    const pending = provider.sendTransaction(transaction, connection);
    return () => Promise.resolve(pending).then((value) => encodeSignature(value));
  }
  if (typeof provider.signAndSendTransaction === "function") {
    const pending = provider.signAndSendTransaction(transaction);
    return () => Promise.resolve(pending).then((value) => encodeSignature(value));
  }
  if (typeof provider.signTransaction === "function") {
    const pending = provider.signTransaction(transaction);
    return () => pending.then((signed) => broadcastSigned(signed));
  }
  throw new Error("Approve the lock in Reown or your wallet.");
}

export function AppKitSendBridge() {
  const { walletProvider } = useAppKitProvider<Provider>("solana");
  const { connection } = useAppKitConnection();
  const { close } = useAppKit();
  const modal = useAppKitState();
  const account = useAppKitAccount({ namespace: "solana" });
  const address = pickSolanaAddress(account);
  const providerRef = useRef<SolanaWallet | undefined>(walletProvider as SolanaWallet | undefined);
  const connectionRef = useRef(connection);
  const addressRef = useRef<string | undefined>(address);
  const modalOpenRef = useRef(false);
  const closeRef = useRef(close);
  providerRef.current = walletProvider as SolanaWallet | undefined;
  connectionRef.current = connection;
  addressRef.current = address;
  modalOpenRef.current = Boolean(modal.open);
  closeRef.current = close;
  const canSign = hasAppKitSigner(providerRef.current) || injectedMatches(address);

  useEffect(() => {
    setWalletSignerReady(canSign);
  }, [canSign]);

  const send = useCallback((base64: string) => {
    const readyProvider = () => {
      const provider = providerRef.current;
      return provider && hasAppKitSigner(provider) ? provider : undefined;
    };
    const begin = () => {
      const provider = readyProvider();
      if (!provider) return null;
      return startSend(provider, solanaConnection(connectionRef.current), base64);
    };
    if (!modalOpenRef.current) {
      const pending = begin();
      if (pending) return withSignTimeout(pending);
    }
    return withSignTimeout(async () => {
      if (modalOpenRef.current) await closeRef.current();
      const pending = begin();
      if (pending) return pending();
      if (injectedMatches(addressRef.current)) return sendInjected(base64);
      await ensureWalletSigner();
      await waitForWalletModalToClose();
      const started = Date.now();
      while (!readyProvider() && !injectedMatches(addressRef.current) && Date.now() - started < 8_000) {
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      const next = readyProvider();
      if (next) return startSend(next, solanaConnection(connectionRef.current), base64)();
      if (injectedMatches(addressRef.current)) return sendInjected(base64);
      throw new Error("Approve the lock in Reown or your wallet.");
    });
  }, []);
  useRegisterSendTx(send);
  return null;
}
