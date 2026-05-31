import { Button } from "@/components/ui/button";
import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-3xl flex-1 flex-col items-center justify-center gap-10 px-6 py-24 text-center">
      <div>
        <p className="mb-3 text-sm font-medium uppercase tracking-widest text-emerald-400">
          NFL + NBA
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Fantasy Sports Analytics
        </h1>
        <p className="mt-4 text-lg text-zinc-400">
          Search players, view season stats and game logs, and build your watchlist.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-4">
        <Link href="/players?sport=nfl">
          <Button size="md" className="min-w-[120px]">
            NFL players
          </Button>
        </Link>
        <Link href="/players?sport=nba">
          <Button variant="outline" size="md" className="min-w-[120px]">
            NBA players
          </Button>
        </Link>
      </div>
      <Link href="/watchlist" className="text-sm text-zinc-500 hover:text-emerald-400">
        View watchlist →
      </Link>
    </main>
  );
}
