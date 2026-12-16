"use client";

import type { ComparePoint } from "@/types/api";
import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

/** Colorblind-safe (Okabe-Ito), assigned in the order players are added. */
export const SERIES_COLORS = ["#E69F00", "#56B4E9", "#009E73", "#CC79A7"] as const;

export interface TrendSeries {
  id: string;
  name: string;
  points: ComparePoint[];
  average?: number | null;
}

type Row = { week: number } & Record<string, number | null>;

const STATUS_TEXT: Record<ComparePoint["status"], string> = {
  played: "—",
  bye: "Bye",
  dnp: "Did not play",
  upcoming: "Upcoming",
};

function opponentText(point: ComparePoint): string {
  if (!point.opponent) return "";
  return `${point.home_away === "A" ? "@" : "vs"} ${point.opponent}`;
}

function WeekTick({
  x = 0,
  y = 0,
  payload,
  byeColors,
}: {
  x?: number | string;
  y?: number | string;
  payload?: { value: number };
  byeColors: Map<number, string[]>;
}) {
  const week = payload?.value ?? 0;
  return (
    <g transform={`translate(${x},${y})`}>
      <text dy={16} textAnchor="middle" fill="#5c5a56" fontSize={13}>
        {week}
      </text>
      {(byeColors.get(week) ?? []).map((color, i) => (
        <text
          key={color}
          dy={31 + i * 12}
          textAnchor="middle"
          fill={color}
          fontSize={10}
          fontWeight={700}
        >
          BYE
        </text>
      ))}
    </g>
  );
}

export function TrendChart({
  series,
  weeks,
  metricLabel,
  defaultShowAverages = false,
}: {
  series: TrendSeries[];
  weeks: number[];
  metricLabel: string;
  defaultShowAverages?: boolean;
}) {
  const [showAverages, setShowAverages] = useState(defaultShowAverages);
  const lines = series.slice(0, SERIES_COLORS.length).map((s, i) => ({
    ...s,
    key: `s${i}`,
    color: SERIES_COLORS[i],
    byWeek: new Map(s.points.map((p) => [p.week, p])),
  }));

  const data: Row[] = weeks.map((week) => {
    const row: Row = { week };
    for (const line of lines) row[line.key] = line.byWeek.get(week)?.value ?? null;
    return row;
  });
  const hasValues = data.some((row) => lines.some((line) => row[line.key] != null));

  const byeColors = new Map<number, string[]>();
  for (const line of lines) {
    for (const p of line.points) {
      if (p.status === "bye") byeColors.set(p.week, [...(byeColors.get(p.week) ?? []), line.color]);
    }
  }
  const maxByes = Math.max(0, ...[...byeColors.values()].map((c) => c.length));
  const hasAverages = lines.some((line) => line.average != null);

  return (
    <div className="flex flex-col">
      <div className="order-last mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm sm:order-first sm:mb-4 sm:mt-0">
        {lines.length > 1 &&
          lines.map((line) => (
            <span key={line.id} className="inline-flex items-center gap-2 text-ink/80">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: line.color }} />
              {line.name}
            </span>
          ))}
        {hasAverages && hasValues && (
          <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-muted">
            <input
              type="checkbox"
              checked={showAverages}
              onChange={(e) => setShowAverages(e.target.checked)}
              className="accent-red-600"
            />
            Season average
          </label>
        )}
      </div>

      {!hasValues ? (
        <p className="rounded-lg border border-dashed border-line py-12 text-center text-sm text-muted">
          No games played in this range yet.
        </p>
      ) : (
        <div className="h-80 w-full sm:h-[26rem] lg:h-[32rem]">
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 600, height: 320 }}
          >
            <LineChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d9d5cc" />
              <XAxis
                dataKey="week"
                interval={0}
                height={30 + maxByes * 12}
                tick={(props) => <WeekTick {...props} byeColors={byeColors} />}
              />
              <YAxis tick={{ fill: "#5c5a56", fontSize: 13 }} width={44} />
              <Tooltip
                cursor={{ stroke: "#bdb7ab" }}
                content={({ active, label }) =>
                  active ? (
                    <div className="rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm shadow-lg">
                      <p className="mb-1 text-muted">
                        Week {label} · {metricLabel}
                      </p>
                      {lines.map((line) => {
                        const p = line.byWeek.get(Number(label));
                        return (
                          <p key={line.id} className="flex items-center gap-2 py-0.5">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: line.color }}
                            />
                            <span className="max-w-36 truncate text-ink/80">{line.name}</span>
                            <span className="ml-auto pl-3 font-medium tabular-nums text-ink">
                              {p?.value != null ? p.value : STATUS_TEXT[p?.status ?? "played"]}
                            </span>
                            {p && opponentText(p) && (
                              <span className="w-16 text-muted">{opponentText(p)}</span>
                            )}
                          </p>
                        );
                      })}
                    </div>
                  ) : null
                }
              />
              {showAverages &&
                lines.map(
                  (line) =>
                    line.average != null && (
                      <ReferenceLine
                        key={`avg-${line.id}`}
                        y={line.average}
                        stroke={line.color}
                        strokeOpacity={0.7}
                        strokeDasharray="4 4"
                        label={
                          lines.length === 1
                            ? {
                                value: `Season avg ${line.average}`,
                                fill: "#5c5a56",
                                fontSize: 13,
                                position: "insideTopRight",
                              }
                            : undefined
                        }
                      />
                    ),
                )}
              {lines.map((line) => (
                <Line
                  key={line.id}
                  type="monotone"
                  dataKey={line.key}
                  name={line.name}
                  stroke={line.color}
                  strokeWidth={3}
                  connectNulls={false}
                  dot={{ r: 4.5, fill: line.color, strokeWidth: 0 }}
                  activeDot={{ r: 7, strokeWidth: 2, stroke: "#F2F0EB" }}
                  isAnimationActive
                  animationDuration={700}
                  animationEasing="ease-out"
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
