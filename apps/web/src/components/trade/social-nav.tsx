import Link from "next/link";

export function SocialNav({ section, scope }: { section: "feed" | "leaderboard"; scope?: "everyone" | "following" }) {
  return (
    <div className="mb-6">
      <nav aria-label="Social" className="flex items-baseline gap-3">
        <Link href="/social" className={`text-2xl font-semibold ${section === "feed" ? "text-white" : "text-[#6f6f78]"}`}>
          Feed
        </Link>
        <Link href="/social/leaderboard" className={`text-2xl font-semibold ${section === "leaderboard" ? "text-white" : "text-[#6f6f78]"}`}>
          Leaderboard
        </Link>
      </nav>
      {section === "feed" ? (
        <nav aria-label="Whose trades" className="mt-4 flex gap-4 border-b border-white/[0.06] text-sm">
          <Link href="/social" className={scope === "everyone" ? "border-b-2 border-white pb-2" : "pb-2 text-[#9a9aa6]"}>
            Everyone
          </Link>
          <Link href="/social/following" className={scope === "following" ? "border-b-2 border-white pb-2" : "pb-2 text-[#9a9aa6]"}>
            Following
          </Link>
        </nav>
      ) : (
        <p className="mt-3 text-sm text-[#8d8d98]">This week</p>
      )}
    </div>
  );
}
