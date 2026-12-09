/** Position-aware stat keys and labels for JSONB stats from the API. */
const DEFAULT_KEYS = ["fpts_ppr", "fpts_half", "fpts_std"];

const POSITION_KEYS: Record<string, string[]> = {
  QB: [
    "fpts_ppr",
    "passing_yards",
    "passing_tds",
    "passing_interceptions",
    "rushing_yards",
    "rushing_tds",
  ],
  RB: [
    "fpts_ppr",
    "carries",
    "rushing_yards",
    "rushing_tds",
    "receptions",
    "receiving_yards",
    "receiving_tds",
  ],
  WR: ["fpts_ppr", "targets", "receptions", "receiving_yards", "receiving_tds", "rushing_yards"],
  TE: ["fpts_ppr", "targets", "receptions", "receiving_yards", "receiving_tds"],
  K: ["fpts_ppr", "fg_made", "fg_att", "fg_long", "pat_made", "pat_att"],
  DST: [
    "fpts_ppr",
    "points_allowed",
    "def_sacks",
    "def_interceptions",
    "fumble_recovery_opp",
    "def_tds",
  ],
};

const LABELS: Record<string, string> = {
  fpts_ppr: "PPR pts",
  fpts_half: "Half PPR pts",
  fpts_std: "Std pts",
  passing_yards: "Pass yds",
  passing_tds: "Pass TD",
  passing_interceptions: "INT",
  rushing_yards: "Rush yds",
  rushing_tds: "Rush TD",
  carries: "Carries",
  receptions: "Rec",
  receiving_yards: "Rec yds",
  receiving_tds: "Rec TD",
  targets: "Targets",
  fg_made: "FG",
  fg_att: "FG att",
  fg_long: "Long",
  pat_made: "XP",
  pat_att: "XP att",
  points_allowed: "Pts allowed",
  def_sacks: "Sacks",
  def_interceptions: "INT",
  fumble_recovery_opp: "Fum rec",
  def_tds: "Def TD",
};

export function statKeysFor(position: string | null): string[] {
  return (position && POSITION_KEYS[position]) || DEFAULT_KEYS;
}

export function statLabel(key: string): string {
  return LABELS[key] ?? key.replace(/_/g, " ");
}

export function formatStat(val: unknown): string {
  if (val === undefined || val === null || val === "") return "—";
  if (typeof val === "number") {
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  }
  return String(val);
}
