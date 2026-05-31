"use client";

import { SportBadge } from "@/components/sport-badge";
import { Button } from "@/components/ui/button";
import { ApiError, getWatchlist, removeFromWatchlist } from "@/lib/api";
import type { PlayerSummary } from "@/types/api";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export default function WatchlistPage() {
  const [items, setItems] = useState<PlayerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getWatchlist();
      setItems(res.items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load watchlist");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleRemove(playerId: string) {
    try {
      await removeFromWatchlist(playerId);
      setItems((prev) => prev.filter((p) => p.id !== playerId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not remove");
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold">Watchlist</h1>
      <p className="mt-1 text-sm text-zinc-400">Players you saved for quick access.</p>

      {error && (
        <p className="mt-4 text-sm text-red-400" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-12 text-center text-zinc-500">Loading…</p>
      ) : items.length === 0 ? (
        <div className="mt-12 rounded-xl border border-dashed border-zinc-700 px-6 py-12 text-center">
          <p className="text-zinc-400">No saved players yet.</p>
          <Link href="/players" className="mt-4 inline-block">
            <Button className="mt-4">Browse players</Button>
          </Link>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {items.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-4 px-4 py-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={`/players/${p.id}`}
                  className="font-medium text-emerald-400 hover:underline"
                >
                  {p.name}
                </Link>
                <SportBadge sport={p.sport} />
                <span className="text-sm text-zinc-500">
                  {p.position ?? "—"} · {p.team_abbreviation ?? "—"}
                </span>
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => handleRemove(p.id)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
