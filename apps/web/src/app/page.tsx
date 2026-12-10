"use client";

import { PlayerHeadshot } from "@/components/player-headshot";
import { Reveal } from "@/components/reveal";
import { CardSkeleton, Skeleton } from "@/components/skeleton";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { ApiError, getMyTeam, getTrending } from "@/lib/api";
import type { MyTeam, TrendingPlayer } from "@/types/api";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const [team, setTeam] = useState<MyTeam | null>(null);
  const [trending, setTrending] = useState<TrendingPlayer[]>([]);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [trendError, setTrendError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTrending({ type: "add" })
      .then((res) => {
        if (!cancelled) setTrending(res.items.slice(0, 6));
      })
      .catch((e) => {
        if (!cancelled) {
          setTrendError(e instanceof ApiError ? e.message : "Could not load trending");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (authLoading || !user) {
      setTeam(null);
      setTeamError(null);
      return;
    }
    let cancelled = false;
    getMyTeam()
      .then((res) => {
        if (!cancelled) setTeam(res);
      })
      .catch((e) => {
        if (!cancelled) {
          setTeamError(e instanceof ApiError ? e.message : "Could not load your team");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const active = team?.connection;
  const tips = (team?.start_sit ?? []).slice(0, 2);

  return (
    <div className="flex flex-1 flex-col">
      <section className="hero-field relative overflow-hidden border-b border-line">
        <div className="hero-enter mx-auto flex min-h-[70vh] max-w-6xl flex-col justify-end px-4 pb-16 pt-20 sm:px-6 sm:pb-20 sm:pt-24">
          <p className="font-display text-sm font-semibold uppercase tracking-[0.22em] text-accent">
            Fantasy Analytics
          </p>
          <h1 className="mt-4 max-w-2xl font-display text-4xl font-semibold uppercase leading-[1.05] tracking-wide text-ink sm:text-5xl md:text-6xl">
            Start smarter every week
          </h1>
          <p className="mt-4 max-w-lg text-base text-muted sm:text-lg">
            Sync your league, read the matchup, and make start/sit and waiver calls with clear numbers.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={user ? "/my-team" : "/login?next=/my-team"}>
              <Button className="min-w-[132px]">{user ? "My Team" : "Sign in"}</Button>
            </Link>
            <Link href="/players">
              <Button variant="outline" className="min-w-[132px]">
                Browse players
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="border-b border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                  Your team
                </h2>
                <p className="mt-1 text-sm text-muted">Active league snapshot and start/sit cues.</p>
              </div>
              {user && (
                <Link href="/my-team" className="text-sm font-medium text-accent hover:underline">
                  Open My Team →
                </Link>
              )}
            </div>
          </Reveal>

          {authLoading ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <CardSkeleton />
              <CardSkeleton />
            </div>
          ) : !user ? (
            <div className="mt-8 max-w-xl">
              <p className="text-ink">
                Sign in to sync Sleeper or ESPN and see your roster here.
              </p>
              <Link href="/login?next=/my-team" className="mt-4 inline-block">
                <Button size="sm">Sign in</Button>
              </Link>
            </div>
          ) : teamError ? (
            <p className="mt-8 text-sm text-red-700">{teamError}</p>
          ) : !active ? (
            <div className="mt-8 max-w-xl">
              <p className="text-ink">No league connected yet.</p>
              <Link href="/my-team" className="mt-4 inline-block">
                <Button size="sm">Connect a league</Button>
              </Link>
            </div>
          ) : (
            <Reveal delayMs={80}>
              <div className="mt-8 grid gap-8 lg:grid-cols-[1.2fr_1fr]">
                <div>
                  <p className="font-display text-xl uppercase tracking-wide text-ink">
                    {active.team_name ?? active.league_name}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {active.league_name} · {active.scoring_preset.toUpperCase()} · {active.platform}
                    {active.last_synced_at
                      ? ` · synced ${new Date(active.last_synced_at).toLocaleString()}`
                      : ""}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-6 text-sm">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted">Starters</p>
                      <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
                        {team?.starters.length ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted">Bench</p>
                      <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
                        {team?.bench.length ?? 0}
                      </p>
                    </div>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Start / sit
                  </p>
                  {tips.length === 0 ? (
                    <p className="mt-2 text-sm text-muted">No lineup swaps flagged right now.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {tips.map((s) => (
                        <li
                          key={`${s.bench_player_id}-${s.starter_player_id}`}
                          className="attention-pulse rounded-lg border border-accent/25 bg-paper px-3 py-2 text-sm text-ink"
                        >
                          {s.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Reveal>
          )}
        </div>
      </section>

      <section className="border-b border-line">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                  Trending adds
                </h2>
                <p className="mt-1 text-sm text-muted">What managers are grabbing on Sleeper.</p>
              </div>
              <Link href="/waivers" className="text-sm font-medium text-accent hover:underline">
                All waivers →
              </Link>
            </div>
          </Reveal>

          {trendError ? (
            <p className="mt-8 text-sm text-red-700">{trendError}</p>
          ) : trending.length === 0 ? (
            <ul className="mt-8 space-y-3 border-y border-line py-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <li key={i} className="flex items-center gap-3 py-1">
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="ml-auto h-4 w-8" />
                </li>
              ))}
            </ul>
          ) : (
            <ul className="mt-8 divide-y divide-line border-y border-line">
              {trending.map((p, i) => (
                <li
                  key={p.player_id}
                  className="row-enter flex items-center justify-between gap-4 py-3"
                  style={{ animationDelay: `${Math.min(i, 6) * 40}ms` }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <PlayerHeadshot name={p.name} src={p.headshot_url} size={36} />
                    <div className="min-w-0">
                      <Link
                        href={`/players/${p.player_id}`}
                        className="block truncate font-medium text-ink hover:text-accent"
                      >
                        {p.name}
                      </Link>
                      <p className="text-xs text-muted">
                        {p.position ?? "—"} · {p.team ?? "FA"}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 tabular-nums text-sm font-semibold text-ink">
                    {p.count}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted">Trending data from Sleeper</p>
        </div>
      </section>

      <section className="bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <Reveal>
            <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
              Compare
            </h2>
            <p className="mt-2 max-w-xl text-muted">
              Put up to four players on one chart and see season trends side by side.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/compare">
                <Button>Open compare</Button>
              </Link>
              <Link href="/players">
                <Button variant="outline">Pick from players</Button>
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
