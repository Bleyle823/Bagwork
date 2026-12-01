import Link from "next/link";

export function SocialNav({ section, scope }: { section: "feed" | "leaderboard"; scope?: "everyone" | "following" }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Social" className="flex gap-4 text-sm">
        <Link href="/social" className={section === "feed" ? "border-b border-white pb-1 text-white" : "text-[#8d8d98]"}>
          Feed
        </Link>
        <Link href="/social/leaderboard" className={section === "leaderboard" ? "border-b border-white pb-1 text-white" : "text-[#8d8d98]"}>
          Leaderboard
        </Link>
      </nav>
      {section === "feed" ? (
        <nav aria-label="Feed scope" className="flex gap-3 text-sm">
          <Link href="/social" className={scope === "everyone" ? "text-white" : "text-[#8d8d98]"}>
            Everyone
          </Link>
          <Link href="/social/following" className={scope === "following" ? "text-white" : "text-[#8d8d98]"}>
            Following
          </Link>
        </nav>
      ) : (
        <p className="text-sm text-[#8d8d98]">This week</p>
      )}
    </div>
  );
}
