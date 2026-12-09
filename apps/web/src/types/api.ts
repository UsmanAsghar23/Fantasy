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

export interface User {
  id: string;
  email: string;
  name: string | null;
  oauth_provider: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface WatchlistResponse {
  items: PlayerSummary[];
}
