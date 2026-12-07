"use client";

export default function TradeError({ error }: { error: Error }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-24 text-center">
      <p className="text-lg font-medium">The book is unavailable.</p>
      <p className="mt-2 text-sm text-[#9a9aa6]">
        {error.message === "The book is unavailable."
          ? "Set DATABASE_URL to a Postgres database and restart the dev server."
          : error.message}
      </p>
    </div>
  );
}
