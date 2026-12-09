"use client";

import type { GameTrendPoint } from "@/types/api";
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

interface ChartRow {
  label: string;
  value: number;
  opponent: string | null;
  season: number;
  week: number;
}

export function PlayerTrendChart({
  points,
  seasonAverage,
  metricLabel,
}: {
  points: GameTrendPoint[];
  seasonAverage: number | null;
  metricLabel: string;
}) {
  if (points.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-700 py-12 text-center text-sm text-zinc-500">
        Not enough game data to chart yet.
      </p>
    );
  }

  const latestSeason = points[points.length - 1].season;
  const data: ChartRow[] = points.map((p) => ({
    label:
      p.season === latestSeason ? `W${p.week}` : `'${String(p.season).slice(2)} W${p.week}`,
    value: p.value,
    opponent: p.opponent,
    season: p.season,
    week: p.week,
  }));

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" />
          <XAxis
            dataKey="label"
            tick={{ fill: "#a1a1aa", fontSize: 11 }}
            interval="preserveStartEnd"
          />
          <YAxis tick={{ fill: "#a1a1aa", fontSize: 11 }} width={40} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#18181b",
              border: "1px solid #3f3f46",
              borderRadius: "8px",
            }}
            labelStyle={{ color: "#a1a1aa" }}
            formatter={(value) => [value ?? 0, metricLabel]}
            labelFormatter={(_, payload) => {
              const row = payload[0]?.payload as ChartRow | undefined;
              return row
                ? `${row.season} week ${row.week}${row.opponent ? ` · vs ${row.opponent}` : ""}`
                : "";
            }}
          />
          {seasonAverage != null && (
            <ReferenceLine
              y={seasonAverage}
              stroke="#71717a"
              strokeDasharray="4 4"
              label={{
                value: `Season avg ${seasonAverage}`,
                fill: "#71717a",
                fontSize: 11,
                position: "insideTopRight",
              }}
            />
          )}
          <Line
            type="monotone"
            dataKey="value"
            stroke="#34d399"
            strokeWidth={2}
            dot={{ fill: "#34d399", r: 3 }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
