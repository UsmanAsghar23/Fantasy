import { CountUp } from "@/components/count-up";
import { cn } from "@/lib/utils";

export type HeroStat = {
  label: string;
  value: number | string | null;
  decimals?: number;
  suffix?: string;
  hint?: string;
};

export function PageHero({
  eyebrow,
  title,
  description,
  actions,
  stats,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  stats?: HeroStat[];
}) {
  return (
    <section className="hero-stage relative -mt-16 overflow-hidden text-white">
      <div aria-hidden className="hero-yardlines absolute inset-0" />
      <div className="hero-enter relative mx-auto max-w-6xl px-4 pb-8 pt-28 sm:px-6 sm:pt-32">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold uppercase tracking-[0.24em] text-accent">
              {eyebrow}
            </p>
            <h1 className="mt-4 font-display text-4xl font-semibold uppercase leading-none tracking-wide sm:text-5xl lg:text-6xl">
              {title}
            </h1>
            {description ? (
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/70">
                {description}
              </p>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
        </div>

        {stats && stats.length > 0 ? (
          <dl className="mt-10 grid grid-cols-2 border-t border-white/15 sm:grid-cols-4">
            {stats.map((s, i) => (
              <div
                key={s.label}
                className={cn(
                  "min-w-0 py-5 pr-4",
                  i % 2 === 1 && "border-l border-white/10 pl-5",
                  i >= 2 && "border-t border-white/10 sm:border-t-0",
                  i > 0 && "sm:border-l sm:border-white/10 sm:pl-6",
                )}
              >
                <dt className="text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
                  {s.label}
                </dt>
                <dd className="mt-2 truncate font-display text-3xl tabular-nums sm:text-4xl">
                  {typeof s.value === "number" ? (
                    <CountUp value={s.value} decimals={s.decimals} />
                  ) : (
                    (s.value ?? "—")
                  )}
                  {s.suffix ? (
                    <span className="ml-1.5 text-base text-white/45">{s.suffix}</span>
                  ) : null}
                </dd>
                {s.hint ? <p className="mt-1 truncate text-xs text-white/55">{s.hint}</p> : null}
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}
