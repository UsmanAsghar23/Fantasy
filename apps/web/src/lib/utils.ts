import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
}

/** Defense rank vs position: 1 = toughest (fewest pts allowed). */
export function matchupRankClass(rank: number | null | undefined): string {
  if (rank == null) return "text-muted";
  if (rank <= 8) return "text-red-700";
  if (rank >= 25) return "text-emerald-700";
  return "text-amber-700";
}

export function matchupChipClass(rank: number | null | undefined): string {
  if (rank == null) return "matchup-chip mid";
  if (rank <= 8) return "matchup-chip tough";
  if (rank >= 25) return "matchup-chip easy";
  return "matchup-chip mid";
}
