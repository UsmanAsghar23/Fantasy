"use client";

import { InjuryBadge } from "@/components/injury-badge";
import { PlayerHeadshot } from "@/components/player-headshot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, searchPlayers } from "@/lib/api";
import { MAX_COMPARE, POSITIONS, type PlayerSummary, type Position } from "@/types/api";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";

function PlayersContent() {
  const [position, setPosition] = useState<Position | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PlayerSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  function toggleSelected(id: string) {
    setSelected((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < MAX_COMPARE
          ? [...prev, id]
          : prev,
    );
  }

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await searchPlayers({
        q: debouncedQ || undefined,
        position: position ?? undefined,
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
  }, [debouncedQ, position, page]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, position]);

  useEffect(() => {
    load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Player search</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Players on current NFL rosters, ranked by this season&apos;s PPR points.
        </p>
      </div>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center">
        <Input
          placeholder="Search by name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="sm:max-w-xs"
        />
        <div className="flex flex-wrap gap-2 sm:shrink-0">
          {[null, ...POSITIONS].map((pos) => (
            <Button
              key={pos ?? "all"}
              variant={position === pos ? "default" : "outline"}
              size="sm"
              onClick={() => setPosition(pos)}
            >
              {pos ?? "All"}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2 sm:ml-auto">
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => setSelected([])}
              className="text-xs text-zinc-500 hover:text-zinc-300"
            >
              Clear
            </button>
          )}
          {selected.length > 0 ? (
            <Link href={`/compare?ids=${selected.join(",")}`}>
              <Button size="sm" className="whitespace-nowrap">
                Compare selected ({selected.length})
              </Button>
            </Link>
          ) : (
            <Button size="sm" className="whitespace-nowrap" disabled>
              Compare selected (0)
            </Button>
          )}
        </div>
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
              <th className="w-10 py-3 pl-4">
                <span className="sr-only">Select to compare</span>
              </th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Pos</th>
              <th className="px-4 py-3">Team</th>
              <th className="px-4 py-3">Bye</th>
            </tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-zinc-500">
                  Loading…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-zinc-500">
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
                  <td className="py-2 pl-4">
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      disabled={!selected.includes(p.id) && selected.length >= MAX_COMPARE}
                      onChange={() => toggleSelected(p.id)}
                      className="h-4 w-4 accent-emerald-500 disabled:opacity-30"
                      aria-label={`Select ${p.name} to compare`}
                      title={
                        !selected.includes(p.id) && selected.length >= MAX_COMPARE
                          ? `Compare up to ${MAX_COMPARE} players`
                          : undefined
                      }
                    />
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-3">
                      <PlayerHeadshot name={p.name} src={p.headshot_url} />
                      <Link
                        href={`/players/${p.id}`}
                        className="font-medium text-emerald-400 hover:underline"
                      >
                        {p.name}
                      </Link>
                      <InjuryBadge status={p.injury_status} />
                    </div>
                  </td>
                  <td className="px-4 py-2 text-zinc-400">{p.position ?? "—"}</td>
                  <td className="px-4 py-2 text-zinc-400">
                    {p.team_abbreviation ?? "—"}
                  </td>
                  <td className="px-4 py-2 text-zinc-400 tabular-nums">
                    {p.bye_week ?? "—"}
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
