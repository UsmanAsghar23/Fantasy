"use client";

import { InjuryBadge } from "@/components/injury-badge";
import { PageHero } from "@/components/page-hero";
import { PageShell } from "@/components/page-shell";
import { PlayerHeadshot } from "@/components/player-headshot";
import { Segmented } from "@/components/segmented";
import { TableSkeleton } from "@/components/skeleton";
import { StickyCompareBar } from "@/components/sticky-compare-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, searchPlayers, warmApi } from "@/lib/api";
import { useRowLink } from "@/lib/use-row-link";
import { cn } from "@/lib/utils";
import {
  MAX_COMPARE,
  POSITIONS,
  type PlayerListResponse,
  type PlayerSummary,
  type Position,
} from "@/types/api";
import { ArrowUpRight, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { PLAYERS_PAGE_SIZE as PAGE_SIZE } from "./constants";

const POSITION_OPTIONS = [
  { value: "ALL" as const, label: "All" },
  ...POSITIONS.map((p) => ({ value: p, label: p })),
];

function PlayersHero({
  total,
  position,
  page,
  totalPages,
  selected,
}: {
  total: number | null;
  position: Position | null;
  page: number;
  totalPages: number;
  selected: number;
}) {
  return (
    <PageHero
      eyebrow="Player search"
      title="Every player, ranked."
      description="Players on current NFL rosters, ordered by this season's PPR points. Tap a row for game logs and matchups."
      stats={[
        { label: "Matching", value: total, hint: position ? `${position} only` : "All positions" },
        { label: "Position", value: position ?? "All" },
        { label: "Page", value: `${page} / ${totalPages}` },
        { label: "Compare tray", value: `${selected} / ${MAX_COMPARE}` },
      ]}
    />
  );
}

export function PlayersClient({ initial }: { initial: PlayerListResponse | null }) {
  const [position, setPosition] = useState<Position | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PlayerSummary[]>(initial?.items ?? []);
  const [total, setTotal] = useState<number | null>(initial?.total ?? null);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [, startTransition] = useTransition();
  const rowLink = useRowLink();
  // The server already rendered the default view; skip refetching it on mount.
  const skipFirstFetch = useRef(initial !== null);

  useEffect(() => {
    if (initial) warmApi();
  }, [initial]);

  function toggleSelected(id: string) {
    setSelected((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < MAX_COMPARE
          ? [...prev, id]
          : prev,
    );
  }

  function selectPosition(pos: Position | null) {
    setPosition(pos);
    setPage(1);
  }

  function clearFilters() {
    setQuery("");
    setDebouncedQ("");
    setPosition(null);
    setPage(1);
  }

  useEffect(() => {
    const t = setTimeout(() => {
      const next = query.trim();
      setDebouncedQ(next);
      setPage(1);
    }, 160);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      if (!debouncedQ && !position && page === 1) return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    searchPlayers({
      q: debouncedQ || undefined,
      position: position ?? undefined,
      page,
      page_size: PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled) return;
        startTransition(() => {
          setItems(res.items);
          setTotal(res.total);
        });
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof ApiError ? e.message : "Failed to load players");
        setItems([]);
        setTotal(0);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQ, position, page]);

  const totalPages = Math.max(1, Math.ceil((total ?? 0) / PAGE_SIZE));
  const rankOffset = (page - 1) * PAGE_SIZE;

  return (
    <PageShell
      hero={
        <PlayersHero
          total={total}
          position={position}
          page={page}
          totalPages={totalPages}
          selected={selected.length}
        />
      }
    >
      <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          />
          <Input
            placeholder="Search by name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="rounded-full pl-10"
            aria-label="Search players by name"
          />
        </div>
        <Segmented
          label="Filter by position"
          options={POSITION_OPTIONS}
          value={position ?? "ALL"}
          onChange={(v) => selectPosition(v === "ALL" ? null : v)}
        />
      </div>

      {error && (
        <p className="mb-6 rounded-2xl border border-red-600/30 bg-red-50 px-5 py-4 text-sm text-red-800">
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
      ) : items.length === 0 && error ? null : items.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-line/60 text-muted">
            <SearchX className="h-5 w-5" />
          </span>
          <p className="mt-4 font-medium text-ink">No players match these filters.</p>
          {(debouncedQ || position) && (
            <Button variant="outline" size="sm" className="mt-5" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        <div
          className={cn(
            "min-w-0 overflow-x-auto rounded-2xl border border-line bg-surface transition-opacity duration-200",
            loading && "opacity-60",
          )}
        >
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-paper text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="w-10 py-3.5 pl-5">
                  <span className="sr-only">Select to compare</span>
                </th>
                <th className="w-12 px-2 py-3.5 text-right">#</th>
                <th className="px-5 py-3.5">Name</th>
                <th className="px-5 py-3.5">Pos</th>
                <th className="px-5 py-3.5">Team</th>
                <th className="px-5 py-3.5 text-right">Bye</th>
                <th className="w-10 py-3.5 pr-5">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((p, i) => {
                const isSelected = selected.includes(p.id);
                return (
                  <tr
                    key={p.id}
                    onClick={rowLink(`/players/${p.id}`)}
                    className={cn(
                      "row-enter data-row is-link border-t border-line",
                      isSelected && "is-selected",
                    )}
                    style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
                  >
                    <td className="py-3 pl-5">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={!isSelected && selected.length >= MAX_COMPARE}
                        onChange={() => toggleSelected(p.id)}
                        className="h-4 w-4 cursor-pointer accent-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                        aria-label={`Select ${p.name} to compare`}
                      />
                    </td>
                    <td className="px-2 py-3 text-right font-display tabular-nums text-muted">
                      {debouncedQ ? "—" : rankOffset + i + 1}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <PlayerHeadshot
                          name={p.name}
                          src={p.headshot_url}
                          size={36}
                          className="row-headshot"
                        />
                        <div className="flex min-w-0 items-center gap-2">
                          <Link
                            href={`/players/${p.id}`}
                            className="truncate font-medium text-ink transition-colors hover:text-accent focus-visible:outline-none focus-visible:underline"
                          >
                            {p.name}
                          </Link>
                          <InjuryBadge status={p.injury_status} />
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-muted">{p.position ?? "—"}</td>
                    <td className="px-5 py-3 text-muted">{p.team_abbreviation ?? "—"}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-muted">
                      {p.bye_week ?? "—"}
                    </td>
                    <td className="py-3 pr-5 text-right">
                      <ArrowUpRight aria-hidden className="row-arrow ml-auto h-4 w-4 text-accent" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(total ?? 0) > 0 && (
        <div className="mt-6 flex items-center justify-between text-sm text-muted">
          <span>
            {total} player{total !== 1 ? "s" : ""}
          </span>
          <div className="flex gap-2.5">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <span className="flex items-center px-2 tabular-nums">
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
