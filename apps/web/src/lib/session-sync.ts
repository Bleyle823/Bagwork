/** Client-only session bump without router.refresh() (avoids full RSC reload loops). */

export function notifySessionUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("bagwork:session"));
}

export function onSessionUpdated(listener: () => void) {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("bagwork:session", listener);
  return () => window.removeEventListener("bagwork:session", listener);
}