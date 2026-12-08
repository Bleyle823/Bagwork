"use client";

import { getWallets } from "@wallet-standard/app";

type ConnectFn = (...args: unknown[]) => Promise<unknown>;

let tail: Promise<void> = Promise.resolve();
let connectPending: Promise<unknown> | null = null;

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function shareConnect(connect: ConnectFn): ConnectFn {
  return (...args) => {
    if (connectPending) return connectPending;
    const pending = enqueue(() => connect(...args)).finally(() => {
      if (connectPending === pending) connectPending = null;
    });
    connectPending = pending;
    return pending;
  };
}

function shareMethod(method: ConnectFn): ConnectFn {
  return (...args) => enqueue(() => method(...args));
}

function replace(target: object, key: string, next: ConnectFn) {
  try {
    Object.defineProperty(target, key, { value: next, writable: true, configurable: true });
  } catch {
    try {
      (target as Record<string, unknown>)[key] = next;
    } catch {
      return false;
    }
  }
  return true;
}

function patchProvider(provider: object) {
  const record = provider as {
    connect?: ConnectFn;
    signTransaction?: ConnectFn;
    signAndSendTransaction?: ConnectFn;
    sendTransaction?: ConnectFn;
    signMessage?: ConnectFn;
    __bagworkQueue?: boolean;
  };
  if (record.__bagworkQueue) return;
  if (typeof record.connect === "function") replace(record, "connect", shareConnect(record.connect.bind(record)));
  if (typeof record.signTransaction === "function") replace(record, "signTransaction", shareMethod(record.signTransaction.bind(record)));
  if (typeof record.signAndSendTransaction === "function") {
    replace(record, "signAndSendTransaction", shareMethod(record.signAndSendTransaction.bind(record)));
  }
  if (typeof record.sendTransaction === "function") replace(record, "sendTransaction", shareMethod(record.sendTransaction.bind(record)));
  if (typeof record.signMessage === "function") replace(record, "signMessage", shareMethod(record.signMessage.bind(record)));
  record.__bagworkQueue = true;
}

function patchWallet(wallet: { features?: object }) {
  const features = wallet.features as Record<string, unknown> | undefined;
  if (!features) return;
  for (const feature of Object.values(features)) {
    if (feature && typeof feature === "object") patchProvider(feature);
  }
}

const installed = globalThis as typeof globalThis & { __bagworkWalletQueue?: boolean };

export function installWalletQueue() {
  if (typeof window === "undefined" || installed.__bagworkWalletQueue) return;
  installed.__bagworkWalletQueue = true;
  const { get, on } = getWallets();
  for (const wallet of get()) patchWallet(wallet);
  on("register", (...wallets) => {
    for (const wallet of wallets) patchWallet(wallet);
  });
}
