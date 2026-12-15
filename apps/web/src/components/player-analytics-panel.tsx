"use client";

import { TrendChart } from "@/components/trend-chart";
import { WeekWindowChips, weekWindowLabel } from "@/components/week-window-chips";
import { matchupChipClass, ordinal } from "@/lib/utils";
import type { NextOpponent, PlayerAnalytics, PlayerComparison } from "@/types/api";
import { TrendingDown, TrendingUp } from "lucide-react";

function matchupHint(next: NextOpponent, position: string | null) {
  if (next.defense_rank == null || !position) return undefined;
  const total = next.rank_total ? ` of ${next.rank_total}` : "";
  const allowed =
    next.defense_fpts_allowed != null ? ` · ${next.defense_fpts_allowed} pts/g allowed` : "";
  return (
    <span className={matchupChipClass(next.defense_rank)}>
      {ordinal(next.defense_rank)} toughest{total} vs {position}
      {allowed}
    </span>
  );
}

function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
}) {
  return (
    <div className="lift rounded-lg border border-line bg-surface px-4 py-3">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function PlayerAnalyticsPanel({
  analytics,
  seasonTrend,
  chartLastN,
  onChartLastNChange,
  loading,
  error,
}: {
  analytics: PlayerAnalytics | null;
  /** Single-player comparison: the chart's week-by-week season. */
  seasonTrend: PlayerComparison | null;
  chartLastN: number | null;
  onChartLastNChange: (lastN: number | null) => void;
  loading: boolean;
  error: string | null;
}) {
  if (loading) {
    return (
      <section className="mt-10 animate-pulse">
        <div className="h-6 w-40 rounded bg-line" />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-20 rounded-lg bg-line/60" />
          ))}
        </div>
        <div className="mt-6 h-72 rounded-lg bg-line/40" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="mt-10">
        <h2 className="text-lg font-semibold">Analytics</h2>
        <p className="mt-4 rounded-lg border border-red-600/30 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      </section>
    );
  }

  if (!analytics) {
    return null;
  }

  const trend = analytics.trend_vs_season;
  const next = analytics.next_opponent;
  const trendLabel =
    trend == null
      ? "—"
      : trend > 0
        ? `+${trend} vs season`
        : `${trend} vs season`;

  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">Analytics</h2>
      <p className="mt-1 text-sm text-muted">
        Last {analytics.last_n_games} games · {analytics.metric_label}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <MetricCard
          label={`${analytics.last_n_games}-game avg`}
          value={
            analytics.rolling_average != null
              ? String(analytics.rolling_average)
              : "—"
          }
        />
        <MetricCard
          label="Season per game"
          value={
            analytics.season_average_per_game != null
              ? String(analytics.season_average_per_game)
              : "—"
          }
        />
        <MetricCard
          label="Trend"
          value={trendLabel}
          hint={
            trend != null && trend > 0 ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <TrendingUp className="h-3 w-3" /> Hot stretch
              </span>
            ) : trend != null && trend < 0 ? (
              <span className="inline-flex items-center gap-1 text-amber-700">
                <TrendingDown className="h-3 w-3" /> Cooling off
              </span>
            ) : undefined
          }
        />
        <MetricCard
          label="Position rank"
          value={
            analytics.position_rank != null && analytics.position_total != null
              ? `#${analytics.position_rank} / ${analytics.position_total}`
              : "—"
          }
          hint={
            analytics.position_percentile != null
              ? `${analytics.position_percentile}th percentile`
              : undefined
          }
        />
        <MetricCard
          label={next ? `Next · week ${next.week}` : "Next game"}
          value={next ? `${next.home_away === "A" ? "@ " : "vs "}${next.abbreviation}` : "—"}
          hint={next ? matchupHint(next, analytics.position) : undefined}
        />
      </div>

      {seasonTrend && seasonTrend.players[0] && (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-muted">
              {seasonTrend.season} · {weekWindowLabel(chartLastN)}
              {chartLastN != null ? " (completed)" : ""} · {seasonTrend.metric_label}
            </p>
            <WeekWindowChips value={chartLastN} onChange={onChartLastNChange} />
          </div>
          <TrendChart
            series={[
              {
                id: seasonTrend.players[0].player_id,
                name: seasonTrend.players[0].name,
                points: seasonTrend.players[0].points,
                average: seasonTrend.players[0].season_avg,
              },
            ]}
            weeks={seasonTrend.weeks}
            metricLabel={seasonTrend.metric_label}
            defaultShowAverages
          />
        </div>
      )}
    </section>
  );
}
