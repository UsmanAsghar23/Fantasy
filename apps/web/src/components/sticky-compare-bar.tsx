"use client";

import { Button } from "@/components/ui/button";
import { MAX_COMPARE } from "@/types/api";
import Link from "next/link";

export function StickyCompareBar({
  selected,
  onClear,
}: {
  selected: string[];
  onClear: () => void;
}) {
  if (selected.length === 0) return null;

  return (
    <div className="sticky-compare">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 rounded-2xl border border-line bg-surface/95 px-5 py-4 shadow-[0_8px_28px_rgba(17,17,17,0.08)] backdrop-blur">
        <p className="text-sm text-ink">
          <span className="font-semibold tabular-nums">{selected.length}</span>
          <span className="text-muted"> / {MAX_COMPARE} selected for compare</span>
        </p>
        <div className="flex items-center gap-2.5">
          <Button variant="ghost" size="sm" onClick={onClear}>
            Clear
          </Button>
          <Link href={`/compare?ids=${selected.join(",")}`}>
            <Button size="sm">Compare now</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
