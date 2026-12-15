"use client";

import { InjuryBadge } from "@/components/injury-badge";
import { PlayerHeadshot } from "@/components/player-headshot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import {
  ApiError,
  activateConnection,
  addTarget,
  deleteConnection,
  espnConnect,
  espnListTeams,
  getMyTeam,
  getTargets,
  listConnections,
  removeTarget,
  searchPlayers,
  sleeperConnect,
  sleeperLookup,
  syncConnection,
} from "@/lib/api";
import { cn, matchupChipClass, ordinal } from "@/lib/utils";
import {
  MAX_COMPARE,
  type Connection,
  type EspnTeamsResponse,
  type MyTeam,
  type PlayerSummary,
  type StartSitSuggestion,
  type TeamPlayer,
} from "@/types/api";
import { useRowLink } from "@/lib/use-row-link";
import {
  ArrowUpRight,
  Check,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PageHero, type HeroStat } from "@/components/page-hero";
import { PageShell } from "@/components/page-shell";
import { StickyCompareBar } from "@/components/sticky-compare-bar";
import { TableSkeleton } from "@/components/skeleton";

function MatchupCell({ player }: { player: TeamPlayer }) {
  if (!player.next_opponent) return <span className="text-muted">—</span>;
  const prefix = player.next_opponent_home_away === "A" ? "@ " : "vs ";
  return (
    <span
      className={matchupChipClass(player.next_opponent_rank_vs_pos)}
      title={
        player.next_opponent_rank_vs_pos != null && player.position
          ? `${ordinal(player.next_opponent_rank_vs_pos)} toughest vs ${player.position}`
          : undefined
      }
    >
      {prefix}
      {player.next_opponent}
      {player.next_opponent_rank_vs_pos != null && player.position && (
        <span className="ml-1 opacity-80">
          · {ordinal(player.next_opponent_rank_vs_pos)}
        </span>
      )}
    </span>
  );
}

function scoreTooltip(player: TeamPlayer): string | undefined {
  if (player.start_sit_score == null) return undefined;
  return [
    `Score ${player.start_sit_score}`,
    `last3 ${player.start_sit_last3 ?? 0}`,
    `season ${player.start_sit_season ?? 0}`,
    `matchup-adj ${player.start_sit_matchup_adj ?? 0}`,
  ].join(" · ");
}

function ScoreMeter({ score, max, delayMs }: { score: number | null; max: number; delayMs: number }) {
  if (score == null) return <span className="text-muted">—</span>;
  return (
    <span className="inline-flex items-center justify-end gap-2.5">
      <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-line/70 sm:block">
        <span className="block h-full" style={{ width: `${Math.max(0, (score / max) * 100)}%` }}>
          <span
            className="bar-grow block h-full rounded-full bg-ink/70"
            style={{ animationDelay: `${delayMs}ms` }}
          />
        </span>
      </span>
      <span className="w-9 font-semibold tabular-nums text-ink">{score}</span>
    </span>
  );
}

function SectionTitle({ title, count }: { title: string; count?: number }) {
  return (
    <h2 className="flex items-center gap-3 font-display text-lg font-semibold uppercase tracking-wide text-ink">
      {title}
      {count != null && (
        <span className="rounded-full bg-ink px-2 py-0.5 font-sans text-xs font-semibold tabular-nums text-white">
          {count}
        </span>
      )}
    </h2>
  );
}

function RosterSection({
  title,
  players,
  selected,
  onToggle,
  maxScore,
}: {
  title: string;
  players: TeamPlayer[];
  selected: string[];
  onToggle: (id: string) => void;
  maxScore: number;
}) {
  const rowLink = useRowLink();
  if (players.length === 0) return null;
  return (
    <section className="mt-10">
      <SectionTitle title={title} count={players.length} />
      <div className="mt-4 min-w-0 overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-paper text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="w-10 py-3.5 pl-5">
                <span className="sr-only">Select to compare</span>
              </th>
              <th className="px-5 py-3.5">Player</th>
              <th className="px-5 py-3.5">Slot</th>
              <th className="px-5 py-3.5 text-right whitespace-nowrap">Season avg</th>
              <th className="px-5 py-3.5 text-right whitespace-nowrap">Last 3</th>
              <th
                className="px-5 py-3.5 text-right whitespace-nowrap"
                title="0.5×last3 + 0.3×season + 0.2×matchup-adjusted"
              >
                Guide
              </th>
              <th className="px-5 py-3.5 text-right">Bye</th>
              <th className="px-5 py-3.5">Next</th>
              <th className="w-10 py-3.5 pr-5">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {players.map((p, i) => (
              <tr
                key={p.player_id}
                onClick={rowLink(`/players/${p.player_id}`)}
                className={cn(
                  "row-enter data-row is-link border-t border-line",
                  selected.includes(p.player_id) && "is-selected",
                )}
                style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
              >
                <td className="py-3 pl-5">
                  <input
                    type="checkbox"
                    checked={selected.includes(p.player_id)}
                    disabled={
                      !selected.includes(p.player_id) && selected.length >= MAX_COMPARE
                    }
                    onChange={() => onToggle(p.player_id)}
                    className="h-4 w-4 cursor-pointer accent-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                    aria-label={`Select ${p.name} to compare`}
                  />
                </td>
                <td className="px-5 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <PlayerHeadshot
                      name={p.name}
                      src={p.headshot_url}
                      size={36}
                      className="row-headshot"
                    />
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        <Link
                          href={`/players/${p.player_id}`}
                          className="truncate font-medium text-ink transition-colors hover:text-accent focus-visible:outline-none focus-visible:underline"
                        >
                          {p.name}
                        </Link>
                        <InjuryBadge status={p.injury_status} />
                      </div>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {p.position ?? "—"} · {p.team ?? "FA"}
                      </span>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3 text-muted">{p.lineup_slot ?? p.slot}</td>
                <td className="px-5 py-3 text-right tabular-nums">{p.season_avg ?? "—"}</td>
                <td className="px-5 py-3 text-right tabular-nums">{p.last3_avg ?? "—"}</td>
                <td className="px-5 py-3 text-right" title={scoreTooltip(p)}>
                  <ScoreMeter
                    score={p.start_sit_score ?? null}
                    max={maxScore}
                    delayMs={Math.min(i, 10) * 30 + 120}
                  />
                </td>
                <td className="px-5 py-3 text-right tabular-nums">{p.bye_week ?? "—"}</td>
                <td className="px-5 py-3 text-ink/80">
                  <MatchupCell player={p} />
                </td>
                <td className="py-3 pr-5 text-right">
                  <ArrowUpRight aria-hidden className="row-arrow ml-auto h-4 w-4 text-accent" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SleeperConnectForm({
  onConnected,
}: {
  onConnected: (resultMessage: string) => void;
}) {
  const [username, setUsername] = useState("");
  const [leagues, setLeagues] = useState<Awaited<ReturnType<typeof sleeperLookup>> | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function lookup() {
    setBusy(true);
    setError(null);
    try {
      setLeagues(await sleeperLookup(username.trim()));
    } catch (e) {
      setLeagues(null);
      setError(e instanceof ApiError ? e.message : "Could not look up that username");
    } finally {
      setBusy(false);
    }
  }

  async function connect(leagueId: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await sleeperConnect(username.trim(), leagueId);
      const unmatched =
        result.unmatched_player_ids.length > 0
          ? ` (${result.unmatched_player_ids.length} unmatched)`
          : "";
      onConnected(`Connected ${result.connection.league_name} · ${result.rostered} players${unmatched}`);
      setLeagues(null);
      setUsername("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not connect that league");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-ink">
        Connect Sleeper
      </h2>
      <p className="mt-1 text-sm text-muted">
        Enter your public Sleeper username, then pick a league for this season.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          placeholder="Sleeper username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && username.trim() && lookup()}
          className="sm:max-w-xs"
          disabled={busy}
        />
        <Button onClick={lookup} disabled={busy || !username.trim()}>
          {busy ? "Looking up…" : "Find leagues"}
        </Button>
      </div>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      {leagues && (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {leagues.leagues.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-muted">
              No {leagues.season} NFL leagues found for @{leagues.username}.
            </li>
          ) : (
            leagues.leagues.map((league) => (
              <li
                key={league.league_id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="font-medium">{league.name}</p>
                  <p className="text-xs text-muted">
                    {league.size} teams · {league.scoring_preset.toUpperCase()} · {league.season}
                  </p>
                </div>
                <Button size="sm" disabled={busy} onClick={() => connect(league.league_id)}>
                  Connect
                </Button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function EspnCookieHelp() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4">
      <button
        type="button"
        className="text-sm text-accent hover:underline"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "Hide cookie help" : "How to find espn_s2 and SWID"}
      </button>
      {open && (
        <div className="mt-3 space-y-2 rounded-lg border border-line bg-paper p-4 text-sm text-muted">
          <p>
            Private ESPN leagues need two cookies from your signed-in espn.com session.
            They grant <span className="text-ink">read access</span> to leagues on that
            ESPN account — treat them like a password.
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Open espn.com and sign in.</li>
            <li>
              Open DevTools → <span className="text-ink">Application</span> (Chrome) or{" "}
              <span className="text-ink">Storage</span> (Firefox).
            </li>
            <li>
              Under Cookies, select an <span className="text-ink">espn.com</span> domain.
            </li>
            <li>
              Copy the values of <span className="font-mono text-ink">espn_s2</span> and{" "}
              <span className="font-mono text-ink">SWID</span> (include the braces on SWID).
            </li>
          </ol>
          <p>
            Public leagues only need the league id from the ESPN Fantasy URL (
            <span className="font-mono text-xs text-ink/80">
              fantasy.espn.com/football/team?leagueId=…
            </span>
            ).
          </p>
        </div>
      )}
    </div>
  );
}

function EspnConnectForm({
  onConnected,
}: {
  onConnected: (resultMessage: string) => void;
}) {
  const [leagueId, setLeagueId] = useState("");
  const [espnS2, setEspnS2] = useState("");
  const [swid, setSwid] = useState("");
  const [teams, setTeams] = useState<EspnTeamsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function listTeams() {
    setBusy(true);
    setError(null);
    try {
      setTeams(
        await espnListTeams({
          leagueId: leagueId.trim(),
          espnS2: espnS2.trim() || undefined,
          swid: swid.trim() || undefined,
        }),
      );
    } catch (e) {
      setTeams(null);
      setError(e instanceof ApiError ? e.message : "Could not load ESPN teams");
    } finally {
      setBusy(false);
    }
  }

  async function connect(teamId: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await espnConnect({
        leagueId: leagueId.trim(),
        teamId,
        espnS2: espnS2.trim() || undefined,
        swid: swid.trim() || undefined,
      });
      const unmatched =
        result.unmatched_player_ids.length > 0
          ? ` (${result.unmatched_player_ids.length} unmatched)`
          : "";
      onConnected(
        `Connected ${result.connection.league_name} · ${result.rostered} players${unmatched}`,
      );
      setTeams(null);
      setLeagueId("");
      setEspnS2("");
      setSwid("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not connect that ESPN team");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-ink">
        Connect ESPN
      </h2>
      <p className="mt-1 text-sm text-muted">
        Enter your league id, then pick your team. Cookies are optional for public leagues.
      </p>
      <div className="mt-4 grid gap-3 sm:max-w-lg">
        <Input
          placeholder="League id"
          value={leagueId}
          onChange={(e) => setLeagueId(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && leagueId.trim() && listTeams()}
          disabled={busy}
          inputMode="numeric"
        />
        <Input
          placeholder="espn_s2 (private leagues)"
          value={espnS2}
          onChange={(e) => setEspnS2(e.target.value)}
          disabled={busy}
          autoComplete="off"
        />
        <Input
          placeholder="SWID (private leagues)"
          value={swid}
          onChange={(e) => setSwid(e.target.value)}
          disabled={busy}
          autoComplete="off"
        />
        <Button
          onClick={listTeams}
          disabled={busy || !leagueId.trim()}
          className="sm:w-fit"
        >
          {busy ? "Loading…" : "List teams"}
        </Button>
      </div>
      <EspnCookieHelp />
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      {teams && (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {teams.teams.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-muted">
              No teams found for league {teams.league_id}.
            </li>
          ) : (
            teams.teams.map((team) => (
              <li
                key={team.team_id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="font-medium">{team.name}</p>
                  <p className="text-xs text-muted">
                    {teams.league_name} · {teams.season}
                  </p>
                </div>
                <Button size="sm" disabled={busy} onClick={() => connect(team.team_id)}>
                  Connect
                </Button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function StartSitSection({
  suggestions,
  disclaimer,
}: {
  suggestions: StartSitSuggestion[];
  disclaimer: string;
}) {
  if (suggestions.length === 0) return null;
  return (
    <section className="mt-12">
      <SectionTitle title="Start / sit guide" count={suggestions.length} />
      <p className="mt-2 text-sm text-muted">{disclaimer}</p>
      <ul className="mt-5 grid gap-4 md:grid-cols-2">
        {suggestions.map((s, i) => {
          const max = Math.max(s.bench_score, s.starter_score, 0.1);
          const rows = [
            { label: "Start", name: s.bench_name, score: s.bench_score, strong: true },
            { label: "Sit", name: s.starter_name, score: s.starter_score, strong: false },
          ];
          return (
            <li
              key={`${s.bench_player_id}-${s.starter_player_id}-${s.lineup_slot}`}
              className="lift row-enter rounded-2xl border border-accent/30 bg-surface p-5"
              style={{ animationDelay: `${i * 60}ms` }}
              title={[
                `${s.bench_name}: last3 ${s.bench_last3}, season ${s.bench_season}, matchup-adj ${s.bench_matchup_adj} → ${s.bench_score}`,
                `${s.starter_name}: last3 ${s.starter_last3}, season ${s.starter_season}, matchup-adj ${s.starter_matchup_adj} → ${s.starter_score}`,
              ].join("\n")}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium text-ink">{s.message}</p>
                <span className="shrink-0 rounded-full bg-accent/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-accent">
                  +{s.margin_pct}%
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {rows.map((r) => (
                  <div key={r.label} className="grid grid-cols-[3rem_1fr_2.5rem] items-center gap-3 text-sm">
                    <span
                      className={cn(
                        "text-xs font-semibold uppercase tracking-[0.12em]",
                        r.strong ? "text-accent" : "text-muted",
                      )}
                    >
                      {r.label}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs text-muted">{r.name}</p>
                      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-line/70">
                        <span className="block h-full" style={{ width: `${(r.score / max) * 100}%` }}>
                          <span
                            className={cn(
                              "bar-grow block h-full rounded-full",
                              r.strong ? "bg-accent" : "bg-ink/35",
                            )}
                            style={{ animationDelay: `${i * 60 + 150}ms` }}
                          />
                        </span>
                      </span>
                    </div>
                    <span className="text-right font-semibold tabular-nums text-ink">{r.score}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-muted">Guide score · hover for components</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TargetsSection() {
  const [items, setItems] = useState<PlayerSummary[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlayerSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await getTargets()).items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load targets");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const q = query.trim();
    const t = setTimeout(() => {
      if (q.length < 2) {
        setResults([]);
        return;
      }
      searchPlayers({ q, page_size: 6 })
        .then((res) => setResults(res.items))
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  async function add(player: PlayerSummary) {
    setError(null);
    try {
      await addTarget(player.id);
      setQuery("");
      setResults([]);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not add target");
    }
  }

  async function remove(playerId: string) {
    try {
      await removeTarget(playerId);
      setItems((prev) => prev.filter((p) => p.id !== playerId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not remove");
    }
  }

  return (
    <section id="targets" className="mt-14 scroll-mt-20">
      <SectionTitle title="Targets" count={items.length} />
      <p className="mt-2 text-sm text-muted">
        Players you&apos;re watching outside your roster (free agents, trade targets).
      </p>
      <div className="relative mt-4 max-w-sm">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        />
        <Input
          placeholder="Add a player…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="rounded-full pl-10"
          aria-label="Search players to add as targets"
        />
        {results.length > 0 && (
          <ul className="row-enter absolute z-20 mt-2 w-full overflow-hidden rounded-2xl border border-line bg-surface py-1 shadow-[0_16px_40px_rgba(17,17,17,0.12)]">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-paper"
                  onClick={() => add(p)}
                >
                  <PlayerHeadshot name={p.name} src={p.headshot_url} size={24} />
                  <span className="font-medium">{p.name}</span>
                  <span className="ml-auto text-xs text-muted">
                    {p.position ?? "—"} · {p.team_abbreviation ?? "FA"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      {items.length === 0 ? (
        <p className="mt-6 text-sm text-muted">No targets yet.</p>
      ) : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {items.map((p) => (
            <li
              key={p.id}
              className="group flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-paper/80"
            >
              <div className="flex min-w-0 items-center gap-3">
                <PlayerHeadshot
                  name={p.name}
                  src={p.headshot_url}
                  size={36}
                  className="transition-transform duration-200 group-hover:scale-110 motion-reduce:group-hover:scale-100"
                />
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Link
                    href={`/players/${p.id}`}
                    className="truncate font-medium text-ink transition-colors hover:text-accent"
                  >
                    {p.name}
                  </Link>
                  <span className="text-sm text-muted">
                    {p.position ?? "—"} · {p.team_abbreviation ?? "—"}
                  </span>
                  <InjuryBadge status={p.injury_status} />
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => remove(p.id)}
                className="gap-1.5 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function MyTeamPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [team, setTeam] = useState<MyTeam | null>(null);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showConnect, setShowConnect] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [teamRes, connRes] = await Promise.all([getMyTeam(), listConnections()]);
      setTeam(teamRes);
      setConnections(connRes);
      setShowConnect(connRes.length === 0);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load your team");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) load();
  }, [authLoading, user, load]);

  if (authLoading) {
    return (
      <PageShell
        hero={<PageHero eyebrow="My Team" title="Your roster." />}
        className="py-16 text-center text-muted"
      >
        Loading…
      </PageShell>
    );
  }

  if (!user) {
    return (
      <PageShell
        narrow
        hero={
          <PageHero
            eyebrow="My Team"
            title="Bring your league."
            description="Sign in to connect your Sleeper or ESPN league and see your roster, matchups, and start/sit cues."
            actions={
              <Link href="/login?next=/my-team">
                <Button className="min-w-[140px]">Sign in</Button>
              </Link>
            }
          />
        }
        className="py-16"
      >
        <ul className="grid gap-4 sm:grid-cols-3">
          {[
            { title: "Sync", body: "Pull your roster from Sleeper or ESPN in seconds." },
            { title: "Compare", body: "Guide scores rank every starter and bench player." },
            { title: "Decide", body: "Get flagged swaps before lineups lock." },
          ].map((step, i) => (
            <li
              key={step.title}
              className="lift row-enter rounded-2xl border border-line bg-surface p-5"
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <p className="font-display text-sm font-semibold tabular-nums text-accent">
                0{i + 1}
              </p>
              <p className="mt-2 font-display text-lg uppercase tracking-wide text-ink">
                {step.title}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted">{step.body}</p>
            </li>
          ))}
        </ul>
      </PageShell>
    );
  }

  function toggleSelected(id: string) {
    setSelected((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < MAX_COMPARE
          ? [...prev, id]
          : prev,
    );
  }

  async function run(action: () => Promise<void>, ok?: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      if (ok) setMessage(ok);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const active = team?.connection;
  const starters = team?.starters ?? [];
  const rosterAll = [
    ...starters,
    ...(team?.bench ?? []),
    ...(team?.ir ?? []),
    ...(team?.taxi ?? []),
  ];
  const maxScore = Math.max(0.1, ...rosterAll.map((p) => p.start_sit_score ?? 0));
  const scoredStarters = starters.filter((p) => p.start_sit_score != null);
  const avgGuide = scoredStarters.length
    ? scoredStarters.reduce((sum, p) => sum + (p.start_sit_score ?? 0), 0) /
      scoredStarters.length
    : null;
  const stats: HeroStat[] | undefined = active
    ? [
        { label: "Starters", value: starters.length },
        { label: "Bench", value: team?.bench.length ?? 0 },
        {
          label: "Swaps flagged",
          value: team?.start_sit.length ?? 0,
          hint: team?.start_sit.length ? "See start / sit guide" : "Lineup looks set",
        },
        { label: "Avg starter guide", value: avgGuide, decimals: 1 },
      ]
    : undefined;

  const heroActions = (
    <>
      {active && (
        <Button
          size="sm"
          variant="inverse"
          className="gap-1.5"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const res = await syncConnection(active.id);
              setMessage(
                `Synced ${res.rostered} players` +
                  (res.unmatched_player_ids.length
                    ? ` (${res.unmatched_player_ids.length} unmatched)`
                    : ""),
              );
            })
          }
        >
          <RefreshCw className={cn("h-3.5 w-3.5", busy && "animate-spin")} />
          Sync now
        </Button>
      )}
      <Button
        size="sm"
        variant="inverse"
        className="gap-1.5"
        onClick={() => setShowConnect((v) => !v)}
      >
        {showConnect ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
        {showConnect ? "Hide connect" : "Add league"}
      </Button>
    </>
  );

  return (
    <PageShell
      hero={
        <PageHero
          eyebrow="My Team"
          title={active ? (active.team_name ?? active.league_name ?? "My Team") : "Your roster."}
          description={
            active
              ? `${active.league_name} · ${active.scoring_preset.toUpperCase()} · ${active.platform}`
              : "Connect a fantasy league to see your roster."
          }
          stats={stats}
          actions={heroActions}
        />
      }
    >
      <div aria-live="polite">
        {message && <p className="text-sm text-success">{message}</p>}
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
      {active?.needs_reauth && (
        <div className="attention-pulse mt-4 rounded-lg border border-amber-600/40 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          ESPN cookies expired or were rejected. Reconnect this league with fresh{" "}
          <span className="font-mono">espn_s2</span> / <span className="font-mono">SWID</span>{" "}
          values (Add league → Connect ESPN).
        </div>
      )}

      {showConnect && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <SleeperConnectForm
            onConnected={(msg) => {
              setMessage(msg);
              setShowConnect(false);
              load();
            }}
          />
          <EspnConnectForm
            onConnected={(msg) => {
              setMessage(msg);
              setShowConnect(false);
              load();
            }}
          />
        </div>
      )}

      {connections.length > 1 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {connections.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={busy || c.is_active_league}
              onClick={() => run(() => activateConnection(c.id).then(() => undefined))}
              className={cn(
                "rounded-2xl border px-4 py-3 text-left text-sm transition-[background-color,border-color,transform] duration-200",
                c.is_active_league
                  ? "border-accent/50 bg-accent/5 text-ink"
                  : "cursor-pointer border-line bg-surface text-ink/80 hover:-translate-y-0.5 hover:border-ink/30 motion-reduce:hover:translate-y-0",
              )}
            >
              <span className="flex items-center gap-1.5 font-medium">
                {c.is_active_league && <Check className="h-3.5 w-3.5 text-accent" />}
                {c.league_name ?? c.league_id}
              </span>
              <span className="text-xs text-muted">
                {c.team_name ?? "Team"} · {c.scoring_preset.toUpperCase()}
                {c.needs_reauth ? " · needs re-auth" : ""}
              </span>
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="mt-8">
          <TableSkeleton rows={6} cols={5} />
        </div>
      ) : !active ? (
        !showConnect && (
          <div className="mt-6 flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-16 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-line/60 text-muted">
              <Users className="h-5 w-5" />
            </span>
            <p className="mt-4 font-medium text-ink">No league connected yet.</p>
            <Button size="sm" className="mt-5 gap-1.5" onClick={() => setShowConnect(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add league
            </Button>
          </div>
        )
      ) : (
        <>
          {(
            [
              ["Starters", team?.starters],
              ["Bench", team?.bench],
              ["IR", team?.ir],
              ["Taxi", team?.taxi],
            ] as const
          ).map(([title, players]) => (
            <RosterSection
              key={title}
              title={title}
              players={players ?? []}
              selected={selected}
              onToggle={toggleSelected}
              maxScore={maxScore}
            />
          ))}
          <StartSitSection
            suggestions={team?.start_sit ?? []}
            disclaimer={
              team?.start_sit_disclaimer ??
              "Start/sit scores are a guide, not a projection."
            }
          />
          {active.last_synced_at && (
            <p className="mt-4 text-xs text-muted">
              Last synced {new Date(active.last_synced_at).toLocaleString()}
              {" · "}
              <button
                type="button"
                className="text-red-700 hover:underline"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await deleteConnection(active.id);
                    setSelected([]);
                    router.refresh();
                  }, "League disconnected")
                }
              >
                Disconnect
              </button>
            </p>
          )}
        </>
      )}

      <TargetsSection />
      <StickyCompareBar selected={selected} onClear={() => setSelected([])} />
    </PageShell>
  );
}
