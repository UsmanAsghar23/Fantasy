import type { PlayerListResponse } from "@/types/api";
import { PLAYERS_CACHE_TAG, PLAYERS_PAGE_SIZE } from "./constants";
import { PlayersClient } from "./players-client";

// Backup refresh; the nightly sync also refreshes this page via /api/revalidate.
export const revalidate = 21600;

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function loadDefaultPage(): Promise<PlayerListResponse | null> {
  try {
    const res = await fetch(`${API_URL}/players?page=1&page_size=${PLAYERS_PAGE_SIZE}`, {
      next: { revalidate, tags: [PLAYERS_CACHE_TAG] },
      // A sleeping free-tier API can take ~20s to wake.
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as PlayerListResponse;
  } catch {
    // Unreachable API: the client fetches the list itself.
    return null;
  }
}

export default async function PlayersPage() {
  return <PlayersClient initial={await loadDefaultPage()} />;
}
