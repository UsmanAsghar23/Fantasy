import { getToken } from "@/lib/token";
import type {
  CompareMetric,
  PlayerAnalytics,
  PlayerComparison,
  PlayerDetail,
  PlayerListResponse,
  Position,
  TokenResponse,
  WatchlistResponse,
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

export function getWatchlist() {
  return request<WatchlistResponse>("/watchlist", { auth: true });
}

export function addToWatchlist(playerId: string) {
  return request<import("@/types/api").PlayerSummary>(
    `/watchlist/${playerId}`,
    { method: "POST", auth: true },
  );
}

export function removeFromWatchlist(playerId: string) {
  return request<void>(`/watchlist/${playerId}`, {
    method: "DELETE",
    auth: true,
  });
}
