/** Pick readable stat keys from JSONB for display. */
const PRIORITY_KEYS = [
  "fantasy_points",
  "fantasy_points_ppr",
  "pts",
  "reb",
  "ast",
  "stl",
  "blk",
  "passing_yards",
  "passing_tds",
  "rushing_yards",
  "rushing_tds",
  "receiving_yards",
  "receiving_tds",
  "receptions",
  "targets",
  "carries",
  "completions",
  "attempts",
];

export function formatStatKey(key: string): string {
  return key.replace(/_/g, " ");
}

export function pickDisplayStats(stats: Record<string, unknown>, limit = 8): [string, string][] {
  const entries: [string, string][] = [];
  for (const key of PRIORITY_KEYS) {
    const val = stats[key];
    if (val !== undefined && val !== null && val !== "") {
      entries.push([key, formatValue(val)]);
      if (entries.length >= limit) break;
    }
  }
  if (entries.length < limit) {
    for (const [key, val] of Object.entries(stats)) {
      if (PRIORITY_KEYS.includes(key)) continue;
      if (typeof val === "number" || typeof val === "string") {
        entries.push([key, formatValue(val)]);
        if (entries.length >= limit) break;
      }
    }
  }
  return entries;
}

function formatValue(val: unknown): string {
  if (typeof val === "number") {
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  }
  return String(val);
}
