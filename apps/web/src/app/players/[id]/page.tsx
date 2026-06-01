"use client";

import { PlayerAnalyticsPanel } from "@/components/player-analytics-panel";
import { SportBadge } from "@/components/sport-badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { ApiError, addToWatchlist, getPlayer, getPlayerAnalytics } from "@/lib/api";
import { formatStatKey, pickDisplayStats } from "@/lib/stats-display";
import type { PlayerAnalytics, PlayerDetail } from "@/types/api";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

export default function PlayerDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const { user } = useAuth();
  const [player, setPlayer] = useState<PlayerDetail | null>(null);
  const [analytics, setAnalytics] = useState<PlayerAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [watchMsg, setWatchMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setAnalyticsLoading(true);
    setError(null);
    setAnalyticsError(null);

    const playerPromise = getPlayer(id, 15).then((data) => {
      setPlayer(data);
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

  async function handleAddWatchlist() {
    if (!user) return;
    setWatchMsg(null);
    try {
      await addToWatchlist(id);
      setWatchMsg("Added to watchlist");
    } catch (e) {
      setWatchMsg(e instanceof ApiError ? e.message : "Could not add");
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl flex-1 px-4 py-16 text-center text-zinc-500 sm:px-6">
        Loading player…
      </main>
    );
  }

  if (error || !player) {
    return (
      <main className="mx-auto max-w-6xl flex-1 px-4 py-16 sm:px-6">
        <p className="text-red-400">{error ?? "Player not found"}</p>
        <Link href="/players" className="mt-4 inline-block text-emerald-400 hover:underline">
          ← Back to search
        </Link>
      </main>
    );
  }

  const latestSeason = player.season_stats[0];

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <Link
        href="/players"
        className="text-sm text-zinc-500 hover:text-zinc-300"
      >
        ← Players
      </Link>

      <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold">{player.name}</h1>
            <SportBadge sport={player.sport} />
          </div>
          <p className="mt-2 text-zinc-400">
            {player.position ?? "—"} · {player.team_abbreviation ?? "Free agent"}
            {player.status ? ` · ${player.status}` : ""}
          </p>
        </div>
        {user ? (
          <Button onClick={handleAddWatchlist}>Add to watchlist</Button>
        ) : (
          <Link href={`/login?next=/players/${id}`}>
            <Button variant="outline">Sign in to save</Button>
          </Link>
        )}
      </div>
      {watchMsg && (
        <p className="mt-2 text-sm text-emerald-400">{watchMsg}</p>
      )}

      <PlayerAnalyticsPanel
        analytics={analytics}
        loading={analyticsLoading}
        error={analyticsError}
      />

      {latestSeason ? (
        <section className="mt-10">
          <h2 className="text-lg font-semibold">
            Season {latestSeason.season} ({latestSeason.games_played} games)
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {pickDisplayStats(latestSeason.stats).map(([key, val]) => (
              <div
                key={key}
                className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3"
              >
                <p className="text-xs uppercase tracking-wide text-zinc-500">
                  {formatStatKey(key)}
                </p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{val}</p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="mt-10">
          <h2 className="text-lg font-semibold">Season stats</h2>
          <p className="mt-4 text-sm text-zinc-500">No season stats synced yet.</p>
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Recent games</h2>
        {player.recent_game_logs.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-500">No game logs yet.</p>
        ) : (
          <div className="mt-4 overflow-hidden rounded-xl border border-zinc-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-800 bg-zinc-900/80 text-xs uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Opp</th>
                  <th className="px-4 py-3">Stats</th>
                </tr>
              </thead>
              <tbody>
                {player.recent_game_logs.map((log, i) => (
                  <tr key={`${log.game_date}-${i}`} className="border-t border-zinc-800/80">
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-300">
                      {log.game_date}
                    </td>
                    <td className="px-4 py-3">{log.opponent_abbreviation ?? "—"}</td>
                    <td className="px-4 py-3 text-zinc-400">
                      {pickDisplayStats(log.stats, 5)
                        .map(([k, v]) => `${formatStatKey(k)} ${v}`)
                        .join(" · ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
