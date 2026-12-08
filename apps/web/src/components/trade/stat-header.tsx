import { formatUsd } from "@/lib/money";

export function StatHeader({
  name,
  figures,
}: {
  name: string;
  figures: { label: string; value: string; tone?: "up" | "down" }[];
}) {
  const initials = (name || "BW").slice(0, 2).toUpperCase();
  return (
    <section aria-label="Account" className="rounded-3xl border border-white/10 bg-[#1c1c20] p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#2e2e34] text-base font-medium">{initials}</span>
        <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight">{name}</h1>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {figures.map((figure) => (
          <div key={figure.label} className="rounded-2xl bg-black/25 px-3 py-3">
            <dt className="text-xs text-[#9a9aa6]">{figure.label}</dt>
            <dd
              className={`mt-1 text-lg font-semibold tabular-nums ${
                figure.tone === "down" ? "text-[#ff8d97]" : figure.tone === "up" ? "text-[#43ae53]" : "text-white"
              }`}
            >
              {figure.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function signedTone(micro: number): "up" | "down" | undefined {
  if (micro > 0) return "up";
  if (micro < 0) return "down";
  return undefined;
}

export function usdFigure(micro: number) {
  return formatUsd(micro);
}
