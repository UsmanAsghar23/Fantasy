"use client";

import { InjuryBadge } from "@/components/injury-badge";
import { PageHero, type HeroStat } from "@/components/page-hero";
import { PageShell } from "@/components/page-shell";
import { PlayerHeadshot } from "@/components/player-headshot";
import { SERIES_COLORS, TrendChart } from "@/components/trend-chart";
import { Input } from "@/components/ui/input";
import { WeekWindowChips, parseLastN, weekWindowLabel } from "@/components/week-window-chips";
import { useAuth } from "@/context/auth-context";
import { ApiError, comparePlayers, searchPlayers } from "@/lib/api";
import { useRowLink } from "@/lib/use-row-link";
import { cn, matchupChipClass, ordinal } from "@/lib/utils";
import {
  COMPARE_METRICS,
  MAX_COMPARE,
  type CompareMetric,
  type ComparePlayer,
  type PlayerComparison,
  type PlayerSummary,
} from "@/types/api";
import { ArrowUpRight, ChartLine, Search, X } from "lucide-react";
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

function leaderBy(
  players: ComparePlayer[],
  pick: (p: ComparePlayer) => number | null,
  best: "max" | "min" = "max",
): ComparePlayer | null {
  let leader: ComparePlayer | null = null;
  let leaderValue: number | null = null;
  for (const p of players) {
    const v = pick(p);
    if (v == null) continue;
    if (leaderValue == null || (best === "max" ? v > leaderValue : v < leaderValue)) {
      leader = p;
      leaderValue = v;
    }
  }
  return players.length > 1 ? leader : null;
}

function Leader({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <span className={cn(on && "font-semibold text-accent")}>
      {children}
      {on && <span className="sr-only"> (best)</span>}
    </span>
  );
}

function CompareHero({ stats }: { stats?: HeroStat[] }) {
  return (
    <PageHero
      eyebrow="Analysis"
      title="Settle the debate."
      description={`Up to ${MAX_COMPARE} players, week by week, on one chart. Share the URL to share the comparison.`}
      stats={stats}
    />
  );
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
  const [highlight, setHighlight] = useState(0);

  useEffect(() => {
    const q = query.trim();
    const t = setTimeout(() => {
      if (q.length < 2) {
        setResults([]);
        return;
      }
      searchPlayers({ q, page_size: 8 })
        .then((res) => {
          setResults(res.items);
          setHighlight(0);
        })
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const options = results.filter((p) => !exclude.includes(p.id));
  const showList = open && !disabled && options.length > 0;

  function choose(p: PlayerSummary) {
    onAdd(p);
    setQuery("");
    setResults([]);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showList) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (h + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (h - 1 + options.length) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const p = options[highlight];
      if (p) choose(p);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="relative w-full sm:max-w-sm">
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
      />
      <Input
        placeholder={disabled ? `Maximum of ${MAX_COMPARE} players` : "Add a player…"}
        value={query}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
        className="rounded-full pl-10"
        role="combobox"
        aria-expanded={showList}
        aria-controls="compare-picker-list"
        aria-label="Search players to compare"
      />
      {showList && (
        <ul
          id="compare-picker-list"
          role="listbox"
          className="row-enter absolute z-20 mt-2 w-full overflow-hidden rounded-2xl border border-line bg-surface py-1 shadow-[0_16px_40px_rgba(17,17,17,0.12)]"
        >
          {options.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors",
                  i === highlight ? "bg-paper" : "hover:bg-paper",
                )}
                onMouseEnter={() => setHighlight(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(p)}
              >
                <PlayerHeadshot name={p.name} src={p.headshot_url} size={28} />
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
  const rowLink = useRowLink();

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
  const players = shown?.players ?? [];
  const playersById = new Map(players.map((p) => [p.player_id, p]));
  const current = shown?.current_season;
  const viewingSeason = shown?.season;

  const bestSeason = leaderBy(players, (p) => p.season_avg);
  const bestLast3 = leaderBy(players, (p) => p.last3_avg);
  const bestRank = leaderBy(players, (p) => p.position_rank, "min");

  const stats: HeroStat[] = [
    { label: "Players", value: `${ids.length} / ${MAX_COMPARE}` },
    { label: "Weeks charted", value: shown ? shown.weeks.length : null },
    {
      label: "Best season avg",
      value: bestSeason?.season_avg ?? null,
      decimals: 1,
      hint: bestSeason?.name,
    },
    {
      label: "Hottest last 3",
      value: bestLast3?.last3_avg ?? null,
      decimals: 1,
      hint: bestLast3?.name,
    },
  ];

  return (
    <PageShell hero={<CompareHero stats={stats} />}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <PlayerPicker disabled={ids.length >= MAX_COMPARE} exclude={ids} onAdd={addPlayer} />
        <div className="flex items-center gap-1.5" aria-label={`${ids.length} of ${MAX_COMPARE} selected`}>
          {Array.from({ length: MAX_COMPARE }).map((_, i) => (
            <span
              key={i}
              className="h-2 w-6 rounded-full transition-colors duration-300"
              style={{ backgroundColor: i < ids.length ? SERIES_COLORS[i] : "var(--line)" }}
            />
          ))}
          <span className="ml-2 text-sm text-muted tabular-nums">
            {ids.length} / {MAX_COMPARE}
          </span>
        </div>
      </div>

      {ids.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2.5">
          {ids.map((id, i) => {
            const p = playersById.get(id);
            const name = p?.name ?? added[id]?.name ?? "Loading…";
            const headshot = p?.headshot_url ?? added[id]?.headshot_url ?? null;
            return (
              <span
                key={id}
                className="lift row-enter inline-flex items-center gap-2.5 rounded-full border bg-surface py-1 pl-1 pr-1.5 text-sm"
                style={{ borderColor: SERIES_COLORS[i] }}
              >
                <PlayerHeadshot name={name} src={headshot} size={28} />
                <span className="font-medium text-ink">{name}</span>
                <span
                  aria-hidden
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: SERIES_COLORS[i] }}
                />
                <button
                  type="button"
                  onClick={() => setIds(ids.filter((x) => x !== id))}
                  className="cursor-pointer rounded-full p-1.5 text-muted transition-colors hover:bg-line hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                  aria-label={`Remove ${name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <select
          value={metric}
          onChange={(e) => changeParams({ metric: e.target.value })}
          className="pill-select"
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
            className="pill-select"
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
        <p className="mt-8 rounded-2xl border border-red-600/30 bg-red-50 px-5 py-4 text-sm text-red-800">
          {error}
        </p>
      )}

      {ids.length === 0 ? (
        <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-line/60 text-muted">
            <ChartLine className="h-5 w-5" />
          </span>
          <p className="mt-4 font-medium text-ink">Pick players to put them on one chart.</p>
          <p className="mt-2 text-sm text-muted">
            Search above, or tick players on the{" "}
            <Link href="/players" className="text-accent hover:underline">
              players list
            </Link>
            .
          </p>
        </div>
      ) : !shown ? (
        !error && (
          <p className="mt-10 py-20 text-center text-sm text-muted">Loading comparison…</p>
        )
      ) : (
        <div className={cn("transition-opacity duration-200", loading && "opacity-60")}>
          <section className="mt-8 rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <p className="mb-5 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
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

          <div className="mt-8 min-w-0 overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-paper text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-3.5">Player</th>
                  <th className="px-5 py-3.5 text-right whitespace-nowrap">Season avg</th>
                  <th className="px-5 py-3.5 text-right whitespace-nowrap">Last 3 avg</th>
                  <th className="px-5 py-3.5 text-right whitespace-nowrap">Pos rank</th>
                  <th className="px-5 py-3.5 text-right">Bye</th>
                  <th className="px-5 py-3.5 whitespace-nowrap">Next opponent</th>
                  <th className="px-5 py-3.5">Injury</th>
                  <th className="w-10 py-3.5 pr-5">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.players.map((p, i) => (
                  <tr
                    key={p.player_id}
                    onClick={rowLink(`/players/${p.player_id}`)}
                    className="data-row is-link has-edge border-t border-line"
                    style={{ "--row-edge": SERIES_COLORS[i] } as React.CSSProperties}
                  >
                    <td className="px-5 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <PlayerHeadshot
                          name={p.name}
                          src={p.headshot_url}
                          size={36}
                          className="row-headshot"
                        />
                        <div className="min-w-0">
                          <Link
                            href={`/players/${p.player_id}`}
                            className="block truncate font-medium text-ink transition-colors hover:text-accent focus-visible:outline-none focus-visible:underline"
                          >
                            {p.name}
                          </Link>
                          <span className="mt-0.5 block text-xs text-muted">
                            {p.position ?? "—"} · {p.team ?? "FA"}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      <Leader on={bestSeason?.player_id === p.player_id}>
                        {p.season_avg ?? "—"}
                      </Leader>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      <Leader on={bestLast3?.player_id === p.player_id}>
                        {p.last3_avg ?? "—"}
                      </Leader>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums whitespace-nowrap">
                      <Leader on={bestRank?.player_id === p.player_id}>
                        {p.position_rank != null
                          ? `#${p.position_rank} of ${p.position_total}`
                          : "—"}
                      </Leader>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">{p.bye_week ?? "—"}</td>
                    <td className="px-5 py-3">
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
                    <td className="px-5 py-3">
                      {p.injury_status ? <InjuryBadge status={p.injury_status} /> : "—"}
                    </td>
                    <td className="py-3 pr-5 text-right">
                      <ArrowUpRight aria-hidden className="row-arrow ml-auto h-4 w-4 text-accent" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {players.length > 1 && (
            <p className="mt-4 text-xs text-muted">
              <span className="font-semibold text-accent">Red values</span> lead the group.
            </p>
          )}
        </div>
      )}
    </PageShell>
  );
}

export default function ComparePage() {
  return (
    <Suspense
      fallback={
        <PageShell hero={<CompareHero />} className="py-16 text-center text-muted">
          Loading…
        </PageShell>
      }
    >
      <CompareContent />
    </Suspense>
  );
}
