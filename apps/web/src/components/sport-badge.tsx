import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function SportBadge({ sport }: { sport: string }) {
  const code = sport.toLowerCase();
  return (
    <Badge
      className={cn(
        code === "nfl" && "border-amber-800/50 bg-amber-950 text-amber-200",
        code === "nba" && "border-orange-800/50 bg-orange-950 text-orange-200",
      )}
    >
      {code}
    </Badge>
  );
}
