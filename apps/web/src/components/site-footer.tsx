import Link from "next/link";

const columns = [
  {
    title: "Tools",
    links: [
      { href: "/players", label: "Players" },
      { href: "/compare", label: "Compare" },
      { href: "/my-team", label: "My Team" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#0b0b0c] text-white/65">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 md:grid-cols-[2fr_1fr]">
        <div>
          <Link
            href="/"
            className="rounded-sm font-display text-lg font-semibold uppercase tracking-[0.08em] text-white transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            Fantasy Analytics
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-relaxed">
            NFL fantasy analytics for weekly start/sit, player comparisons, and matchups.
          </p>
        </div>
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <p className="font-display text-xs font-semibold uppercase tracking-[0.22em] text-white">
              {col.title}
            </p>
            <ul className="mt-5 space-y-3 text-sm">
              {col.links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="rounded-sm transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-white/45 sm:px-6">
          <p>© {new Date().getFullYear()} Fantasy Analytics</p>
          <p>All rights reserved by Usman Asghar</p>
        </div>
      </div>
    </footer>
  );
}
