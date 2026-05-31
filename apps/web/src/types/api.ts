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
