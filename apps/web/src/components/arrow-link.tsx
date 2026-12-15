import { cn } from "@/lib/utils";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

export function ArrowLink({
  href,
  children,
  tone = "accent",
  className,
}: {
  href: string;
  children: React.ReactNode;
  tone?: "accent" | "light";
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center gap-2 rounded-sm text-sm font-semibold uppercase tracking-[0.12em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2",
        tone === "light"
          ? "text-white hover:text-white/75 focus-visible:ring-offset-ink"
          : "text-accent hover:text-accent-hover focus-visible:ring-offset-paper",
        className,
      )}
    >
      <span>{children}</span>
      <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
    </Link>
  );
}
