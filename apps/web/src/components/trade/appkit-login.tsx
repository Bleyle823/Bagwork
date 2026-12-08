"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAppKit, useAppKitAccount, useAppKitState, useDisconnect } from "@reown/appkit/react";
import { postJson } from "@/lib/post";
import { notifySessionUpdated } from "@/lib/session-sync";
import {
  bindWalletDisconnect,
  bindWalletLogin,
  failWalletWait,
  isLockPrompting,
  setWalletModalOpen,
  walletHasSigner,
  type WalletPrompt,
} from "./appkit-bus";
import { useSendTx } from "./send-chain";

function solanaAddress(value: string | undefined) {
  if (!value) return undefined;
  const raw = value.includes(":") ? (value.split(":").pop() ?? value) : value;
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw) ? raw : undefined;
}

type IdentityPayload = { provider: "wallet" | "google" | "email"; subject: string; email?: string };

function displayNameFromEmail(email: string | undefined) {
  const local = email?.split("@")[0]?.replace(/[^A-Za-z0-9 _.']/g, "") ?? "";
  const trimmed = local.trim().slice(0, 20);
  if (trimmed.length >= 3) return trimmed;
  return "trader";
}

function buildIdentities(
  wallet: string,
  embedded?: { authProvider?: string; user?: { email?: string | null } },
): IdentityPayload[] {
  const out: IdentityPayload[] = [{ provider: "wallet", subject: wallet }];
  const email = embedded?.user?.email?.trim();
  const auth = embedded?.authProvider;
  if (email && (auth === "google" || auth === "email" || !auth)) {
    out.push({ provider: auth === "google" ? "google" : "email", subject: email.toLowerCase(), email });
  }
  return out;
}

function onboardedKey(address: string) {
  return `bagwork:onboarded:${address}`;
}

function hasOnboarded(address: string) {
  try {
    return sessionStorage.getItem(onboardedKey(address)) === "1";
  } catch {
    return false;
  }
}

const onboardedMemory = new Set<string>();

function markOnboarded(address: string) {
  onboardedMemory.add(address);
  try {
    sessionStorage.setItem(onboardedKey(address), "1");
  } catch {
    /* ignore */
  }
}

function hasOnboardedAny(address: string) {
  return onboardedMemory.has(address) || hasOnboarded(address);
}

async function confirmDeposit(sendTx: (transaction: string) => Promise<string>, transaction: string) {
  const signature = await sendTx(transaction);
  const response = await postJson("/api/deposit/confirm", { signature });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? "Test USDC minted but Bagwork could not record it.");
  return body;
}

export function AppKitLoginBridge() {
  const { open } = useAppKit();
  const { open: modalOpen, connectingWallet } = useAppKitState();
  const { disconnect } = useDisconnect();
  const account = useAppKitAccount({ namespace: "solana" });
  const { address, isConnected } = account;
  const embeddedWalletInfo = (
    account as { embeddedWalletInfo?: { authProvider?: string; user?: { email?: string | null } } }
  ).embeddedWalletInfo;
  const sendTx = useSendTx();
  const sendRef = useRef(sendTx);
  sendRef.current = sendTx;
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const posting = useRef(false);
  const opening = useRef<Promise<void> | null>(null);
  const sawModal = useRef(false);
  const funded = useRef<string | null>(null);
  const wantSessionSync = useRef(false);
  const wallet = solanaAddress(address);

  async function openWallet(reason: WalletPrompt = "sign-in") {
    wantSessionSync.current = true;
    if (reason === "lock") {
      setError(null);
      setHint("Connect with Google or Phantom in Reown to lock this bet.");
    }
    if (walletHasSigner()) return;
    if (opening.current) return opening.current;
    if (modalOpen || connectingWallet) return;
    const run = (async () => {
      try {
        await open({ view: "Connect", namespace: "solana" });
      } catch (caught) {
        const text = caught instanceof Error ? caught.message : "";
        if (/previous request|Connection declined/i.test(text)) {
          setError("Phantom already has a prompt open. Approve it or close it, then click Sign in again.");
        } else if (text) {
          setError(text);
        }
      } finally {
        opening.current = null;
      }
    })();
    opening.current = run;
    return run;
  }

  useEffect(() => bindWalletLogin((reason) => openWallet(reason)), [open, modalOpen, connectingWallet]);
  useEffect(() => bindWalletDisconnect(() => disconnect()), [disconnect]);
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
      failWalletWait("Connect with Reown (Google or Phantom) to lock this bet.");
    }, 5_000);
    return () => window.clearTimeout(timer);
  }, [connectingWallet, modalOpen]);

  useEffect(() => {
    setSlot(document.getElementById("bagwork-sign-in"));
  }, []);

  useEffect(() => {
    if (!wantSessionSync.current) return;
    if (!isConnected || !wallet || modalOpen || connectingWallet) return;
    if (funded.current === wallet || posting.current) return;
    if (hasOnboardedAny(wallet)) {
      funded.current = wallet;
      return;
    }
    posting.current = true;
    const address = wallet;
    const identities = buildIdentities(address, embeddedWalletInfo ?? undefined);
    const displayName = displayNameFromEmail(embeddedWalletInfo?.user?.email ?? undefined);
    void (async () => {
      try {
        let current = await fetch("/api/session")
          .then((response) => response.json())
          .catch(() => null);
        if (current?.session?.address === address && Number(current?.session?.cashMicro ?? 0) > 0) {
          if (!current.session.email && identities.some((item) => item.email)) {
            await postJson("/api/session", { address, displayName, identities }).catch(() => undefined);
          }
          funded.current = address;
          markOnboarded(address);
          notifySessionUpdated();
          return;
        }
        if (current?.session?.address !== address) {
          const response = await postJson("/api/session", { address, displayName, identities });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error ?? "Could not sign in.");
          current = body;
        }
        if (funded.current === address) return;
        const cash = Number(current?.session?.cashMicro ?? 0);
        if (cash > 0 && !isLockPrompting()) {
          funded.current = address;
          markOnboarded(address);
          notifySessionUpdated();
          return;
        }
        if (isLockPrompting() && cash > 0) {
          funded.current = address;
          markOnboarded(address);
          notifySessionUpdated();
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
        markOnboarded(address);
        notifySessionUpdated();
      } catch (caught) {
        const text = caught instanceof Error ? caught.message : "Could not sign in.";
        setError(/previous request|Connection declined/i.test(text) ? "Phantom already has a prompt open. Approve it or close it, then try again." : text);
      } finally {
        posting.current = false;
      }
    })();
  }, [connectingWallet, embeddedWalletInfo, isConnected, modalOpen, wallet]);

  const button = (
    <button type="button" className="relative z-40 rounded-full bg-card px-4 py-1.5 text-sm" onClick={() => void openWallet()}>
      Sign in
    </button>
  );

  return (
    <>
      {slot ? createPortal(button, slot) : null}
      {hint && !error ? (
        <p className="fixed bottom-4 left-1/2 z-[1000000] max-w-[min(520px,calc(100%-2rem))] -translate-x-1/2 rounded-2xl bg-card px-4 py-2 text-center text-sm text-[#c4b6ff]">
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
