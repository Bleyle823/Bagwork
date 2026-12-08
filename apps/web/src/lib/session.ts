import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { createAccount, deleteSession, sessionByHash } from "./db";
import type { SessionView } from "./types";

const COOKIE = "bagwork_session";

function hash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function readSession(): Promise<SessionView | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  return sessionByHash(hash(token));
}

export type SessionIdentityInput = {
  provider: "wallet" | "google" | "email";
  subject: string;
  email?: string | null;
};

export async function openSession(
  displayName: string,
  options: { address?: string; privyUserId?: string; identities?: SessionIdentityInput[] } = {},
): Promise<SessionView> {
  const token = randomBytes(32).toString("base64url");
  const session = await createAccount(displayName, hash(token), options);
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return session;
}

export async function closeSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await deleteSession(hash(token));
  jar.delete(COOKIE);
}
