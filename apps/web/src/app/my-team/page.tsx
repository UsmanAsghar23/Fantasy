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
import { cn, matchupRankClass, ordinal } from "@/lib/utils";
import {
  MAX_COMPARE,
  type Connection,
  type EspnTeamsResponse,
  type MyTeam,
  type PlayerSummary,
  type StartSitSuggestion,
  type TeamPlayer,
} from "@/types/api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

function MatchupCell({ player }: { player: TeamPlayer }) {
  if (!player.next_opponent) return <span className="text-zinc-500">—</span>;
  const prefix = player.next_opponent_home_away === "A" ? "@ " : "vs ";
  return (
    <span className="whitespace-nowrap">
      {prefix}
      {player.next_opponent}
      {player.next_opponent_rank_vs_pos != null && player.position && (
        <span className={cn("ml-1 text-xs", matchupRankClass(player.next_opponent_rank_vs_pos))}>
          · {ordinal(player.next_opponent_rank_vs_pos)} toughest vs {player.position}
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

function RosterSection({
  title,
  players,
  selected,
  onToggle,
}: {
  title: string;
  players: TeamPlayer[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  if (players.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-3 overflow-x-auto rounded-xl border border-zinc-800">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-800 bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="w-10 py-3 pl-4">
                <span className="sr-only">Select to compare</span>
              </th>
              <th className="px-4 py-3">Player</th>
              <th className="px-4 py-3">Slot</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Season avg</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Last 3</th>
              <th
                className="px-4 py-3 text-right whitespace-nowrap"
                title="0.5×last3 + 0.3×season + 0.2×matchup-adjusted"
              >
                Guide
              </th>
              <th className="px-4 py-3 text-right">Bye</th>
              <th className="px-4 py-3">Next</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.player_id} className="border-t border-zinc-800/80">
                <td className="py-2 pl-4">
                  <input
                    type="checkbox"
                    checked={selected.includes(p.player_id)}
                    disabled={
                      !selected.includes(p.player_id) && selected.length >= MAX_COMPARE
                    }
                    onChange={() => onToggle(p.player_id)}
                    className="h-4 w-4 accent-emerald-500 disabled:opacity-30"
                    aria-label={`Select ${p.name} to compare`}
                  />
                </td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-3">
                    <PlayerHeadshot name={p.name} src={p.headshot_url} />
                    <div className="min-w-0">
                      <Link
                        href={`/players/${p.player_id}`}
                        className="block truncate font-medium text-emerald-400 hover:underline"
                      >
                        {p.name}
                      </Link>
                      <span className="text-xs text-zinc-500">
                        {p.position ?? "—"} · {p.team ?? "FA"}
                      </span>
                      <InjuryBadge status={p.injury_status} />
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2 text-zinc-400">{p.lineup_slot ?? p.slot}</td>
                <td className="px-4 py-2 text-right tabular-nums">{p.season_avg ?? "—"}</td>
                <td className="px-4 py-2 text-right tabular-nums">{p.last3_avg ?? "—"}</td>
                <td
                  className="px-4 py-2 text-right tabular-nums text-zinc-300"
                  title={scoreTooltip(p)}
                >
                  {p.start_sit_score ?? "—"}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{p.bye_week ?? "—"}</td>
                <td className="px-4 py-2 text-zinc-300">
                  <MatchupCell player={p} />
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
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5">
      <h2 className="font-semibold">Connect Sleeper</h2>
      <p className="mt-1 text-sm text-zinc-400">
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
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      {leagues && (
        <ul className="mt-4 divide-y divide-zinc-800 rounded-lg border border-zinc-800">
          {leagues.leagues.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-zinc-500">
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
                  <p className="text-xs text-zinc-500">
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
        className="text-sm text-emerald-400 hover:underline"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "Hide cookie help" : "How to find espn_s2 and SWID"}
      </button>
      {open && (
        <div className="mt-3 space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 text-sm text-zinc-400">
          <p>
            Private ESPN leagues need two cookies from your signed-in espn.com session.
            They grant <span className="text-zinc-200">read access</span> to leagues on that
            ESPN account — treat them like a password.
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Open espn.com and sign in.</li>
            <li>
              Open DevTools → <span className="text-zinc-200">Application</span> (Chrome) or{" "}
              <span className="text-zinc-200">Storage</span> (Firefox).
            </li>
            <li>
              Under Cookies, select an <span className="text-zinc-200">espn.com</span> domain.
            </li>
            <li>
              Copy the values of <span className="font-mono text-zinc-200">espn_s2</span> and{" "}
              <span className="font-mono text-zinc-200">SWID</span> (include the braces on SWID).
            </li>
          </ol>
          <p>
            Public leagues only need the league id from the ESPN Fantasy URL (
            <span className="font-mono text-xs text-zinc-300">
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
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-5">
      <h2 className="font-semibold">Connect ESPN</h2>
      <p className="mt-1 text-sm text-zinc-400">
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
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      {teams && (
        <ul className="mt-4 divide-y divide-zinc-800 rounded-lg border border-zinc-800">
          {teams.teams.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-zinc-500">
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
                  <p className="text-xs text-zinc-500">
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
    <section className="mt-10">
      <h2 className="text-lg font-semibold">Start / sit guide</h2>
      <p className="mt-1 text-sm text-zinc-400">{disclaimer}</p>
      <ul className="mt-4 space-y-3">
        {suggestions.map((s) => (
          <li
            key={`${s.bench_player_id}-${s.starter_player_id}-${s.lineup_slot}`}
            className="rounded-xl border border-zinc-800 bg-zinc-900/30 px-4 py-3"
            title={[
              `${s.bench_name}: last3 ${s.bench_last3}, season ${s.bench_season}, matchup-adj ${s.bench_matchup_adj} → ${s.bench_score}`,
              `${s.starter_name}: last3 ${s.starter_last3}, season ${s.starter_season}, matchup-adj ${s.starter_matchup_adj} → ${s.starter_score}`,
            ].join("\n")}
          >
            <p className="font-medium text-emerald-300">{s.message}</p>
            <p className="mt-1 text-xs text-zinc-500">
              Guide {s.bench_score} vs {s.starter_score} (+{s.margin_pct}%) · hover for
              components
            </p>
          </li>
        ))}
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
    <section id="targets" className="mt-12 scroll-mt-20">
      <h2 className="text-lg font-semibold">Targets</h2>
      <p className="mt-1 text-sm text-zinc-400">
        Players you&apos;re watching outside your roster (waivers, trade targets).
      </p>
      <div className="relative mt-4 max-w-sm">
        <Input
          placeholder="Add a player…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {results.length > 0 && (
          <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 shadow-xl">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-zinc-800"
                  onClick={() => add(p)}
                >
                  <PlayerHeadshot name={p.name} src={p.headshot_url} size={24} />
                  <span className="font-medium">{p.name}</span>
                  <span className="ml-auto text-xs text-zinc-500">
                    {p.position ?? "—"} · {p.team_abbreviation ?? "FA"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      {items.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-500">No targets yet.</p>
      ) : (
        <ul className="mt-6 divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3">
                <PlayerHeadshot name={p.name} src={p.headshot_url} />
                <Link href={`/players/${p.id}`} className="font-medium text-emerald-400 hover:underline">
                  {p.name}
                </Link>
                <span className="text-sm text-zinc-500">
                  {p.position ?? "—"} · {p.team_abbreviation ?? "—"}
                </span>
                <InjuryBadge status={p.injury_status} />
              </div>
              <Button variant="destructive" size="sm" onClick={() => remove(p.id)}>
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
      <main className="mx-auto max-w-6xl flex-1 px-4 py-16 text-center text-zinc-500 sm:px-6">
        Loading…
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-lg flex-1 px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-bold">My Team</h1>
        <p className="mt-3 text-zinc-400">
          Sign in to connect your Sleeper or ESPN league and see your roster here.
        </p>
        <Link href="/login?next=/my-team" className="mt-8 inline-block">
          <Button>Sign in</Button>
        </Link>
      </main>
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

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">My Team</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {active
              ? `${active.team_name ?? active.league_name} · ${active.scoring_preset.toUpperCase()} · ${active.platform}`
              : "Connect a fantasy league to see your roster."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selected.length > 0 && (
            <Link href={`/compare?ids=${selected.join(",")}`}>
              <Button size="sm">Compare selected ({selected.length})</Button>
            </Link>
          )}
          {active && (
            <Button
              size="sm"
              variant="outline"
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
              Sync now
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowConnect((v) => !v)}
          >
            {showConnect ? "Hide connect" : "Add league"}
          </Button>
        </div>
      </div>

      {message && <p className="mt-4 text-sm text-emerald-400">{message}</p>}
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
      {active?.needs_reauth && (
        <div className="mt-4 rounded-lg border border-amber-800/80 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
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
                "rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                c.is_active_league
                  ? "border-emerald-700 bg-emerald-950/40 text-emerald-200"
                  : "border-zinc-700 text-zinc-300 hover:bg-zinc-900",
              )}
            >
              <span className="block font-medium">{c.league_name ?? c.league_id}</span>
              <span className="text-xs text-zinc-500">
                {c.team_name ?? "Team"} · {c.scoring_preset.toUpperCase()}
                {c.needs_reauth ? " · needs re-auth" : ""}
              </span>
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <p className="mt-12 text-center text-zinc-500">Loading roster…</p>
      ) : !active ? (
        !showConnect && (
          <p className="mt-12 text-center text-sm text-zinc-500">
            No league connected yet. Use Add league to get started.
          </p>
        )
      ) : (
        <>
          <RosterSection
            title="Starters"
            players={team?.starters ?? []}
            selected={selected}
            onToggle={toggleSelected}
          />
          <RosterSection
            title="Bench"
            players={team?.bench ?? []}
            selected={selected}
            onToggle={toggleSelected}
          />
          <RosterSection
            title="IR"
            players={team?.ir ?? []}
            selected={selected}
            onToggle={toggleSelected}
          />
          <RosterSection
            title="Taxi"
            players={team?.taxi ?? []}
            selected={selected}
            onToggle={toggleSelected}
          />
          <StartSitSection
            suggestions={team?.start_sit ?? []}
            disclaimer={
              team?.start_sit_disclaimer ??
              "Start/sit scores are a guide, not a projection."
            }
          />
          {active.last_synced_at && (
            <p className="mt-4 text-xs text-zinc-500">
              Last synced {new Date(active.last_synced_at).toLocaleString()}
              {" · "}
              <button
                type="button"
                className="text-red-400 hover:underline"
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
    </main>
  );
}
