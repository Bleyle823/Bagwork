import { ensureWalletSigner, withLockPrompt } from "./appkit-bus";

export async function placeAndLock<T extends { transaction?: string; signature?: string }>(opts: {
  canSign: boolean;
  signedIn: boolean;
  sendTx: (transaction: string) => Promise<string>;
  onStatus: (message: string) => void;
  refreshQuote?: () => Promise<void>;
  submit: () => Promise<T>;
  confirm: (signature: string, placed: T) => Promise<T>;
}) {
  return withLockPrompt(async () => {
    if (!opts.signedIn) {
      opts.onStatus("Connect with Reown or your wallet to lock this bet.");
      await ensureWalletSigner();
      await opts.refreshQuote?.();
    }
    opts.onStatus("Preparing the lock…");
    const placed = await opts.submit();
    if (placed.transaction) {
      opts.onStatus("Approve the lock in Reown or your wallet.");
      const signature = await opts.sendTx(placed.transaction);
      return opts.confirm(signature, placed);
    }
    throw new Error("Approve the lock in Reown or your wallet.");
  });
}
