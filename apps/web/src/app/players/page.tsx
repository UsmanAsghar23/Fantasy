"use client";

import { InjuryBadge } from "@/components/injury-badge";
import { PageHeader, PageShell } from "@/components/page-shell";
import { PlayerHeadshot } from "@/components/player-headshot";
import { TableSkeleton } from "@/components/skeleton";
import { StickyCompareBar } from "@/components/sticky-compare-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, searchPlayers } from "@/lib/api";
import { cn } from "@/lib/utils";
import { MAX_COMPARE, POSITIONS, type PlayerSummary, type Position } from "@/types/api";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState, useTransition } from "react";

function PlayersContent() {
  const [position, setPosition] = useState<Position | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PlayerSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [, startTransition] = useTransition();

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
    const t = setTimeout(() => setDebouncedQ(query.trim()), 160);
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
      startTransition(() => {
        setItems(res.items);
        setTotal(res.total);
      });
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
    <PageShell>
      <PageHeader
        title="Player search"
        description="Players on current NFL rosters, ranked by this season's PPR points."
      />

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
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-red-600/30 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
          {error.includes("fetch") && (
            <span className="mt-1 block text-muted">
              Is the API running at {process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}?
            </span>
          )}
        </p>
      )}

      {loading && items.length === 0 ? (
        <TableSkeleton rows={8} cols={4} />
      ) : (
        <div
          className={cn(
            "overflow-hidden rounded-xl border border-line bg-surface transition-opacity duration-200",
            loading && "opacity-60",
          )}
        >
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-paper text-xs uppercase tracking-wide text-muted">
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
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted">
                    No players found. Run{" "}
                    <code className="text-muted">python -m scripts.sync_stats</code> first.
                  </td>
                </tr>
              ) : (
                items.map((p, i) => (
                  <tr
                    key={p.id}
                    className="row-enter border-t border-line hover:bg-paper"
                    style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
                  >
                    <td className="py-2 pl-4">
                      <input
                        type="checkbox"
                        checked={selected.includes(p.id)}
                        disabled={!selected.includes(p.id) && selected.length >= MAX_COMPARE}
                        onChange={() => toggleSelected(p.id)}
                        className="h-4 w-4 accent-red-600 disabled:opacity-30"
                        aria-label={`Select ${p.name} to compare`}
                      />
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-3">
                        <PlayerHeadshot name={p.name} src={p.headshot_url} />
                        <Link
                          href={`/players/${p.id}`}
                          className="font-medium text-accent transition-colors hover:text-accent-hover"
                        >
                          {p.name}
                        </Link>
                        <InjuryBadge status={p.injury_status} />
                      </div>
                    </td>
                    <td className="px-4 py-2 text-muted">{p.position ?? "—"}</td>
                    <td className="px-4 py-2 text-muted">{p.team_abbreviation ?? "—"}</td>
                    <td className="px-4 py-2 tabular-nums text-muted">{p.bye_week ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <div className="mt-4 flex items-center justify-between text-sm text-muted">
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

      <StickyCompareBar selected={selected} onClear={() => setSelected([])} />
    </PageShell>
  );
}

export default function PlayersPage() {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageHeader title="Player search" description="Loading roster…" />
          <TableSkeleton rows={8} cols={4} />
        </PageShell>
      }
    >
      <PlayersContent />
    </Suspense>
  );
}
