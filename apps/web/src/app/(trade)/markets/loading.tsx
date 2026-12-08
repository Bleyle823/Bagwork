export default function MarketsLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 animate-pulse">
      <div className="h-8 w-48 rounded-lg bg-white/10" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 9 }).map((_, index) => (
          <div key={index} className="h-36 rounded-2xl bg-[#272727]" />
        ))}
      </div>
    </div>
  );
}