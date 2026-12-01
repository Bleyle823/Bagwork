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
  const [questions, session] = await Promise.all([listQuestions(), readSession()]);
  const wanted = new Set(["lakers-yes", "sas-yes", "bayern"]);
  const preset: SlipLeg[] =
    query.preset === "hot"
      ? questions.flatMap((question) =>
          question.outcomes
            .filter((outcome) => wanted.has(outcome.id))
            .map((outcome) => ({
              questionId: question.id,
              outcomeId: outcome.id,
              title: question.title,
              name: outcome.name,
              priceTenths: outcome.priceTenths,
              color: outcome.color,
              badge: outcome.badge,
            })),
        )
      : [];

  return (
    <ComboScreen
      questions={questions}
      preset={preset}
      signedIn={Boolean(session)}
      cashMicro={session?.cashMicro ?? 0}
    />
  );
}
