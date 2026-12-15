import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STYLES: Record<string, string> = {
  Questionable: "border-amber-600/50 bg-amber-50 text-amber-800",
  Doubtful: "border-orange-600/50 bg-orange-50 text-orange-800",
};
const SEVERE = "border-red-600/50 bg-red-50 text-red-800";

const LABELS: Record<string, string> = {
  "Injured Reserve": "IR",
  "Injury Reserve": "IR",
  Out: "Out",
};

export function InjuryBadge({ status }: { status: string | null }) {
  if (!status) return null;
  const label = LABELS[status] ?? status;
  return (
    <Badge className={cn("shrink-0 whitespace-nowrap", STYLES[status] ?? SEVERE)}>
      {label}
    </Badge>
  );
}
