"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAppKit, useAppKitAccount, useAppKitProvider, useAppKitState, useDisconnect } from "@reown/appkit/react";
import type { Provider } from "@reown/appkit-adapter-solana/react";
import { postJson } from "@/lib/post";
import { notifySessionUpdated } from "@/lib/session-sync";
import {
  bindWalletDisconnect,
  bindWalletLogin,
  failWalletWait,
  setWalletModalOpen,
  sessionSyncPaused,
  walletHasSigner,
  type WalletPrompt,
} from "./appkit-bus";
import { hasAppKitSigner } from "./appkit-send";
import { injectedSignerAddress, pickSolanaAddress, useSendTx } from "./send-chain";

type IdentityPayload = { provider: "wallet" | "google" | "email"; subject: string; email?: string };

/** Survives router.refresh / RSC reload — avoids session-sync loops. */
const syncedWallets = new Set<string>();

function displayNameFromEmail(email: string | undefined) {
  const local = email?.split("@")[0]?.replace(/[^A-Za-z0-9 _.']/g, "") ?? "";
  const trimmed = local.trim().slice(0, 20);
  if (trimmed.length >= 3) return trimmed;
  return "trader";
}

function buildIdentities(
  wallet: string,
  embedded?: {
    authProvider?: string;
    user?: { email?: string | null };
  },
): IdentityPayload[] {
  const out: IdentityPayload[] = [{ provider: "wallet", subject: wallet }];
  const email = embedded?.user?.email?.trim();
  const auth = embedded?.authProvider;
  if (email && (auth === "google" || auth === "email" || !auth)) {
    out.push({ provider: auth === "google" ? "google" : "email", subject: email.toLowerCase(), email });
  }
  return out;
}

async function confirmDeposit(sendTx: (transaction: string) => Promise<string>, transaction: string) {
  const signature = await sendTx(transaction);
  const response = await postJson("/api/deposit/confirm", { signature });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? "Test USDC minted but Bagwork could not record it.");
  return body;
}

function SignInPortal({
  disabled,
  appKitError,
  onClick,
}: {
  disabled?: boolean;
  appKitError: string | null;
  onClick: () => void;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    function findSlot() {
      const node = document.getElementById("bagwork-sign-in");
      if (node) setSlot(node);
    }
    findSlot();
    const observer = new MutationObserver(findSlot);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const button = (
    <button
      type="button"
      className="relative z-40 rounded-full bg-[#272727] px-4 py-1.5 text-sm disabled:opacity-60"
      disabled={disabled}
      onClick={onClick}
    >
      Sign in
    </button>
  );

  return (
    <>
      {slot ? createPortal(button, slot) : button}
      {appKitError ? (
        <p className="fixed bottom-4 left-1/2 z-[1000000] max-w-[min(520px,calc(100%-2rem))] -translate-x-1/2 rounded-2xl bg-[#2a1216] px-4 py-2 text-center text-sm text-[#ff8d97]">
          {appKitError}
        </p>
      ) : null}
    </>
  );
}

export function AppKitLoginBridge({ appKitReady, appKitError }: { appKitReady: boolean; appKitError: string | null }) {
  if (!appKitReady) {
    return (
      <SignInPortal
        appKitError={appKitError ?? (appKitError === null ? null : appKitError)}
        disabled
        onClick={() => undefined}
      />
    );
  }
  return <AppKitLoginActive />;
}

function AppKitLoginActive() {
  const { open } = useAppKit();
  const { open: modalOpen, connectingWallet } = useAppKitState();
  const { disconnect } = useDisconnect();
  const account = useAppKitAccount({ namespace: "solana" });
  const { walletProvider } = useAppKitProvider<Provider>("solana");
  const { isConnected, embeddedWalletInfo } = account;
  const sendTx = useSendTx();
  const sendRef = useRef(sendTx);
  sendRef.current = sendTx;
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const posting = useRef(false);
  const opening = useRef<Promise<void> | null>(null);
  const sawModal = useRef(false);
  const funded = useRef<string | null>(null);
  const wallet = pickSolanaAddress(account);
  const signerReady = hasAppKitSigner(walletProvider as Parameters<typeof hasAppKitSigner>[0]) || Boolean(wallet && injectedSignerAddress() === wallet);

  const openWallet = useCallback(
    async (reason: WalletPrompt = "sign-in") => {
      if (reason === "lock") {
        setError(null);
        setHint("Connect with Google, email, Solflare, or Phantom in Reown to lock this bet.");
      }
      if (walletHasSigner()) {
        return;
      }
      if (opening.current) return opening.current;
      if (modalOpen || connectingWallet) return;
      const run = (async () => {
        try {
          await open({ view: "Connect", namespace: "solana" });
        } catch (caught) {
          const text = caught instanceof Error ? caught.message : "";
          if (/previous request|Connection declined/i.test(text)) {
            setError("Your wallet already has a prompt open. Approve it or close it, then click Sign in again.");
          } else if (text) {
            setError(text);
          }
        } finally {
          opening.current = null;
        }
      })();
      opening.current = run;
      return run;
    },
    [connectingWallet, modalOpen, open],
  );

  useEffect(() => bindWalletLogin((reason) => openWallet(reason)), [openWallet]);
  useEffect(
    () =>
      bindWalletDisconnect(async () => {
        syncedWallets.clear();
        funded.current = null;
        disconnect();
      }),
    [disconnect],
  );
  useEffect(() => {
    setWalletModalOpen(Boolean(modalOpen || connectingWallet));
  }, [connectingWallet, modalOpen]);
  useEffect(() => {
    if (modalOpen || connectingWallet) {
      sawModal.current = true;
      return;
    }
    if (!sawModal.current) return;
    const timer = window.setTimeout(() => {
      sawModal.current = false;
      if (walletHasSigner()) {
        setHint(null);
        return;
      }
      failWalletWait("Connect with Reown (Google, email, Solflare, or Phantom) to lock this bet.");
    }, 5_000);
    return () => window.clearTimeout(timer);
  }, [connectingWallet, modalOpen]);

  useEffect(() => {
    function findSlot() {
      const node = document.getElementById("bagwork-sign-in");
      if (node) setSlot(node);
    }
    findSlot();
    const observer = new MutationObserver(findSlot);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (sessionSyncPaused() || !wallet || !signerReady) return;
    if (posting.current) return;
    if (syncedWallets.has(wallet) && funded.current === wallet) return;
    posting.current = true;
    setSyncing(true);
    const address = wallet;
    const identities = buildIdentities(wallet, embeddedWalletInfo ?? undefined);
    const displayName = displayNameFromEmail(embeddedWalletInfo?.user?.email ?? undefined);
    void (async () => {
      try {
        if (sessionSyncPaused()) return;
        let current = await fetch("/api/session")
          .then((response) => response.json())
          .catch(() => null);
        if (sessionSyncPaused()) return;
        if (current?.session?.address === address) {
          if (!current.session.email && identities.some((item) => item.email)) {
            await postJson("/api/session", { address, displayName, identities }).catch(() => undefined);
          }
          funded.current = address;
          syncedWallets.add(address);
          notifySessionUpdated();
          return;
        }
        if (sessionSyncPaused()) return;
        const response = await postJson("/api/session", { address, displayName, identities });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Could not sign in.");
        current = body;
        notifySessionUpdated();
        const cash = Number(current?.session?.cashMicro ?? 0);
        if (cash > 0) {
          funded.current = address;
          syncedWallets.add(address);
          return;
        }
        const deposit = await postJson("/api/deposit", { topUp: true });
        const fundedBody = await deposit.json().catch(() => ({}));
        if (!deposit.ok) throw new Error(fundedBody.error ?? "Could not mint test USDC.");
        if (fundedBody.transaction) {
          await new Promise((resolve) => setTimeout(resolve, 700));
          await confirmDeposit(sendRef.current, fundedBody.transaction);
        }
        funded.current = address;
        syncedWallets.add(address);
        notifySessionUpdated();
      } catch (caught) {
        const text = caught instanceof Error ? caught.message : "Could not sign in.";
        setError(/previous request|Connection declined/i.test(text) ? "Your wallet already has a prompt open. Approve it or close it, then try again." : text);
      } finally {
        posting.current = false;
        setSyncing(false);
      }
    })();
  }, [embeddedWalletInfo, isConnected, signerReady, wallet]);

  const preparing = Boolean(wallet) && !signerReady;
  const button = (
    <button
      type="button"
      className="relative z-40 rounded-full bg-[#272727] px-4 py-1.5 text-sm disabled:opacity-60"
      disabled={syncing || preparing}
      onClick={() => void openWallet()}
    >
      {syncing ? "Signing in…" : preparing ? "Setting up wallet…" : "Sign in"}
    </button>
  );

  return (
    <>
      {slot ? createPortal(button, slot) : button}
      {hint && !error ? (
        <p className="fixed bottom-4 left-1/2 z-[1000000] max-w-[min(520px,calc(100%-2rem))] -translate-x-1/2 rounded-2xl bg-[#1b1630] px-4 py-2 text-center text-sm text-[#c4b6ff]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="fixed bottom-4 left-1/2 z-[1000000] max-w-[min(520px,calc(100%-2rem))] -translate-x-1/2 rounded-2xl bg-[#2a1216] px-4 py-2 text-center text-sm text-[#ff8d97]">
          {error}
        </p>
      ) : null}
    </>
  );
}