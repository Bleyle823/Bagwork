"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RowAction({
  href,
  body,
  label,
}: {
  href: string;
  body: Record<string, string | number>;
  label: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="text-right">
      <button
        type="button"
        className="rounded-full bg-white/10 px-3 py-1.5 text-sm"
        onClick={async () => {
          const response = await fetch(href, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          const payload = await response.json();
          setMessage(response.ok ? "Done" : payload.error ?? "Failed");
          if (response.ok) router.refresh();
        }}
      >
        {label}
      </button>
      {message ? <p className="mt-1 text-xs text-[#9a9aa6]">{message}</p> : null}
    </div>
  );
}
