import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { PLAYERS_CACHE_TAG } from "@/app/players/constants";

function authorized(header: string | null): boolean {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice("Bearer ".length));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  if (!authorized(request.headers.get("authorization"))) {
    return Response.json({ revalidated: false }, { status: 401 });
  }
  revalidateTag(PLAYERS_CACHE_TAG, "max");
  return Response.json({ revalidated: true, tag: PLAYERS_CACHE_TAG });
}
