import { Badge } from "@/components/ui/badge";

const STYLES: Record<string, string> = {
  Questionable: "border-amber-600/50 bg-amber-50 text-amber-800",
  Doubtful: "border-orange-600/50 bg-orange-50 text-orange-800",
};
const SEVERE = "border-red-600/50 bg-red-50 text-red-800";

export function InjuryBadge({ status }: { status: string | null }) {
  if (!status) return null;
  return <Badge className={STYLES[status] ?? SEVERE}>{status}</Badge>;
}
