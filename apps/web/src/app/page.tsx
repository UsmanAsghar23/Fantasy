"use client";

import { ArrowLink } from "@/components/arrow-link";
import { HomeHero } from "@/components/home-hero";
import { Reveal } from "@/components/reveal";
import { Skeleton } from "@/components/skeleton";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { ApiError, getMyTeam, warmApi } from "@/lib/api";
import type { MyTeam } from "@/types/api";
import Link from "next/link";
import { useEffect, useState } from "react";

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-display text-sm font-semibold uppercase tracking-[0.24em] text-accent">
      {children}
    </p>
  );
}

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const [team, setTeam] = useState<MyTeam | null>(null);
  const [teamError, setTeamError] = useState<string | null>(null);

  useEffect(() => {
    warmApi();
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
      <HomeHero />

      {user && (
        <section className="border-b border-line bg-paper">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <Reveal>
              <Eyebrow>Your week</Eyebrow>
              <h2 className="mt-5 font-display text-4xl font-semibold uppercase leading-[1.02] tracking-wide text-ink sm:text-5xl">
                Your team, at a glance.
              </h2>
              <p className="mt-5 max-w-sm text-base leading-relaxed text-muted">
                Your active league, roster shape, and the swaps worth a second look before kickoff.
              </p>
              <ArrowLink href="/my-team" className="mt-8">
                Open My Team
              </ArrowLink>
            </Reveal>

            <Reveal delayMs={100}>
              <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
                {!team && !teamError ? (
                  <div className="space-y-4">
                    <Skeleton className="h-6 w-48" />
                    <Skeleton className="h-3 w-64" />
                    <Skeleton className="mt-8 h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                ) : teamError ? (
                  <p className="text-sm text-red-700">{teamError}</p>
                ) : !active ? (
                  <div>
                    <p className="font-display text-xl uppercase tracking-wide text-ink">
                      No league connected yet
                    </p>
                    <p className="mt-3 max-w-sm leading-relaxed text-muted">
                      Connect Sleeper or ESPN in under a minute.
                    </p>
                    <Link href="/my-team" className="mt-6 inline-block">
                      <Button>Connect a league</Button>
                    </Link>
                  </div>
                ) : (
                  <div>
                    <p className="font-display text-2xl uppercase tracking-wide text-ink">
                      {active.team_name ?? active.league_name}
                    </p>
                    <p className="mt-2 text-sm text-muted">
                      {active.league_name} · {active.scoring_preset.toUpperCase()} · {active.platform}
                      {active.last_synced_at
                        ? ` · synced ${new Date(active.last_synced_at).toLocaleString()}`
                        : ""}
                    </p>
                    <dl className="mt-8 grid grid-cols-2 border-y border-line">
                      <div className="py-5 pr-4">
                        <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                          Starters
                        </dt>
                        <dd className="mt-1 font-display text-4xl tabular-nums text-ink">
                          {team?.starters.length ?? 0}
                        </dd>
                      </div>
                      <div className="border-l border-line py-5 pl-6">
                        <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                          Bench
                        </dt>
                        <dd className="mt-1 font-display text-4xl tabular-nums text-ink">
                          {team?.bench.length ?? 0}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-8 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                      Start / sit
                    </p>
                    {tips.length === 0 ? (
                      <p className="mt-3 text-sm text-muted">No lineup swaps flagged right now.</p>
                    ) : (
                      <ul className="mt-3 space-y-2.5">
                        {tips.map((s) => (
                          <li
                            key={`${s.bench_player_id}-${s.starter_player_id}`}
                            className="attention-pulse rounded-xl border border-accent/25 bg-paper px-4 py-3 text-sm text-ink"
                          >
                            {s.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </Reveal>
          </div>
        </section>
      )}

      <section className="hero-stage relative overflow-hidden text-white">
        <div aria-hidden className="hero-yardlines absolute inset-0" />
        <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6 sm:py-36">
          <Reveal>
            <Eyebrow>All in one place</Eyebrow>
            <h2 className="mt-6 font-display text-5xl font-semibold uppercase leading-[0.95] tracking-wide sm:text-7xl lg:text-8xl">
              Built for
              <br />
              your league<span className="text-accent">.</span>
            </h2>
            <p className="mt-8 max-w-md text-base leading-relaxed text-white/70 sm:text-lg">
              Sync Sleeper or ESPN, compare anyone on one chart, and ask the AI advisor who to
              start, all grounded in your roster.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
              <Link href={user ? "/my-team" : "/login?next=/my-team"}>
                <Button className="min-w-[180px]">Connect a league</Button>
              </Link>
              <ArrowLink href="/compare" tone="light">
                Compare players
              </ArrowLink>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
