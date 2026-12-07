"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/post";

export function FollowButton({ name, following }: { name: string; following: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(following);
  const [pending, setPending] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      className="rounded-full bg-[#2a2a30] px-3 py-1 text-sm"
      onClick={async () => {
        setPending(true);
        const response = await postJson("/api/follow", { name });
        setPending(false);
        if (response.status === 401) return;
        if (response.ok) {
          const body = (await response.json()) as { following?: boolean };
          setOn(Boolean(body.following));
          router.refresh();
        }
      }}
    >
      {on ? "Following" : "Follow"}
    </button>
  );
}
