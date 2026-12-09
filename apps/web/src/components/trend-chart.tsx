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
      <text dy={12} textAnchor="middle" fill="#a1a1aa" fontSize={11}>
        {week}
      </text>
      {(byeColors.get(week) ?? []).map((color, i) => (
        <text
          key={color}
          dy={24 + i * 10}
          textAnchor="middle"
          fill={color}
          fontSize={8}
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
      <div className="order-last mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:order-first sm:mb-3 sm:mt-0">
        {lines.length > 1 &&
          lines.map((line) => (
            <span key={line.id} className="inline-flex items-center gap-1.5 text-zinc-300">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: line.color }} />
              {line.name}
            </span>
          ))}
        {hasAverages && hasValues && (
          <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-zinc-400">
            <input
              type="checkbox"
              checked={showAverages}
              onChange={(e) => setShowAverages(e.target.checked)}
              className="accent-emerald-500"
            />
            Season average
          </label>
        )}
      </div>

      {!hasValues ? (
        <p className="rounded-lg border border-dashed border-zinc-700 py-12 text-center text-sm text-zinc-500">
          No games played in this range yet.
        </p>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 600, height: 288 }}
          >
            <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" />
              <XAxis
                dataKey="week"
                interval={0}
                height={24 + maxByes * 10}
                tick={(props) => <WeekTick {...props} byeColors={byeColors} />}
              />
              <YAxis tick={{ fill: "#a1a1aa", fontSize: 11 }} width={40} />
              <Tooltip
                cursor={{ stroke: "#52525b" }}
                content={({ active, label }) =>
                  active ? (
                    <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs shadow-lg">
                      <p className="mb-1 text-zinc-400">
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
                            <span className="max-w-36 truncate text-zinc-300">{line.name}</span>
                            <span className="ml-auto pl-3 font-medium tabular-nums text-zinc-50">
                              {p?.value != null ? p.value : STATUS_TEXT[p?.status ?? "played"]}
                            </span>
                            {p && opponentText(p) && (
                              <span className="w-14 text-zinc-500">{opponentText(p)}</span>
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
                                fill: "#a1a1aa",
                                fontSize: 11,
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
                  strokeWidth={2}
                  connectNulls={false}
                  dot={{ r: 3, fill: line.color, strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
