export const POSITIONS = ["QB", "RB", "WR", "TE", "K", "DST"] as const;
export type Position = (typeof POSITIONS)[number];

export interface PlayerSummary {
  id: string;
  name: string;
  position: string | null;
  team_abbreviation: string | null;
  status: string | null;
  headshot_url: string | null;
  injury_status: string | null;
  bye_week: number | null;
}

export interface SeasonStat {
  season: number;
  games_played: number;
  stats: Record<string, unknown>;
}

export interface GameLog {
  season: number;
  week: number;
  season_type: string;
  opponent_abbreviation: string | null;
  home_away: "H" | "A" | null;
  stats: Record<string, unknown>;
}

export interface PlayerDetail extends PlayerSummary {
  external_id: string;
  season_stats: SeasonStat[];
  recent_game_logs: GameLog[];
}

export interface PlayerListResponse {
  items: PlayerSummary[];
  total: number;
  page: number;
  page_size: number;
}

export interface GameTrendPoint {
  season: number;
  week: number;
  opponent: string | null;
  value: number;
}

export interface NextOpponent {
  abbreviation: string;
  week: number;
  home_away: "H" | "A";
  kickoff: string | null;
  /** 1 = fewest fantasy points allowed to this position (toughest matchup). */
  defense_rank: number | null;
  defense_fpts_allowed: number | null;
  rank_total: number | null;
}

export interface PlayerAnalytics {
  player_id: string;
  position: string | null;
  metric_key: string;
  metric_label: string;
  last_n_games: number;
  rolling_average: number | null;
  season_average_per_game: number | null;
  trend_vs_season: number | null;
  position_percentile: number | null;
  position_rank: number | null;
  position_total: number | null;
  chart_points: GameTrendPoint[];
  next_opponent: NextOpponent | null;
}

export const COMPARE_METRICS = [
  { key: "fpts_ppr", label: "Fantasy points (PPR)" },
  { key: "fpts_half", label: "Fantasy points (half PPR)" },
  { key: "fpts_std", label: "Fantasy points (standard)" },
  { key: "targets", label: "Targets" },
  { key: "receptions", label: "Receptions" },
  { key: "receiving_yards", label: "Receiving yards" },
  { key: "carries", label: "Carries" },
  { key: "rushing_yards", label: "Rushing yards" },
  { key: "passing_yards", label: "Passing yards" },
  { key: "passing_tds", label: "Passing TDs" },
  { key: "rushing_tds", label: "Rushing TDs" },
  { key: "receiving_tds", label: "Receiving TDs" },
  { key: "fg_made", label: "Field goals made" },
] as const;
export type CompareMetric = (typeof COMPARE_METRICS)[number]["key"];
export const MAX_COMPARE = 4;

export type WeekStatus = "played" | "bye" | "dnp" | "upcoming";

export interface ComparePoint {
  week: number;
  value: number | null;
  opponent: string | null;
  home_away: "H" | "A" | null;
  status: WeekStatus;
}

export interface ComparePlayer {
  player_id: string;
  name: string;
  position: string | null;
  team: string | null;
  headshot_url: string | null;
  bye_week: number | null;
  injury_status: string | null;
  points: ComparePoint[];
  season_avg: number | null;
  last3_avg: number | null;
  position_rank: number | null;
  position_total: number | null;
  next_opponent: string | null;
  /** 1 = fewest fantasy points allowed to this position (toughest matchup). */
  next_opponent_rank_vs_pos: number | null;
}

export interface PlayerComparison {
  season: number;
  current_season: number;
  metric: CompareMetric;
  metric_label: string;
  weeks: number[];
  players: ComparePlayer[];
}

export type ScoringPreset = "ppr" | "half" | "std";

export interface User {
  id: string;
  email: string;
  name: string | null;
  oauth_provider: string | null;
  default_scoring: ScoringPreset;
  has_ai_key: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface TargetsResponse {
  items: PlayerSummary[];
}

/** @deprecated Prefer TargetsResponse */
export type WatchlistResponse = TargetsResponse;

export interface Connection {
  id: string;
  platform: "sleeper" | "espn" | string;
  platform_username: string | null;
  league_id: string;
  league_name: string | null;
  season: number;
  team_name: string | null;
  scoring_preset: ScoringPreset;
  roster_positions: string[];
  is_active_league: boolean;
  needs_reauth: boolean;
  last_synced_at: string | null;
  created_at: string;
  roster_size: number;
}

export interface SleeperLeagueOption {
  league_id: string;
  name: string;
  size: number;
  scoring_preset: ScoringPreset;
  season: number;
}

export interface SleeperLookupResponse {
  username: string;
  display_name: string | null;
  season: number;
  leagues: SleeperLeagueOption[];
}

export interface EspnTeamOption {
  team_id: string;
  name: string;
}

export interface EspnTeamsResponse {
  league_id: string;
  league_name: string;
  season: number;
  teams: EspnTeamOption[];
}

export interface SyncResult {
  connection: Connection;
  rostered: number;
  unmatched_player_ids: string[];
}

export interface TeamPlayer {
  player_id: string;
  name: string;
  position: string | null;
  team: string | null;
  headshot_url: string | null;
  injury_status: string | null;
  bye_week: number | null;
  slot: "starter" | "bench" | "ir" | "taxi" | string;
  lineup_slot: string | null;
  season_avg: number | null;
  last3_avg: number | null;
  next_opponent: string | null;
  next_opponent_home_away: "H" | "A" | null;
  next_opponent_week: number | null;
  next_opponent_rank_vs_pos: number | null;
  next_opponent_fpts_allowed?: number | null;
  start_sit_score?: number | null;
  start_sit_last3?: number | null;
  start_sit_season?: number | null;
  start_sit_matchup_adj?: number | null;
}

export interface StartSitSuggestion {
  bench_player_id: string;
  bench_name: string;
  starter_player_id: string;
  starter_name: string;
  lineup_slot: string;
  bench_score: number;
  starter_score: number;
  margin_pct: number;
  message: string;
  bench_last3: number;
  bench_season: number;
  bench_matchup_adj: number;
  starter_last3: number;
  starter_season: number;
  starter_matchup_adj: number;
}

export interface MyTeam {
  connection: Connection | null;
  metric: string;
  starters: TeamPlayer[];
  bench: TeamPlayer[];
  ir: TeamPlayer[];
  taxi: TeamPlayer[];
  start_sit: StartSitSuggestion[];
  start_sit_disclaimer: string;
}

export interface TrendingPlayer {
  player_id: string;
  name: string;
  position: string | null;
  team: string | null;
  headshot_url: string | null;
  injury_status: string | null;
  bye_week: number | null;
  count: number;
  season_avg: number | null;
  last3_avg: number | null;
  next_opponent: string | null;
  next_opponent_rank_vs_pos: number | null;
  rostered_in_league: boolean;
}

export interface TrendingResponse {
  type: "add" | "drop";
  lookback_hours: number;
  season: number;
  scoring: string;
  attribution: string;
  has_active_league: boolean;
  items: TrendingPlayer[];
}

export interface DefenseVsPositionRow {
  team: string;
  position: string;
  games: number;
  fpts_allowed: number;
  rank: number;
}

export interface DefenseVsPositionResponse {
  season: number;
  position: string;
  scoring: string;
  teams: DefenseVsPositionRow[];
}
