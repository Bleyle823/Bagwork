import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-6 py-24">
      <h1 className="text-4xl font-semibold">That market is not on the book.</h1>
      <Link href="/markets" className="mt-6 inline-block text-[#ffb088]">
        Back to markets
      </Link>
    </div>
  );
}
