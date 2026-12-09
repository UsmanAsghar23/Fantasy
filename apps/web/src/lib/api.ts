import { getToken } from "@/lib/token";
import type {
  CompareMetric,
  Connection,
  DefenseVsPositionResponse,
  EspnTeamsResponse,
  MyTeam,
  PlayerAnalytics,
  PlayerComparison,
  PlayerDetail,
  PlayerListResponse,
  PlayerSummary,
  Position,
  ScoringPreset,
  SleeperLookupResponse,
  SyncResult,
  TargetsResponse,
  TokenResponse,
  TrendingResponse,
} from "@/types/api";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = false, headers, ...rest } = options;
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      const raw = body.detail;
      if (Array.isArray(raw)) {
        detail = raw.map((x: { msg?: string }) => x.msg ?? JSON.stringify(x)).join(", ");
      } else if (typeof raw === "string") {
        detail = raw;
      } else {
        detail = JSON.stringify(body);
      }
    } catch {
      /* ignore */
    }
    throw new ApiError(String(detail), res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export function searchPlayers(params: {
  q?: string;
  position?: Position;
  page?: number;
  page_size?: number;
}) {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.position) search.set("position", params.position);
  if (params.page) search.set("page", String(params.page));
  if (params.page_size) search.set("page_size", String(params.page_size));
  const qs = search.toString();
  return request<PlayerListResponse>(`/players${qs ? `?${qs}` : ""}`);
}

export function getPlayer(id: string, gameLogLimit = 10) {
  return request<PlayerDetail>(
    `/players/${id}?game_log_limit=${gameLogLimit}`,
  );
}

export function getPlayerAnalytics(
  id: string,
  params?: { metric?: string; last_n?: number; chart_games?: number },
) {
  const search = new URLSearchParams();
  if (params?.metric) search.set("metric", params.metric);
  if (params?.last_n) search.set("last_n", String(params.last_n));
  if (params?.chart_games) search.set("chart_games", String(params.chart_games));
  const qs = search.toString();
  return request<PlayerAnalytics>(
    `/players/${id}/analytics${qs ? `?${qs}` : ""}`,
  );
}

export function comparePlayers(
  ids: string[],
  params?: { metric?: CompareMetric; season?: number; last_n?: number },
) {
  const search = new URLSearchParams({ ids: ids.join(",") });
  if (params?.metric) search.set("metric", params.metric);
  if (params?.season) search.set("season", String(params.season));
  if (params?.last_n) search.set("last_n", String(params.last_n));
  return request<PlayerComparison>(`/players/compare?${search.toString()}`);
}

export function authSync(idToken: string) {
  return request<TokenResponse>("/auth/sync", {
    method: "POST",
    body: JSON.stringify({ id_token: idToken }),
  });
}

export function authMe() {
  return request<import("@/types/api").User>("/auth/me", { auth: true });
}

export function getTargets() {
  return request<TargetsResponse>("/me/targets", { auth: true });
}

export function addTarget(playerId: string) {
  return request<PlayerSummary>(`/me/targets/${playerId}`, {
    method: "POST",
    auth: true,
  });
}

export function removeTarget(playerId: string) {
  return request<void>(`/me/targets/${playerId}`, {
    method: "DELETE",
    auth: true,
  });
}

export function getMyTeam() {
  return request<MyTeam>("/me/team", { auth: true });
}

export function listConnections() {
  return request<Connection[]>("/connections", { auth: true });
}

export function sleeperLookup(username: string) {
  return request<SleeperLookupResponse>("/connections/sleeper/lookup", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ username }),
  });
}

export function sleeperConnect(username: string, leagueId: string) {
  return request<SyncResult>("/connections/sleeper", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ username, league_id: leagueId }),
  });
}

export function espnListTeams(input: {
  leagueId: string;
  espnS2?: string;
  swid?: string;
}) {
  return request<EspnTeamsResponse>("/connections/espn/teams", {
    method: "POST",
    auth: true,
    body: JSON.stringify({
      league_id: input.leagueId,
      espn_s2: input.espnS2 || null,
      swid: input.swid || null,
    }),
  });
}

export function espnConnect(input: {
  leagueId: string;
  teamId: string;
  espnS2?: string;
  swid?: string;
}) {
  return request<SyncResult>("/connections/espn", {
    method: "POST",
    auth: true,
    body: JSON.stringify({
      league_id: input.leagueId,
      team_id: input.teamId,
      espn_s2: input.espnS2 || null,
      swid: input.swid || null,
    }),
  });
}

export function syncConnection(connectionId: string) {
  return request<SyncResult>(`/connections/${connectionId}/sync`, {
    method: "POST",
    auth: true,
  });
}

export function activateConnection(connectionId: string) {
  return request<Connection>(`/connections/${connectionId}/activate`, {
    method: "POST",
    auth: true,
  });
}

export function deleteConnection(connectionId: string) {
  return request<void>(`/connections/${connectionId}`, {
    method: "DELETE",
    auth: true,
  });
}

export function getDefenseVsPosition(position: string, scoring: ScoringPreset = "ppr") {
  const params = new URLSearchParams({ position, scoring });
  return request<DefenseVsPositionResponse>(
    `/matchups/defense-vs-position?${params}`,
  );
}

export function getTrending(opts: {
  type?: "add" | "drop";
  availableOnly?: boolean;
  position?: string;
} = {}) {
  const params = new URLSearchParams();
  params.set("type", opts.type ?? "add");
  if (opts.availableOnly) params.set("available_only", "true");
  return request<TrendingResponse>(`/waivers/trending?${params}`, {
    auth: true,
  });
}
