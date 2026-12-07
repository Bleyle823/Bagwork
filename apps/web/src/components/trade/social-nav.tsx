import Link from "next/link";

export function SocialNav({ section, scope }: { section: "feed" | "leaderboard"; scope?: "everyone" | "following" }) {
  return (
    <div className="mb-6">
      <nav aria-label="Social" className="flex items-baseline gap-3">
        <Link href="/social" className={`text-2xl font-semibold ${section === "feed" ? "text-ink font-medium" : "text-faint"}`}>
          Feed
        </Link>
        <Link href="/social/leaderboard" className={`text-2xl font-semibold ${section === "leaderboard" ? "text-ink font-medium" : "text-faint"}`}>
          Leaderboard
        </Link>
      </nav>
      {section === "feed" ? (
        <nav aria-label="Whose trades" className="mt-4 flex gap-4 border-b border-line text-sm">
          <Link href="/social" className={scope === "everyone" ? "border-b-2 border-ink pb-2" : "pb-2 text-faint"}>
            Everyone
          </Link>
          <Link href="/social/following" className={scope === "following" ? "border-b-2 border-ink pb-2" : "pb-2 text-faint"}>
            Following
          </Link>
        </nav>
      ) : (
        <p className="mt-3 text-sm text-faint">This week</p>
      )}
    </div>
  );
}
