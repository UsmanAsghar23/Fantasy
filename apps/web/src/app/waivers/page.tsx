"use client";

import { InjuryBadge } from "@/components/injury-badge";
import { PlayerHeadshot } from "@/components/player-headshot";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import {
  ApiError,
  addTarget,
  getTrending,
} from "@/lib/api";
import { cn, matchupRankClass, ordinal } from "@/lib/utils";
import {
  MAX_COMPARE,
  POSITIONS,
  type Position,
  type TrendingPlayer,
  type TrendingResponse,
} from "@/types/api";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

export default function WaiversPage() {
  const { user } = useAuth();
  const [kind, setKind] = useState<"add" | "drop">("add");
  const [position, setPosition] = useState<Position | "ALL">("ALL");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [data, setData] = useState<TrendingResponse | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(
        await getTrending({
          type: kind,
          availableOnly: availableOnly && !!user,
        }),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load trending");
    } finally {
      setLoading(false);
    }
  }, [kind, availableOnly, user]);

  useEffect(() => {
    load();
  }, [load]);

  const items = useMemo(() => {
    const list = data?.items ?? [];
    if (position === "ALL") return list;
    return list.filter((p) => p.position === position);
  }, [data, position]);

  function toggleSelected(id: string) {
    setSelected((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < MAX_COMPARE
          ? [...prev, id]
          : prev,
    );
  }

  async function target(player: TrendingPlayer) {
    if (!user) {
      setError("Sign in to add targets");
      return;
    }
    setMessage(null);
    setError(null);
    try {
      await addTarget(player.player_id);
      setMessage(`Added ${player.name} to targets`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not add target");
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Waivers</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Players trending on Sleeper in the last 24 hours.
          </p>
        </div>
        {selected.length > 0 && (
          <Link href={`/compare?ids=${selected.join(",")}`}>
            <Button size="sm">Compare selected ({selected.length})</Button>
          </Link>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {(["add", "drop"] as const).map((t) => (
          <Button
            key={t}
            size="sm"
            variant={kind === t ? "default" : "outline"}
            onClick={() => setKind(t)}
          >
            {t === "add" ? "Trending adds" : "Trending drops"}
          </Button>
        ))}
        <select
          value={position}
          onChange={(e) => setPosition(e.target.value as Position | "ALL")}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
          aria-label="Filter by position"
        >
          <option value="ALL">All positions</option>
          {POSITIONS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        {user && data?.has_active_league && (
          <label className="ml-2 flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            Available in your league
          </label>
        )}
      </div>

      {message && <p className="mt-4 text-sm text-emerald-400">{message}</p>}
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

      {loading ? (
        <p className="mt-12 text-center text-zinc-500">Loading trending…</p>
      ) : items.length === 0 ? (
        <p className="mt-12 text-center text-sm text-zinc-500">No trending players matched.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="w-10 py-3 pl-4">
                  <span className="sr-only">Select</span>
                </th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3 text-right">Count</th>
                <th className="px-4 py-3 text-right">Season</th>
                <th className="px-4 py-3 text-right">Last 3</th>
                <th className="px-4 py-3">Next</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr
                  key={p.player_id}
                  className={cn(
                    "border-t border-zinc-800/80",
                    p.rostered_in_league && "opacity-60",
                  )}
                >
                  <td className="py-2 pl-4">
                    <input
                      type="checkbox"
                      checked={selected.includes(p.player_id)}
                      disabled={
                        !selected.includes(p.player_id) && selected.length >= MAX_COMPARE
                      }
                      onChange={() => toggleSelected(p.player_id)}
                      className="h-4 w-4 accent-emerald-500 disabled:opacity-30"
                      aria-label={`Select ${p.name}`}
                    />
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-3">
                      <PlayerHeadshot name={p.name} src={p.headshot_url} />
                      <div className="min-w-0">
                        <Link
                          href={`/players/${p.player_id}`}
                          className="block truncate font-medium text-emerald-400 hover:underline"
                        >
                          {p.name}
                        </Link>
                        <span className="text-xs text-zinc-500">
                          {p.position ?? "—"} · {p.team ?? "FA"}
                          {p.rostered_in_league ? " · rostered" : ""}
                        </span>
                        <InjuryBadge status={p.injury_status} />
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{p.count}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{p.season_avg ?? "—"}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{p.last3_avg ?? "—"}</td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    {p.next_opponent ? (
                      <>
                        {p.next_opponent}
                        {p.next_opponent_rank_vs_pos != null && (
                          <span
                            className={cn(
                              "ml-1 text-xs",
                              matchupRankClass(p.next_opponent_rank_vs_pos),
                            )}
                          >
                            ({ordinal(p.next_opponent_rank_vs_pos)} vs {p.position})
                          </span>
                        )}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!user}
                      onClick={() => target(p)}
                    >
                      Add to targets
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-6 text-xs text-zinc-500">
        {data?.attribution ?? "Trending data from Sleeper"}
      </p>
    </main>
  );
}
