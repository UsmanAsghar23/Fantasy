"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PageShell } from "@/components/page-shell";

/** Former watchlist route; targets now live on My Team. */
export default function WatchlistRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/my-team#targets");
  }, [router]);
  return (
    <PageShell className="py-16 text-center text-muted">
      Redirecting to My Team…
    </PageShell>
  );
}
