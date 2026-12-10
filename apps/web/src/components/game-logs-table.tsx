"use client";

import { cn } from "@/lib/utils";
import { formatStat, statLabel } from "@/lib/stats-display";
import type { GameLog } from "@/types/api";

type Heat = "boom" | "strong" | "mid" | "soft" | "dud";

function num(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function pprHeat(pts: number | null): Heat {
  if (pts == null) return "mid";
  if (pts >= 25) return "boom";
  if (pts >= 18) return "strong";
  if (pts >= 12) return "mid";
  if (pts >= 8) return "soft";
  return "dud";
}

function isTdKey(key: string) {
  return key.includes("_tds") || key.endsWith("_td");
}

function isYardKey(key: string) {
  return key.includes("_yards") || key === "carries" || key === "receptions" || key === "targets";
}

function isPrimaryPts(key: string) {
  return key === "fpts_ppr" || key === "fpts_half" || key === "fpts_std";
}

export function GameLogsTable({
  logs,
  statKeys,
}: {
  logs: GameLog[];
  statKeys: string[];
}) {
  const yardMax = new Map<string, number>();
  for (const key of statKeys) {
    if (!isYardKey(key) || isPrimaryPts(key)) continue;
    let max = 0;
    for (const log of logs) {
      const v = num(log.stats[key]);
      if (v != null && v > max) max = v;
    }
    yardMax.set(key, max);
  }

  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-paper/80 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-muted">
          <tr>
            <th className="sticky left-0 z-10 bg-paper/95 px-3 py-2.5 sm:px-4">Wk</th>
            <th className="px-3 py-2.5 sm:px-4">Opp</th>
            {statKeys.map((key) => (
              <th
                key={key}
                className={cn(
                  "px-3 py-2.5 whitespace-nowrap text-right sm:px-4",
                  isPrimaryPts(key) && "text-ink",
                )}
              >
                {statLabel(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {logs.map((log, i) => {
            const pts = num(log.stats.fpts_ppr) ?? num(log.stats[statKeys[0]]);
            const heat = pprHeat(pts);
            return (
              <tr
                key={`${log.season}-${log.week}`}
                className={cn(
                  "row-enter game-log-row border-t border-line/80",
                  heat === "boom" && "game-log-boom",
                  heat === "strong" && "game-log-strong",
                  heat === "dud" && "game-log-dud",
                )}
                style={{ animationDelay: `${Math.min(i, 12) * 28}ms` }}
              >
                <td className="sticky left-0 z-10 bg-inherit px-3 py-2.5 sm:px-4">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-paper font-display text-xs font-semibold tabular-nums text-ink ring-1 ring-line">
                    {log.week}
                  </span>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap font-medium text-ink sm:px-4">
                  {log.opponent_abbreviation
                    ? `${log.home_away === "A" ? "@" : "vs"} ${log.opponent_abbreviation}`
                    : "—"}
                </td>
                {statKeys.map((key) => {
                  const value = num(log.stats[key]);
                  const formatted = formatStat(log.stats[key]);

                  if (isPrimaryPts(key)) {
                    return (
                      <td key={key} className="px-3 py-2.5 text-right sm:px-4">
                        <span className={cn("stat-heat", heat)}>{formatted}</span>
                      </td>
                    );
                  }

                  if (isTdKey(key)) {
                    const scored = (value ?? 0) > 0;
                    return (
                      <td key={key} className="px-3 py-2.5 text-right sm:px-4">
                        <span
                          className={cn(
                            "tabular-nums",
                            scored
                              ? "inline-flex min-w-[1.5rem] justify-center rounded-md bg-accent/10 px-1.5 py-0.5 font-semibold text-accent"
                              : "text-muted/70",
                          )}
                        >
                          {formatted}
                        </span>
                      </td>
                    );
                  }

                  const max = yardMax.get(key) ?? 0;
                  const isPeak = value != null && max > 0 && value >= max * 0.85 && value > 0;
                  const isQuiet = value == null || value === 0;

                  return (
                    <td key={key} className="px-3 py-2.5 text-right sm:px-4">
                      <span
                        className={cn(
                          "tabular-nums transition-colors",
                          isQuiet && "text-muted/55",
                          !isQuiet && !isPeak && "text-ink/80",
                          isPeak && "font-semibold text-ink",
                        )}
                      >
                        {formatted}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
