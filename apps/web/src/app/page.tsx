import { Button } from "@/components/ui/button";
import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-3xl flex-1 flex-col items-center justify-center gap-10 px-6 py-24 text-center">
      <div>
        <p className="mb-3 text-sm font-medium uppercase tracking-widest text-emerald-400">
          NFL
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Fantasy Football Analytics
        </h1>
        <p className="mt-4 text-lg text-zinc-400">
          Search players, compare trends, and connect your Sleeper team.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-4">
        <Link href="/players">
          <Button size="md" className="min-w-[120px]">
            Browse players
          </Button>
        </Link>
        <Link href="/my-team">
          <Button size="md" variant="outline" className="min-w-[120px]">
            My Team
          </Button>
        </Link>
      </div>
    </main>
  );
}
