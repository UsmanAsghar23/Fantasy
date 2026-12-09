import { Badge } from "@/components/ui/badge";

const STYLES: Record<string, string> = {
  Questionable: "border-amber-700/60 bg-amber-950/40 text-amber-300",
  Doubtful: "border-orange-700/60 bg-orange-950/40 text-orange-300",
};
const SEVERE = "border-red-800/60 bg-red-950/40 text-red-300";

export function InjuryBadge({ status }: { status: string | null }) {
  if (!status) return null;
  return <Badge className={STYLES[status] ?? SEVERE}>{status}</Badge>;
}
