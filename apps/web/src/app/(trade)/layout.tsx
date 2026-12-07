import { Shell } from "@/components/trade/shell";
import { Providers } from "@/components/trade/state";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function TradeLayout({ children }: { children: React.ReactNode }) {
  const session = await readSession().catch(() => null);
  return (
    <Providers session={session}>
      <Shell session={session}>{children}</Shell>
    </Providers>
  );
}
