import { useEffect, useState } from "react";

export type WalletPrompt = "sign-in" | "lock";

type Waiter = {
  resolve: () => void;
  reject: (error: Error) => void;
};

let openFn: ((reason: WalletPrompt) => void | Promise<void>) | null = null;
let disconnectFn: (() => Promise<void>) | null = null;
let signerReady = false;
let waiters: Waiter[] = [];
const listeners = new Set<(ready: boolean) => void>();
let lockDepth = 0;
let walletModalOpen = false;
let pauseSync = false;

export function pauseSessionSync(paused: boolean) {
  pauseSync = paused;
}

export function sessionSyncPaused() {
  return pauseSync;
}

function notifySigner(ready: boolean) {
  signerReady = ready;
  for (const listener of listeners) listener(ready);
  if (!ready) return;
  const pending = waiters;
  waiters = [];
  for (const waiter of pending) waiter.resolve();
}

export function requestWalletLogin() {
  void openFn?.("sign-in");
}

export function bindWalletLogin(fn: (reason: WalletPrompt) => void | Promise<void>) {
  openFn = fn;
  return () => {
    if (openFn === fn) openFn = null;
  };
}

export function requestWalletDisconnect() {
  return disconnectFn?.() ?? Promise.resolve();
}

export function bindWalletDisconnect(fn: () => Promise<void>) {
  disconnectFn = fn;
  return () => {
    if (disconnectFn === fn) disconnectFn = null;
  };
}

export function setWalletSignerReady(ready: boolean) {
  notifySigner(ready);
}

export function walletHasSigner() {
  return signerReady;
}

export function subscribeWalletSigner(listener: (ready: boolean) => void) {
  listeners.add(listener);
  listener(signerReady);
  return () => {
    listeners.delete(listener);
  };
}

export function failWalletWait(message: string) {
  if (waiters.length === 0) return;
  const pending = waiters;
  waiters = [];
  const error = new Error(message);
  for (const waiter of pending) waiter.reject(error);
}

export function isLockPrompting() {
  return lockDepth > 0;
}

export async function withLockPrompt<T>(run: () => Promise<T>) {
  lockDepth += 1;
  try {
    return await run();
  } finally {
    lockDepth = Math.max(0, lockDepth - 1);
  }
}

export function setWalletModalOpen(open: boolean) {
  walletModalOpen = open;
}

export async function waitForWalletModalToClose() {
  if (!walletModalOpen) return;
  const started = Date.now();
  while (walletModalOpen && Date.now() - started < 8_000) {
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
}

async function waitForSession() {
  const started = Date.now();
  while (Date.now() - started < 12_000) {
    const body = await fetch("/api/session")
      .then((response) => response.json())
      .catch(() => null);
    if (body?.session?.address) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Sign in with Reown to lock this bet.");
}

export async function ensureWalletSigner() {
  if (!signerReady) {
    await openFn?.("lock");
    if (!signerReady) {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          waiters = waiters.filter((waiter) => waiter !== current);
          reject(new Error("Connect with Reown (Google, email, Solflare, or Phantom) to lock this bet."));
        }, 90_000);
        const current: Waiter = {
          resolve() {
            window.clearTimeout(timeout);
            resolve();
          },
          reject(error) {
            window.clearTimeout(timeout);
            reject(error);
          },
        };
        waiters.push(current);
      });
    }
  }
  await waitForSession();
}

export function useWalletSigner() {
  const [canSign, setCanSign] = useState(walletHasSigner);
  useEffect(() => subscribeWalletSigner(setCanSign), []);
  return { canSign, ensure: ensureWalletSigner };
}
