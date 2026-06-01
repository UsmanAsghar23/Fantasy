export type SportCode = "nfl" | "nba";

export interface PlayerSummary {
  id: string;
  name: string;
  position: string | null;
  sport: string;
  team_abbreviation: string | null;
  status: string | null;
}

export interface SeasonStat {
  season: number;
  games_played: number;
  stats: Record<string, unknown>;
}

export interface GameLog {
  game_date: string;
  opponent_abbreviation: string | null;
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
  game_date: string;
  opponent_abbreviation: string | null;
  value: number;
}

export interface PlayerAnalytics {
  player_id: string;
  sport: string;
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
