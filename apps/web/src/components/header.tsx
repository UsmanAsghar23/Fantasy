"use client";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { cn } from "@/lib/utils";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const nav = [
  { href: "/players", label: "Players" },
  { href: "/compare", label: "Compare" },
  { href: "/my-team", label: "My Team" },
];

const DARK_HERO_ROUTES = new Set(["/", "/players", "/compare", "/my-team"]);

export function Header() {
  const pathname = usePathname();
  const { user, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isHome = pathname === "/";
  const overlay = DARK_HERO_ROUTES.has(pathname) && !scrolled && !open;

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-colors duration-300",
        overlay
          ? "border-white/10 bg-transparent"
          : "border-line bg-surface/90 backdrop-blur-md",
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className={cn(
            "rounded-sm font-display text-base font-semibold uppercase tracking-[0.08em] transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2",
            overlay ? "text-white focus-visible:ring-offset-ink" : "text-ink focus-visible:ring-offset-surface",
          )}
        >
          Fantasy Analytics
        </Link>

        <nav className={cn("hidden items-center gap-2", !isHome && "md:flex")}>
          {nav.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative rounded-lg px-3.5 py-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2",
                  overlay
                    ? "font-medium text-white/75 hover:text-white focus-visible:ring-offset-ink"
                    : active
                      ? "font-semibold text-ink focus-visible:ring-offset-surface"
                      : "font-medium text-muted hover:text-ink focus-visible:ring-offset-surface",
                )}
              >
                {item.label}
                <span
                  className={cn(
                    "absolute inset-x-3.5 -bottom-0.5 h-0.5 origin-left rounded-full bg-accent transition-transform duration-200",
                    active ? "scale-x-100" : "scale-x-0",
                  )}
                />
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {loading ? (
            <span className={cn("text-xs", overlay ? "text-white/60" : "text-muted")}>…</span>
          ) : user ? (
            <>
              <span
                className={cn(
                  "hidden max-w-[160px] truncate text-sm sm:inline",
                  overlay ? "text-white/70" : "text-muted",
                )}
              >
                {user.name ?? user.email}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={logout}
                className={cn(overlay && "text-white hover:bg-white/10 hover:text-white")}
              >
                Sign out
              </Button>
            </>
          ) : (
            <Link href="/login">
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  overlay && "border-white/40 bg-transparent text-white hover:bg-white hover:text-ink",
                )}
              >
                Sign in
              </Button>
            </Link>
          )}
          {!isHome && (
            <button
              type="button"
              className={cn(
                "inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 md:hidden",
                overlay
                  ? "border-white/30 text-white hover:bg-white/10 focus-visible:ring-offset-ink"
                  : "border-line text-ink hover:bg-paper focus-visible:ring-offset-surface",
              )}
              aria-expanded={open}
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {open && !isHome && (
        <nav className="border-t border-line bg-surface px-4 py-4 md:hidden">
          <ul className="flex flex-col gap-1.5">
            {nav.map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "block rounded-lg px-3.5 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                      active ? "bg-paper text-ink" : "text-muted hover:bg-paper hover:text-ink",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </header>
  );
}
