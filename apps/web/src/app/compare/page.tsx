"use client";

import { InjuryBadge } from "@/components/injury-badge";
import { PageHeader, PageShell } from "@/components/page-shell";
import { PlayerHeadshot } from "@/components/player-headshot";
import { SERIES_COLORS, TrendChart } from "@/components/trend-chart";
import { Input } from "@/components/ui/input";
import { WeekWindowChips, parseLastN, weekWindowLabel } from "@/components/week-window-chips";
import { useAuth } from "@/context/auth-context";
import { ApiError, comparePlayers, searchPlayers } from "@/lib/api";
import { cn, matchupChipClass, ordinal } from "@/lib/utils";
import {
  COMPARE_METRICS,
  MAX_COMPARE,
  type CompareMetric,
  type PlayerComparison,
  type PlayerSummary,
} from "@/types/api";
import { X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";

function isMetric(value: string | null): value is CompareMetric {
  return COMPARE_METRICS.some((m) => m.key === value);
}

function parseIds(raw: string | null): string[] {
  const ids = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(ids)].slice(0, MAX_COMPARE);
}

function PlayerPicker({
  disabled,
  exclude,
  onAdd,
}: {
  disabled: boolean;
  exclude: string[];
  onAdd: (player: PlayerSummary) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlayerSummary[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const q = query.trim();
    const t = setTimeout(() => {
      if (q.length < 2) {
        setResults([]);
        return;
      }
      searchPlayers({ q, page_size: 8 })
        .then((res) => setResults(res.items))
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const options = results.filter((p) => !exclude.includes(p.id));

  return (
    <div className="relative w-full sm:max-w-sm">
      <Input
        placeholder={
          disabled ? `Maximum of ${MAX_COMPARE} players` : "Add a player…"
        }
        value={query}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        aria-label="Search players to compare"
      />
      {open && !disabled && options.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-line bg-surface shadow-xl">
          {options.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-line"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onAdd(p);
                  setQuery("");
                  setResults([]);
                  setOpen(false);
                }}
              >
                <PlayerHeadshot name={p.name} src={p.headshot_url} size={24} />
                <span className="font-medium text-ink">{p.name}</span>
                <span className="ml-auto text-xs text-muted">
                  {p.position ?? "—"} · {p.team_abbreviation ?? "FA"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CompareContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const ids = useMemo(() => parseIds(searchParams.get("ids")), [searchParams]);
  const metricParam = searchParams.get("metric");
  const metric: CompareMetric = isMetric(metricParam)
    ? metricParam
    : user
      ? `fpts_${user.default_scoring}`
      : "fpts_ppr";
  const season = Number(searchParams.get("season")) || undefined;
  const lastN = parseLastN(searchParams.get("last_n")) ?? undefined;

  const [data, setData] = useState<PlayerComparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, PlayerSummary>>({});

  const updateUrl = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      const qs = next.toString().replace(/%2C/g, ",");
      router.replace(qs ? `/compare?${qs}` : "/compare", { scroll: false });
    },
    [router, searchParams],
  );

  const idsKey = ids.join(",");
  useEffect(() => {
    if (!idsKey) return;
    let cancelled = false;
    comparePlayers(idsKey.split(","), { metric, season, last_n: lastN })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Failed to load comparison");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idsKey, metric, season, lastN]);

  function setIds(next: string[]) {
    setLoading(next.length > 0);
    updateUrl({ ids: next.length ? next.join(",") : null });
  }

  function addPlayer(player: PlayerSummary) {
    if (ids.length >= MAX_COMPARE || ids.includes(player.id)) return;
    setAdded((prev) => ({ ...prev, [player.id]: player }));
    setIds([...ids, player.id]);
  }

  function changeParams(changes: Record<string, string | null>) {
    setLoading(true);
    updateUrl(changes);
  }

  const shown = idsKey && data ? data : null;
  const playersById = new Map(shown?.players.map((p) => [p.player_id, p]));
  const current = shown?.current_season;
  const viewingSeason = shown?.season;

  return (
    <PageShell>
      <PageHeader
        title="Compare players"
        description={`Up to ${MAX_COMPARE} players, week by week. Share the URL to share the comparison.`}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <PlayerPicker disabled={ids.length >= MAX_COMPARE} exclude={ids} onAdd={addPlayer} />
        <span className="text-xs text-muted">
          {ids.length} / {MAX_COMPARE} selected
        </span>
      </div>

      {ids.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {ids.map((id, i) => {
            const name = playersById.get(id)?.name ?? added[id]?.name ?? "Loading…";
            return (
              <span
                key={id}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-3 pr-1 text-sm"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: SERIES_COLORS[i] }}
                />
                {name}
                <button
                  type="button"
                  onClick={() => setIds(ids.filter((x) => x !== id))}
                  className="rounded-full p-1 text-muted hover:bg-line hover:text-ink"
                  aria-label={`Remove ${name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <select
          value={metric}
          onChange={(e) => changeParams({ metric: e.target.value })}
          className="h-8 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
          aria-label="Metric"
        >
          {COMPARE_METRICS.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
        {current != null && (
          <select
            value={String(viewingSeason ?? current)}
            onChange={(e) => changeParams({ season: e.target.value })}
            className="h-8 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
            aria-label="Season"
          >
            <option value={current}>This season ({current})</option>
            <option value={current - 1}>Last season ({current - 1})</option>
          </select>
        )}
        <WeekWindowChips
          value={lastN ?? null}
          onChange={(n) => changeParams({ last_n: n != null ? String(n) : null })}
        />
      </div>

      {error && (
        <p className="mt-6 rounded-lg border border-red-600/30 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {ids.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-line py-16 text-center text-sm text-muted">
          Search for a player above, or pick players on the{" "}
          <Link href="/players" className="text-accent hover:underline">
            players list
          </Link>
          .
        </p>
      ) : !shown ? (
        !error && (
          <p className="mt-8 py-16 text-center text-sm text-muted">Loading comparison…</p>
        )
      ) : (
        <div className={cn("transition-opacity", loading && "opacity-60")}>
          <section className="mt-6 rounded-xl border border-line bg-surface p-4">
            <p className="mb-4 text-sm font-medium text-muted">
              {shown.season} · {weekWindowLabel(lastN ?? null)}
              {lastN != null ? " (completed)" : ""} · {shown.metric_label}
            </p>
            <TrendChart
              series={shown.players.map((p) => ({
                id: p.player_id,
                name: p.name,
                points: p.points,
                average: p.season_avg,
              }))}
              weeks={shown.weeks}
              metricLabel={shown.metric_label}
            />
          </section>

          <div className="mt-6 overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">Player</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Season avg</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Last 3 avg</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Pos rank</th>
                  <th className="px-4 py-3 text-right">Bye</th>
                  <th className="px-4 py-3 whitespace-nowrap">Next opponent</th>
                  <th className="px-4 py-3">Injury</th>
                </tr>
              </thead>
              <tbody>
                {shown.players.map((p, i) => (
                  <tr key={p.player_id} className="border-t border-line">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-3">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: SERIES_COLORS[i] }}
                        />
                        <PlayerHeadshot name={p.name} src={p.headshot_url} />
                        <div className="min-w-0">
                          <Link
                            href={`/players/${p.player_id}`}
                            className="block truncate font-medium text-accent hover:underline"
                          >
                            {p.name}
                          </Link>
                          <span className="text-xs text-muted">
                            {p.position ?? "—"} · {p.team ?? "FA"}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{p.season_avg ?? "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{p.last3_avg ?? "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums whitespace-nowrap">
                      {p.position_rank != null
                        ? `#${p.position_rank} of ${p.position_total}`
                        : "—"}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{p.bye_week ?? "—"}</td>
                    <td className="px-4 py-2">
                      {p.next_opponent ? (
                        <span
                          className={matchupChipClass(p.next_opponent_rank_vs_pos)}
                          title={
                            p.next_opponent_rank_vs_pos != null
                              ? `${ordinal(p.next_opponent_rank_vs_pos)} toughest vs ${p.position}`
                              : undefined
                          }
                        >
                          {p.next_opponent}
                          {p.next_opponent_rank_vs_pos != null && (
                            <span className="ml-1 opacity-80">
                              · {ordinal(p.next_opponent_rank_vs_pos)}
                            </span>
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {p.injury_status ? <InjuryBadge status={p.injury_status} /> : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </PageShell>
  );
}

export default function ComparePage() {
  return (
    <Suspense
      fallback={
        <PageShell className="py-16 text-center text-muted">
          Loading…
        </PageShell>
      }
    >
      <CompareContent />
    </Suspense>
  );
}
