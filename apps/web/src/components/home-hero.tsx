"use client";

import { ArrowLink } from "@/components/arrow-link";
import { HeroMedia, type HeroClip } from "@/components/hero-media";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const STORY_MS = 7000;

type Story = HeroClip & {
  eyebrow: string;
  title: string;
  headline: string;
  blurb: string;
  href: string;
  cta: string;
  glowX: string;
};

const STORIES: Story[] = [
  {
    id: "lineup",
    video: "/hero/lineup.mp4",
    poster: "/hero/lineup.jpg",
    eyebrow: "Lineup",
    title: "Start / Sit",
    headline: "Set the lineup that wins.",
    blurb: "Weekly guide scores built from recent form, season pace, and matchup.",
    href: "/my-team",
    cta: "Open My Team",
    glowX: "78%",
  },
  {
    id: "compare",
    video: "/hero/compare.mp4",
    poster: "/hero/compare.jpg",
    eyebrow: "Analysis",
    title: "Compare",
    headline: "Settle the debate with data.",
    blurb: "Up to four players side by side, week by week, on one chart.",
    href: "/compare",
    cta: "Compare players",
    glowX: "88%",
  },
  {
    id: "matchups",
    video: "/hero/matchups.mp4",
    poster: "/hero/matchups.jpg",
    eyebrow: "Matchups",
    title: "Player intel",
    headline: "Read every matchup.",
    blurb: "Game logs, usage, and defense-vs-position ranks for every player.",
    href: "/players",
    cta: "Browse players",
    glowX: "70%",
  },
];

export function HomeHero() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [saveData, setSaveData] = useState(false);
  const remaining = useRef(STORY_MS);

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    setSaveData(!!connection?.saveData);
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    remaining.current = STORY_MS;
  }, [index]);

  useEffect(() => {
    if (paused || reducedMotion) return;
    const started = Date.now();
    const timer = window.setTimeout(
      () => setIndex((i) => (i + 1) % STORIES.length),
      remaining.current,
    );
    return () => {
      window.clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [index, paused, reducedMotion]);

  const story = STORIES[index];

  return (
    <section
      className="relative -mt-16 overflow-hidden bg-[#0b0b0c] text-white"
      style={{ "--glow-x": story.glowX } as React.CSSProperties}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <HeroMedia clips={STORIES} index={index} stillOnly={reducedMotion || saveData} />
      <div aria-hidden className="hero-scrim absolute inset-0" />
      <span
        key={`numeral-${story.id}`}
        aria-hidden
        className="hero-numeral pointer-events-none absolute right-[-3%] top-1/2 hidden select-none font-display font-semibold sm:block"
      >
        {String(index + 1).padStart(2, "0")}
      </span>

      <div className="relative mx-auto flex min-h-[92svh] max-w-6xl flex-col px-4 pb-6 pt-32 sm:px-6 sm:pt-36">
        <div
          id="hero-story-panel"
          role="tabpanel"
          aria-labelledby={`story-tab-${story.id}`}
          aria-live="polite"
          className="flex flex-1 flex-col justify-center"
        >
          <p className="font-display text-sm font-semibold uppercase tracking-[0.24em] text-accent">
            Fantasy Analytics · {story.eyebrow}
          </p>
          <h1
            key={`headline-${story.id}`}
            className="headline-swap mt-6 max-w-3xl font-display text-5xl font-semibold uppercase leading-[0.98] tracking-wide sm:text-6xl lg:text-7xl"
          >
            {story.headline}
          </h1>
          <p
            key={`blurb-${story.id}`}
            className="headline-swap mt-6 max-w-md text-base leading-relaxed text-white/70 sm:text-lg"
          >
            {story.blurb}
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link href={story.href}>
              <Button className="min-w-[160px]">{story.cta}</Button>
            </Link>
            <ArrowLink href="/players" tone="light">
              Explore the data
            </ArrowLink>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Featured tools"
          className="mt-16 grid grid-cols-3 border-t border-white/15"
        >
          {STORIES.map((s, i) => {
            const active = i === index;
            return (
              <button
                key={s.id}
                id={`story-tab-${s.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="hero-story-panel"
                onClick={() => setIndex(i)}
                className="group relative cursor-pointer py-5 pr-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60"
              >
                <span className="absolute inset-x-0 -top-px h-0.5 bg-transparent">
                  {active && (
                    <span
                      key={`progress-${index}`}
                      className={cn("story-progress block h-full bg-accent", paused && "is-paused")}
                      style={{ animationDuration: `${STORY_MS}ms` }}
                    />
                  )}
                </span>
                <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-white/45">
                  {String(i + 1).padStart(2, "0")} · {s.eyebrow}
                </span>
                <span
                  className={cn(
                    "mt-2 block font-display text-lg uppercase tracking-wide transition-colors",
                    active ? "text-white" : "text-white/55 group-hover:text-white",
                  )}
                >
                  {s.title}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
