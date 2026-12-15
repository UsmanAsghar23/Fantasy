import { cn } from "@/lib/utils";
import { ButtonHTMLAttributes, forwardRef } from "react";

type Variant = "default" | "outline" | "ghost" | "destructive" | "inverse";

const variants: Record<Variant, string> = {
  default: "bg-accent text-white hover:bg-accent-hover shadow-sm hover:shadow",
  outline:
    "border border-line bg-surface text-ink hover:border-ink/30 hover:bg-paper",
  ghost: "text-muted hover:bg-paper hover:text-ink",
  destructive: "bg-accent text-white hover:bg-accent-hover",
  inverse:
    "border border-white/30 bg-white/5 text-white hover:border-white hover:bg-white hover:text-ink focus-visible:ring-offset-ink",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "md", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center rounded-lg font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
        size === "sm" ? "h-9 min-h-9 px-3.5 text-sm" : "h-11 min-h-11 px-5 text-sm",
        variants[variant],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";
