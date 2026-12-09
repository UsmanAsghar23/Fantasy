"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Former watchlist route; targets now live on My Team. */
export default function WatchlistRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/my-team#targets");
  }, [router]);
  return (
    <main className="mx-auto max-w-6xl flex-1 px-4 py-16 text-center text-zinc-500">
      Redirecting to My Team…
    </main>
  );
}
