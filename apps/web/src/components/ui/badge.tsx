import { cn } from "@/lib/utils";

export function Badge({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-line bg-paper px-2 py-0.5 text-[0.7rem] font-medium uppercase tracking-[0.04em] text-muted",
        className,
      )}
    >
      {children}
    </span>
  );
}
