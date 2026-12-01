import { ComboScreen } from "@/components/trade/combo-screen";
import type { SlipLeg } from "@/components/trade/state";
import { listQuestions } from "@/lib/db";
import { readSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ComboPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const [questions, session] = await Promise.all([
    listQuestions().catch(() => []),
    readSession().catch(() => null),
  ]);
  const preset: SlipLeg[] =
    query.preset === "hot"
      ? questions
          .flatMap((question) => {
            const outcome = question.outcomes.find((item) => item.priceTenths > 80 && item.priceTenths < 920);
            if (!outcome) return [];
            return [
              {
                questionId: question.id,
                outcomeId: outcome.id,
                title: question.title,
                name: outcome.name,
                priceTenths: outcome.priceTenths,
                color: outcome.color,
                badge: outcome.badge,
                side: "yes" as const,
              },
            ];
          })
          .slice(0, 3)
      : [];

  return (
    <ComboScreen
      questions={questions}
      preset={preset}
      query={query.q ?? ""}
      signedIn={Boolean(session)}
      cashMicro={session?.cashMicro ?? 0}
    />
  );
}
