import { cn } from "@/lib/utils";
import Image from "next/image";

export function PlayerHeadshot({
  name,
  src,
  size = 32,
  className,
}: {
  name: string;
  src: string | null;
  size?: number;
  className?: string;
}) {
  const classes = cn(
    "shrink-0 rounded-full border border-zinc-800 bg-zinc-800 object-cover",
    className,
  );
  if (!src) {
    const initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("");
    return (
      <span
        className={cn(classes, "flex items-center justify-center text-xs text-zinc-400")}
        style={{ width: size, height: size }}
      >
        {initials}
      </span>
    );
  }
  // Headshots come from several CDNs (nfl.com, espn); serve them as-is.
  return (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      unoptimized
      className={classes}
      style={{ width: size, height: size }}
    />
  );
}
