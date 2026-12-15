"use client";

import { GameLogsTable } from "@/components/game-logs-table";
import { InjuryBadge } from "@/components/injury-badge";
import { PageShell } from "@/components/page-shell";
import { PlayerAnalyticsPanel } from "@/components/player-analytics-panel";
import { PlayerHeadshot } from "@/components/player-headshot";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import {
  ApiError,
  addTarget,
  comparePlayers,
  getPlayer,
  getPlayerAnalytics,
} from "@/lib/api";
import { formatStat, statKeysFor, statLabel } from "@/lib/stats-display";
import type { PlayerAnalytics, PlayerComparison, PlayerDetail } from "@/types/api";
import { GitCompareArrows } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

export default function PlayerDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const { user } = useAuth();
  const [player, setPlayer] = useState<PlayerDetail | null>(null);
  const [analytics, setAnalytics] = useState<PlayerAnalytics | null>(null);
  const [seasonTrend, setSeasonTrend] = useState<PlayerComparison | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [watchMsg, setWatchMsg] = useState<string | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null);
  const [chartLastN, setChartLastN] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setAnalyticsLoading(true);
    setError(null);
    setAnalyticsError(null);

    const playerPromise = getPlayer(id, 40).then((data) => {
      setPlayer(data);
      const initialSeason =
        data.season_stats[0]?.season ?? data.recent_game_logs[0]?.season ?? null;
      setSelectedSeason(initialSeason);
      setLoading(false);
    }).catch((e) => {
      setError(e instanceof ApiError ? e.message : "Failed to load player");
      setLoading(false);
    });

    const analyticsPromise = getPlayerAnalytics(id, {
      last_n: 5,
      chart_games: 10,
    }).then((data) => {
      setAnalytics(data);
      setAnalyticsLoading(false);
    }).catch((e) => {
      setAnalyticsError(
        e instanceof ApiError ? e.message : "Failed to load analytics",
      );
      setAnalyticsLoading(false);
    });

    await Promise.all([playerPromise, analyticsPromise]);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (selectedSeason == null) {
      setSeasonTrend(null);
      return;
    }
    let cancelled = false;
    comparePlayers([id], {
      season: selectedSeason,
      last_n: chartLastN ?? undefined,
    })
      .then((res) => {
        if (!cancelled) setSeasonTrend(res);
      })
      .catch(() => {
        if (!cancelled) setSeasonTrend(null);
      });
    return () => {
      cancelled = true;
    };
  }, [id, selectedSeason, chartLastN]);

  async function handleAddTarget() {
    if (!user) return;
    setWatchMsg(null);
    try {
      await addTarget(id);
      setWatchMsg("Added to targets");
    } catch (e) {
      setWatchMsg(e instanceof ApiError ? e.message : "Could not add");
    }
  }

  function selectSeason(season: number) {
    setSelectedSeason(season);
  }

  if (loading) {
    return (
      <PageShell className="py-16 text-center text-muted">
        Loading player…
      </PageShell>
    );
  }

  if (error || !player) {
    return (
      <PageShell className="py-16">
        <p className="text-red-700">{error ?? "Player not found"}</p>
        <Link href="/players" className="mt-4 inline-block text-accent hover:underline">
          ← Back to search
        </Link>
      </PageShell>
    );
  }

  const seasonStat =
    player.season_stats.find((s) => s.season === selectedSeason) ?? player.season_stats[0];
  const activeSeason = selectedSeason ?? seasonStat?.season ?? null;
  const seasonGameLogs = player.recent_game_logs.filter(
    (log) =>
      (log.season_type ?? "REG") === "REG" &&
      (activeSeason == null || log.season === activeSeason),
  );
  const statKeys = statKeysFor(player.position);

  return (
    <PageShell>
      <Link
        href="/players"
        className="text-sm text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        ← Players
      </Link>

      <div className="mt-8 flex flex-wrap items-start justify-between gap-6">
        <div className="flex items-center gap-5">
          <PlayerHeadshot name={player.name} src={player.headshot_url} size={72} />
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-semibold uppercase tracking-wide text-ink">
                {player.name}
              </h1>
              <InjuryBadge status={player.injury_status} />
            </div>
            <p className="mt-2.5 text-muted">
              {player.position ?? "—"} · {player.team_abbreviation ?? "Free agent"}
              {player.bye_week ? ` · Bye week ${player.bye_week}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href={`/compare?ids=${id}`}>
            <Button variant="outline">
              <GitCompareArrows className="mr-2 h-4 w-4" />
              Compare
            </Button>
          </Link>
          {user ? (
            <Button onClick={handleAddTarget}>Add to targets</Button>
          ) : (
            <Link href={`/login?next=/players/${id}`}>
              <Button variant="outline">Sign in to save</Button>
            </Link>
          )}
        </div>
      </div>
      {watchMsg && (
        <p className="mt-3 text-sm text-accent">{watchMsg}</p>
      )}

      <PlayerAnalyticsPanel
        analytics={analytics}
        seasonTrend={seasonTrend}
        chartLastN={chartLastN}
        onChartLastNChange={setChartLastN}
        loading={analyticsLoading}
        error={analyticsError}
      />

      {seasonStat ? (
        <section className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-ink">
              {seasonStat.season} season ({seasonStat.games_played} games)
            </h2>
            {player.season_stats.length > 1 && (
              <select
                value={String(seasonStat.season)}
                onChange={(e) => selectSeason(Number(e.target.value))}
                className="pill-select"
                aria-label="Season"
              >
                {player.season_stats.map((s) => (
                  <option key={s.season} value={s.season}>
                    {s.season} season
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[...statKeys, "fpts_half", "fpts_std"]
              .filter((key, i, keys) => keys.indexOf(key) === i)
              .map((key) => (
                <div
                  key={key}
                  className="rounded-2xl border border-line bg-surface px-5 py-4"
                >
                  <p className="text-xs uppercase tracking-wide text-muted">
                    {statLabel(key)}
                  </p>
                  <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
                    {formatStat(seasonStat.stats[key])}
                  </p>
                </div>
              ))}
          </div>
        </section>
      ) : (
        <section className="mt-12">
          <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-ink">
            Season stats
          </h2>
          <p className="mt-4 text-sm text-muted">No season stats synced yet.</p>
        </section>
      )}

      <section className="mt-12">
        <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-ink">
          Recent games{activeSeason ? ` · ${activeSeason}` : ""}
        </h2>
        {seasonGameLogs.length === 0 ? (
          <p className="mt-5 text-sm text-muted">
            {activeSeason
              ? `No game logs for ${activeSeason}.`
              : "No game logs yet."}
          </p>
        ) : (
          <GameLogsTable logs={seasonGameLogs} statKeys={statKeys} />
        )}
      </section>
    </PageShell>
  );
}
