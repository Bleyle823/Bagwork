import { ComboScreen } from "@/components/trade/combo-screen";
import type { SlipLeg } from "@/components/trade/state";
import { comboWindowOpen } from "@bagwork/engine";
import { listQuestions } from "@/lib/db";
import { comboConflict, slipFromQuestion } from "@/lib/parlay";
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
  const preset: SlipLeg[] = [];
  if (query.preset === "hot") {
    for (const question of questions) {
      if (!comboWindowOpen(question.closesAt)) continue;
      const outcome = question.outcomes.find((item) => item.priceTenths > 80 && item.priceTenths < 920);
      if (!outcome) continue;
      const leg = slipFromQuestion(question, outcome, "yes");
      if (comboConflict(preset, leg)) continue;
      preset.push(leg);
      if (preset.length >= 3) break;
    }
  }

  return (
    <ComboScreen
      questions={questions}
      preset={preset}
      query={query.q ?? ""}
      signedIn={Boolean(session)}
      cashMicro={session?.cashMicro ?? 0}
      league={query.league}
      category={query.category}
      pace={query.pace}
      venue={query.venue}
    />
  );
}
