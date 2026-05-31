"use client";

import { SportBadge } from "@/components/sport-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, searchPlayers } from "@/lib/api";
import type { PlayerSummary, SportCode } from "@/types/api";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

const SPORTS: { code: SportCode | ""; label: string }[] = [
  { code: "", label: "All" },
  { code: "nfl", label: "NFL" },
  { code: "nba", label: "NBA" },
];

function PlayersContent() {
  const searchParams = useSearchParams();
  const initialSport = searchParams.get("sport");
  const [sport, setSport] = useState<SportCode | "">(
    initialSport === "nfl" || initialSport === "nba" ? initialSport : "",
  );
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PlayerSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await searchPlayers({
        sport: sport || undefined,
        q: debouncedQ || undefined,
        page,
        page_size: 20,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load players");
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [sport, debouncedQ, page]);

  useEffect(() => {
    setPage(1);
  }, [sport, debouncedQ]);

  useEffect(() => {
    load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Player search</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Search NFL and NBA players synced from the API.
        </p>
      </div>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex gap-2">
          {SPORTS.map((s) => (
            <Button
              key={s.code || "all"}
              variant={sport === s.code ? "default" : "outline"}
              size="sm"
              onClick={() => setSport(s.code)}
            >
              {s.label}
            </Button>
          ))}
        </div>
        <Input
          placeholder="Search by name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="max-w-md"
        />
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-red-900/50 bg-red-950/30 px-4 py-3 text-sm text-red-300">
          {error}
          {error.includes("fetch") && (
            <span className="block mt-1 text-zinc-400">
              Is the API running at {process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}?
            </span>
          )}
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-zinc-800">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-800 bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Sport</th>
              <th className="px-4 py-3">Pos</th>
              <th className="px-4 py-3">Team</th>
            </tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-12 text-center text-zinc-500">
                  Loading…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-12 text-center text-zinc-500">
                  No players found. Run{" "}
                  <code className="text-zinc-400">python -m scripts.sync_stats</code> first.
                </td>
              </tr>
            ) : (
              items.map((p) => (
                <tr
                  key={p.id}
                  className="border-t border-zinc-800/80 hover:bg-zinc-900/50"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/players/${p.id}`}
                      className="font-medium text-emerald-400 hover:underline"
                    >
                      {p.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <SportBadge sport={p.sport} />
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{p.position ?? "—"}</td>
                  <td className="px-4 py-3 text-zinc-400">
                    {p.team_abbreviation ?? "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <div className="mt-4 flex items-center justify-between text-sm text-zinc-400">
          <span>
            {total} player{total !== 1 ? "s" : ""}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <span className="flex items-center px-2">
              {page} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}

export default function PlayersPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl flex-1 px-4 py-16 text-center text-zinc-500">
          Loading…
        </main>
      }
    >
      <PlayersContent />
    </Suspense>
  );
}
