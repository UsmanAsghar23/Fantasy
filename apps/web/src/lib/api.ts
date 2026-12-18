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
  User,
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
      // Only with a body: on GETs this header forces a CORS preflight round trip.
      ...(rest.body != null ? { "Content-Type": "application/json" } : {}),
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

let warmed = false;

/** Fire-and-forget ping so a sleeping API starts booting before the user needs it. */
export function warmApi() {
  if (warmed) return;
  warmed = true;
  fetch(`${API_URL}/health`, { cache: "no-store" }).catch(() => {
    warmed = false;
  });
}

const PLAYERS_CACHE_TTL_MS = 45_000;
const playersCache = new Map<string, { expiresAt: number; value: Promise<PlayerListResponse> }>();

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
  const cacheKey = qs || "default";
  const now = Date.now();
  const cached = playersCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const value = request<PlayerListResponse>(`/players${qs ? `?${qs}` : ""}`).catch((err) => {
    playersCache.delete(cacheKey);
    throw err;
  });
  playersCache.set(cacheKey, { expiresAt: now + PLAYERS_CACHE_TTL_MS, value });
  return value;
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

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function saveAiKey(apiKey: string) {
  return request<User>("/me/ai-key", {
    method: "PUT",
    auth: true,
    body: JSON.stringify({ api_key: apiKey }),
  });
}

export function deleteAiKey() {
  return request<User>("/me/ai-key", {
    method: "DELETE",
    auth: true,
  });
}

export async function streamAiChat(
  messages: AiChatMessage[],
  opts: {
    playerIds?: string[];
    onDelta: (text: string) => void;
    signal?: AbortSignal;
  },
): Promise<void> {
  const token = getToken();
  const res = await fetch(`${API_URL}/ai/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      messages,
      player_ids: opts.playerIds ?? [],
    }),
    signal: opts.signal,
  });

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(detail, res.status);
  }

  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;
      const payload = JSON.parse(trimmed.slice(6)) as
        | { type: "delta"; text: string }
        | { type: "done" }
        | { type: "error"; message: string };
      if (payload.type === "delta") {
        opts.onDelta(payload.text);
      } else if (payload.type === "error") {
        throw new ApiError(payload.message, 500);
      }
    }
  }
}
