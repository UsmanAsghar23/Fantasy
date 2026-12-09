# Fantasy Football Rebuild Plan (NFL only, current season)

This plan turns the repo from a multi-sport (NFL + NBA) app with ~25,000 historical players into an
**NFL-only fantasy football decision tool** for the current season. It is written for an AI coding agent
(Cursor). Work **one phase at a time**, in order. Each phase ends with acceptance criteria and checks.
Ready-to-paste prompts for each phase are at the bottom.

---

## Decisions (confirmed by the owner — do not change without asking)

| Topic | Decision |
|---|---|
| Sports | **NFL only.** Remove NBA completely: code, UI, and the `sports` table / `sport_id` columns (via migration). |
| Players | Only players on a **current-season NFL roster** at fantasy positions: QB, RB, WR, TE, K, plus one **DST** per team. |
| Seasons of stats | **Current season + last season** (last season for context only, for players who are on a current roster). |
| Stats source | **nflverse via `nflreadpy`** (already a dependency). No ESPN scraping for stats. |
| Current season/week | From Sleeper `GET https://api.sleeper.app/v1/state/nfl`; fallback rule: month ≥ September → this year, else last year. Never hardcode a season. |
| Compare chart | Up to **4 players** on one chart, by week. Default metric = **user's league scoring** (PPR / half / standard); PPR if no league is synced. |
| Team sync | **Sleeper** and **ESPN**. Yahoo is out of scope. Team sync **requires Google sign-in**. |
| Watchlist | **Merged into My Team** as a "Targets" list. The standalone Watchlist page goes away. |
| Extras | **Start/sit helper**, **waiver / trending adds**, **matchup context** (points allowed by defense to each position), **kickers & team defenses**. |
| Database | **Postgres in Docker** (existing `docker/docker-compose.yml`). |
| Scheduled sync | A **`sync` scheduler service in docker-compose** (see Phase 2). GitHub Actions cron cannot reach a Docker DB on a private machine; keep it as a documented alternative only if the DB later moves to a publicly reachable host. |

### Why there are 25,000 players today
`apps/api/app/services/sync/nfl_sync.py` calls `nfl.load_players()`, which is nflverse's **entire historical
player database**. Stats are filtered to one season, but players are not. The CLI also defaults to `--season 2024`.

---

## Ground rules for the agent

- Backend: FastAPI + SQLAlchemy 2 + Alembic in `apps/api`. Frontend: Next.js 16 + React 19 + Tailwind 4 + Recharts in `apps/web`.
- Keep `ruff check .` and `pytest -q` (API) and `npm run lint && npm run build` (web) passing at the end of every phase.
- New Alembic revisions continue from `003` (002 and 003 are intentional placeholders; do not touch them).
- Tests must **not hit the network**. Use small fixture DataFrames (polars) for nflverse and `httpx.MockTransport` for Sleeper/ESPN.
- nflverse column names can drift between releases. When reading a column, **check it exists** and fail loudly with a clear message listing available columns, rather than silently skipping data.
- One commit (or PR) per phase. Update `README.md` as you go.
- If something in this plan turns out to be impossible or the data looks different than described, **stop and ask** instead of inventing a workaround.

---

## Phase 0 — Remove NBA entirely

**Backend**
- Delete `app/services/sync/nba_sync.py`, `app/core/sports.py`, `app/models/sport.py`.
- Remove `Sport` from `app/models/__init__.py`; remove `sport` relationships from `Player` and `Team`.
- `app/routers/players.py`: remove the `sport` query param. `app/services/player_service.py`: remove the `Sport` join/filter.
- `app/services/analytics_service.py`: remove `NBA_METRIC_KEYS` and `_metric_keys_for_sport`.
- `app/schemas/player.py`, `app/schemas/analytics.py`: remove the `sport` field.
- `scripts/sync_stats.py`: remove `--sport` (NFL only). Make `--season` optional (resolved automatically in Phase 1).
- Alembic `004_nfl_only.py`: delete NBA rows (players/teams with `sport_id = 2`, cascading to stats/logs/watchlists), drop the unique constraints that include `sport_id`, drop `sport_id` columns from `players` and `teams`, drop the `sports` table, add new unique constraints on `players.external_id` and `teams.external_id`. Write a working `downgrade()`.
- Update tests (`tests/test_analytics.py`, `conftest.py`) to stop using `Sport` / `SPORT_NFL_ID`.

**Frontend**
- Delete `src/components/sport-badge.tsx`; remove its usages.
- `src/types/api.ts`: remove `SportCode` and `sport` fields.
- `src/app/players/page.tsx`: remove the sport filter buttons; copy says NFL.
- `src/app/page.tsx`: remove the NBA link and "NFL + NBA" copy.
- `src/lib/stats-display.ts`: remove NBA keys (`pts`, `reb`, `ast`, `stl`, `blk`).

**Repo**
- `Makefile`: remove `sync-nba`; `sync-nfl` → `sync` (no hardcoded season).
- `README.md`: describe the app as NFL fantasy football.

**Acceptance**
- `grep -ri "nba" apps/` returns nothing meaningful.
- `alembic upgrade head` works on an existing DB that has NBA data, and `alembic downgrade 003` works.
- All checks pass.

---

## Phase 1 — Current-season data model and sync

### 1.1 Schema changes (Alembic `005_current_season_model.py`)

`players` — add:
- `sleeper_id` (str, nullable, unique index), `espn_id` (str, nullable, unique index), `yahoo_id` (str, nullable)
- `headshot_url` (str, nullable)
- `injury_status` (str, nullable) — e.g. Questionable/Out/IR
- `is_active` (bool, default true, indexed) — false if no longer on a current roster
- `position` values: `QB`, `RB`, `WR`, `TE`, `K`, `DST`

`teams` — add: `bye_week` (int, nullable, for the current season).

`player_game_logs` — replace date-based logs with week-based logs:
- drop `game_date`; add `season` (int), `week` (int), `season_type` (str, default `REG`), `game_id` (str, nullable), `home_away` (str `H`/`A`, nullable); keep `opponent_abbreviation`, `opponent_team_id`, `stats` (JSONB)
- unique constraint `(player_id, season, week)`; index `(season, week)`
- Existing rows can be deleted in the migration (they will be re-synced).

New table `games` (schedule, for matchups and byes):
- `game_id` (pk str), `season`, `week`, `season_type`, `home_team`, `away_team`, `kickoff` (timestamptz, nullable), `home_score`, `away_score` (nullable)

New table `defense_vs_position` (computed each sync):
- `season`, `team` (defense abbreviation), `position` (QB/RB/WR/TE/K), `games`, `fpts_allowed_ppr`, `fpts_allowed_half`, `fpts_allowed_std` (per game), `rank_ppr`, `rank_half`, `rank_std` (1 = toughest / fewest allowed)
- unique `(season, team, position)`

### 1.2 Season resolution — `app/services/season.py`
- `get_nfl_state()` → `{season, week, season_type}` from Sleeper `/v1/state/nfl` (httpx, 10 s timeout, cached in memory for 1 hour).
- Fallback if Sleeper fails: month ≥ 9 → current year, else previous year; week = None.
- `seasons_to_sync()` → `[current, current - 1]`.

### 1.3 Scoring — `app/services/scoring.py`
- Store three fantasy-point keys on **every** weekly log and season stat row so the chart can use them uniformly: `fpts_std`, `fpts_half`, `fpts_ppr`.
  - Skill positions: use nflverse `fantasy_points` (standard) and `fantasy_points_ppr`; half = (std + ppr) / 2.
  - Kickers: compute with standard kicker scoring (FG 0–39 = 3, 40–49 = 4, 50+ = 5, XP made = 1, missed FG/XP = −1); same value for all three presets.
  - DST: compute with standard DST scoring (sack 1, INT 2, fumble recovery 2, safety 2, defensive/special-teams TD 6, points-allowed tiers: 0 = 10, 1–6 = 7, 7–13 = 4, 14–20 = 1, 21–27 = 0, 28–34 = −1, 35+ = −4); same for all three presets.
- Keep scoring constants in one place so custom league scoring can be added later.

### 1.4 Rewrite `app/services/sync/nfl_sync.py`
Order of operations for `sync_nfl(db)`:
1. Resolve seasons via `seasons_to_sync()`.
2. **Teams:** `nfl.load_teams()` (as today). Compute `bye_week` per team for the current season from `nfl.load_schedules(seasons=[current])`.
3. **Games:** upsert both seasons from `load_schedules`.
4. **Players:** `nfl.load_rosters(seasons=[current])`; keep positions QB/RB/WR/TE/K. Use `gsis_id` as `external_id` (it matches `player_id` in player stats). Fill `sleeper_id`, `espn_id`, `yahoo_id`, `headshot_url`, team, status. Mark any existing player not in this set `is_active = false` (do not delete — synced fantasy rosters may still point at them).
5. **Sleeper ID backfill (once per day max):** for active players missing `sleeper_id` (often rookies), fetch Sleeper `GET /v1/players/nfl` (large; cache to disk with the date, never call more than once per day) and match on normalized name + team + position. Also copy Sleeper `injury_status` onto players. Log unmatched counts.
6. **DST players:** one `Player` per team with `position = "DST"`, `external_id = "DST_<ABBR>"`, `sleeper_id = <ABBR>` (Sleeper uses the team abbreviation as the DST player id), name `"<Team name> D/ST"`.
7. **Weekly stats:** `nfl.load_player_stats(seasons=[prev, current], summary_level="week")`. Keep only rows for active players. Verify kicking columns (e.g. `fg_made`) exist; if not, load kicking stats separately and merge. Upsert into `player_game_logs` by `(player_id, season, week)` — **no more delete-all**. Add `fpts_*` keys.
8. **DST weekly stats:** build from `nfl.load_team_stats(seasons=[...], summary_level="week")` (defensive columns) + points allowed from `games`. Upsert logs for DST players with `fpts_*` keys.
9. **Season stats:** `summary_level="reg"` for both seasons; upsert `player_season_stats`; DST season stats = sum of DST weekly logs. Add `fpts_*` totals.
10. **Defense vs position:** for the current season, for each defense team and position, average fantasy points scored by opposing players at that position per game (join logs on `opponent_abbreviation`); rank 1–32 per preset. Upsert `defense_vs_position`.
11. Return counts: teams, active players, inactive players, weekly logs upserted, unmatched Sleeper ids.

`app/services/sync/common.py`: replace `clear_game_logs_for_sport` with an `upsert_game_log` helper (use PostgreSQL `INSERT … ON CONFLICT DO UPDATE` for speed).

`scripts/sync_stats.py`: no `--sport`; `--season` optional override for debugging only; prints the counts.

### 1.5 API changes
- `GET /players`: only `is_active = true` by default; add optional `position` filter (QB/RB/WR/TE/K/DST); order by current-season `fpts_ppr` desc when no query, else by name. Response adds `headshot_url`, `injury_status`, `bye_week`.
- `GET /players/{id}`: season stats for current + last season; recent game logs by week (`season`, `week`, `opponent`, `home_away`, stats).
- `GET /players/{id}/analytics`: add `metric` query param (default `fpts_ppr`, see Phase 3 for user default). Remove the "pick first numeric key" logic. `chart_points` become `{season, week, opponent, value}`. Position rank uses active players only. Add `next_opponent` and its `defense_vs_position` rank for this player's position.

### 1.6 Frontend updates for the new shape
- Types and API client updated to week-based logs.
- Player page: game log table shows `Wk`, `Opp` (with `@` for away), and key stats per position; season cards toggle between current and last season; show bye week and injury status badge.
- Players list: position filter chips (QB/RB/WR/TE/K/DST), headshot thumbnails.

**Acceptance**
- After `make sync`, the active player count is in the low thousands at most (not ~25,000); every active player is on a current roster at a fantasy position; 32 DST players exist.
- No player shows a season older than last season.
- Re-running the sync is idempotent (same counts, no duplicates).
- Unit tests cover: scoring (skill, K, DST), roster filtering, game-log upsert idempotency, defense-vs-position ranking — all with fixtures, no network.

---

## Phase 2 — Scheduled sync in Docker

- Add `apscheduler` to `apps/api/requirements.txt`.
- New `apps/api/scripts/scheduler.py`: a blocking scheduler (timezone `America/New_York`) that:
  - runs the sync **daily at 6:00 AM ET** (nflverse updates player stats overnight; daily runs automatically pick up the NFL's Monday–Wednesday stat corrections, so Thursday's run has corrected data);
  - runs once at startup if the DB has no current-season logs;
  - logs start/end/counts and never crashes the loop on a failed run (log and wait for next run).
- `docker/docker-compose.yml`: add a `sync` service built from the API image, `command: python -m scripts.scheduler`, same `DATABASE_URL`, `depends_on: postgres (healthy)`, `restart: unless-stopped`.
- Make the API container run `alembic upgrade head` before start (check `docker-entrypoint.sh`; keep if it already does).
- `Makefile`: `sync` (run once now, via the container: `docker compose … run --rm sync python -m scripts.sync_stats`), `sync-logs`.
- README: note that **GitHub Actions cron is an alternative only if the DB is publicly reachable** (e.g. a hosted Postgres); include a sample workflow file in the README but do not add it to `.github/workflows/`.

**Acceptance**
- `make up` starts `postgres`, `api`, and `sync`; `make sync` populates data; `docker compose logs sync` shows the next scheduled run time.

---

## Phase 3 — Compare up to 4 players

### API
`GET /players/compare?ids=<uuid>,<uuid>[,…]&metric=fpts_ppr&season=<int>&last_n=<int|omitted>`
- 1–4 ids, otherwise 400. Unknown id → 404 naming it. `season` defaults to current.
- Response:
  ```json
  {
    "season": 2026, "metric": "fpts_ppr", "metric_label": "Fantasy points (PPR)",
    "weeks": [1, 2, "…", 18],
    "players": [{
      "player_id": "…", "name": "…", "position": "WR", "team": "KC", "headshot_url": "…",
      "bye_week": 10, "injury_status": null,
      "points": [{"week": 1, "value": 21.4, "opponent": "BAL", "home_away": "H", "status": "played"},
                 {"week": 10, "value": null, "opponent": null, "status": "bye"},
                 {"week": 4, "value": null, "opponent": "LAC", "status": "dnp"}],
      "season_avg": 15.2, "last3_avg": 18.9, "position_rank": 7, "position_total": 120,
      "next_opponent": "DEN", "next_opponent_rank_vs_pos": 28
    }]
  }
  ```
- `status`: `played`, `bye` (team's bye week), `dnp` (team played, player has no log), `upcoming` (week not played yet; value null).
- Supported metrics (validate against an allowlist): `fpts_ppr`, `fpts_half`, `fpts_std`, `targets`, `receptions`, `receiving_yards`, `carries`, `rushing_yards`, `passing_yards`, `passing_tds`, `rushing_tds`, `receiving_tds`, `fg_made`. Snap share if the nflverse snap-count data is easy to add; otherwise skip.

### Default metric
- `GET /auth/me` adds `default_scoring`: the active fantasy connection's scoring preset (`ppr` | `half` | `std`), or `ppr` when none (see Phase 4).

### Frontend
- Generalize `src/components/player-trend-chart.tsx` into `TrendChart` that takes 1–4 series:
  - X axis = week; `connectNulls={false}` so byes/DNPs show as gaps; small "BYE" marker on bye weeks.
  - Fixed colorblind-safe palette, in add order: `#E69F00`, `#56B4E9`, `#009E73`, `#CC79A7`.
  - Tooltip lists all players for that week with opponent; optional dashed season-average line per player (toggle).
  - Legend below the chart on small screens.
- Reuse it on the player page (single series) so there is one chart component.
- New page `src/app/compare/page.tsx`:
  - Typeahead search (debounced, uses `GET /players?q=`) to add players as removable chips; disable adding past 4.
  - Metric dropdown (defaults to user's `default_scoring`), season toggle (current / last), range toggle (all weeks / last 5).
  - State lives in the URL: `/compare?ids=a,b,c&metric=fpts_half&season=2026`, so links are shareable.
  - Summary table under the chart: season avg, last-3 avg, position rank, bye week, next opponent + its rank vs position, injury status.
- Entry points: "Compare" button on the player page (opens `/compare?ids=<id>`); checkboxes on the players list with a "Compare selected (n)" button; later, from My Team.
- Header nav: Players · Compare · My Team · Waivers.

**Acceptance**
- 4 players of mixed positions render correctly, gaps on byes, URL round-trips, 5th player cannot be added, API rejects 5 ids. API tests for compare validation and bye/dnp statuses.

---

## Phase 4 — Sleeper team sync + My Team (sign-in required)

### Schema (Alembic `006_fantasy_connections.py`)
- `fantasy_connections`: `id`, `user_id` (FK users, cascade), `platform` (`sleeper` | `espn`), `platform_user_id`, `platform_username`, `league_id`, `league_name`, `season`, `team_external_id` (Sleeper `roster_id` / ESPN team id), `team_name`, `scoring_preset` (`ppr` | `half` | `std`), `roster_positions` (JSONB, lineup slots), `is_active_league` (bool — the one used for defaults), `espn_s2_encrypted`, `swid_encrypted` (nullable, ESPN only), `last_synced_at`, `created_at`. Unique `(user_id, platform, league_id, season)`.
- `roster_entries`: `id`, `connection_id` (FK cascade), `player_id` (FK players), `slot` (`starter` | `bench` | `ir` | `taxi`), `lineup_slot` (e.g. `FLEX`, nullable). Unique `(connection_id, player_id)`.
- Rename `user_watchlists` → `user_targets` (keep data).

### Sleeper client — `app/services/platforms/sleeper.py` (httpx)
- `GET /v1/user/<username>` → user_id
- `GET /v1/user/<user_id>/leagues/nfl/<season>` → leagues
- `GET /v1/league/<league_id>` → name, `scoring_settings` (map `rec` 1 → ppr, 0.5 → half, 0 → std), `roster_positions`
- `GET /v1/league/<league_id>/rosters` → find roster where `owner_id == user_id` (also check `co_owners`); `players`, `starters`, `reserve`, `taxi`
- Map Sleeper player ids → `players.sleeper_id` (DST ids are team abbreviations). Report unmatched ids (e.g. IDP players) instead of failing.

### API (all require Bearer auth)
- `POST /connections/sleeper/lookup` `{username}` → list of the user's leagues for the current season (id, name, size, scoring).
- `POST /connections/sleeper` `{username, league_id}` → creates connection + syncs roster.
- `GET /connections` · `DELETE /connections/{id}` · `POST /connections/{id}/sync` (re-pull roster) · `POST /connections/{id}/activate` (sets active league).
- `GET /me/team` → active connection's roster grouped by slot, each player with last3/season avg (in league scoring), bye, injury, next opponent + rank vs position.
- Targets: `GET/POST/DELETE /me/targets/{player_id}` (replaces `/watchlist`).
- Re-sync rosters automatically: the Phase 2 scheduler also refreshes all connections daily; plus a manual "Sync now" button.

### Frontend
- `src/app/my-team/page.tsx`:
  - Empty state: "Connect Sleeper" (username → choose league) and "Connect ESPN" (Phase 5).
  - League switcher if more than one connection.
  - Starters / Bench / IR sections with stat lines, bye and injury badges, "Compare" checkboxes (max 4) → opens `/compare`.
  - "Targets" section (former watchlist) with add-from-search and remove.
- Delete `src/app/watchlist/page.tsx`; redirect `/watchlist` → `/my-team#targets`.
- Player page "Add to watchlist" → "Add to targets".

**Acceptance**
- Signed-out users see a sign-in prompt on My Team. A real public Sleeper username can connect a league and see the correct roster. Re-sync is idempotent. Tests use `httpx.MockTransport` with recorded-shape fixtures.

---

## Phase 5 — ESPN team sync

- Add `espn-api` and `cryptography` to requirements. New env var `CONNECTION_ENCRYPTION_KEY` (Fernet key) in `.env.example` and compose; the app refuses ESPN connections if it is missing.
- `app/services/platforms/espn.py`: wrap `espn_api.football.League(league_id, year, espn_s2=…, swid=…)`.
  - Public leagues: only `league_id` needed. Private leagues: user pastes `espn_s2` and `SWID` cookies.
  - List teams so the user picks theirs (ESPN has no username lookup); store `team_external_id`.
  - Roster → match by `players.espn_id`; ESPN D/ST entries → map by team to the DST player. Lineup slot → starter/bench/IR.
  - Scoring preset: derive points-per-reception from the league's scoring settings; default to PPR if unclear.
- Store cookies **encrypted only**; never return them from any endpoint or log them. Deleting a connection deletes them. If ESPN returns 401/403 on re-sync, mark the connection "needs re-auth" and show that in the UI.
- API: `POST /connections/espn/teams` `{league_id, espn_s2?, swid?}` → list teams; `POST /connections/espn` `{league_id, team_id, espn_s2?, swid?}`.
- UI: ESPN connect form with a short "How to find espn_s2 and SWID" help panel (browser DevTools → Application → Cookies → espn.com), and a note that cookies give read access to their ESPN account's leagues.

**Acceptance**
- Public ESPN league connects with only a league id. Private-league path works with cookies (manually verified by the owner). Cookies are encrypted at rest (test asserts the DB value is not the plaintext). Tests mock `espn_api`.

---

## Phase 6 — Decision tools

### 6.1 Matchup context (do first — 6.2 uses it)
- Expose `GET /matchups/defense-vs-position?position=WR&scoring=ppr` → 32 teams ranked.
- Show next opponent + "Nth toughest vs {POS}" on player page, compare table, My Team, and start/sit. Color: green = easy (rank 25–32), amber = middle, red = tough (1–8).

### 6.2 Start/sit helper — on My Team
- For the active league's lineup slots (`roster_positions`), for each starter and each eligible bench player compute a simple **score**:
  `score = 0.5 × last3_avg + 0.3 × season_avg + 0.2 × matchup_adjusted_avg`
  where `matchup_adjusted_avg = season_avg × (opponent fpts allowed to position ÷ league average allowed to position)`. Score = 0 if bye or injury status Out/IR.
- Flag "Consider starting X over Y" when an eligible bench player's score beats a starter's by ≥ 10%. Respect FLEX / SUPER_FLEX eligibility.
- Show the components of the score in a tooltip so it's transparent; label it as a guide, not a projection.

### 6.3 Waivers / trending
- Sleeper `GET /v1/players/nfl/trending/add?lookback_hours=24&limit=25` and `/trending/drop`; cache 1 hour server-side.
- `GET /waivers/trending?type=add|drop` → mapped players with count, position, team, last3/season avg, next opponent rank.
- If the user has an active league: fetch all league rosters and mark/hide players **already rostered in their league** ("Available in your league" toggle). For ESPN leagues use the league's rosters from `espn-api`.
- Page `src/app/waivers/page.tsx` with position filter, "Add to targets", and "Compare". Show attribution: "Trending data from Sleeper".

**Acceptance**
- Start/sit never suggests an ineligible position or a player on bye/Out. Waivers hides rostered players when a league is active. Unit tests for the score formula and FLEX eligibility.

---

## Out of scope (for now)
- Yahoo sync (needs an OAuth app and login flow).
- Projections (Sleeper's projection endpoints are undocumented; can revisit).
- Custom per-league scoring beyond PPR / half / standard.
- IDP (individual defensive players).

---

## Cursor prompts (paste one per phase)

> Use these in order. Each assumes `PLAN.md` is in the repo root.

**Phase 0**
```
Read PLAN.md fully, especially "Decisions" and "Ground rules". Implement Phase 0 (remove NBA entirely) exactly as described, including Alembic revision 004_nfl_only with a working downgrade. Do not start Phase 1. When done, run `ruff check .` and `pytest -q` in apps/api and `npm run lint && npm run build` in apps/web, fix any failures, and summarize what you changed and anything you were unsure about.
```

**Phase 1**
```
Read PLAN.md. Implement Phase 1 (current-season data model and sync): migration 005, app/services/season.py, app/services/scoring.py, the rewritten nfl_sync.py with upserts, the API changes in 1.5 and the frontend updates in 1.6. Before writing the sync, run nflreadpy locally to print the actual columns of load_rosters, load_player_stats (week and reg), load_team_stats and load_schedules for the current season, and adapt column names to what exists; if a needed field is missing, stop and tell me. Tests must use fixtures, not the network. Run all checks and report counts from a real `make sync`.
```

**Phase 2**
```
Read PLAN.md. Implement Phase 2 (scheduled sync in Docker): scripts/scheduler.py with APScheduler, a `sync` service in docker/docker-compose.yml, Makefile targets, and the README notes (GitHub Actions only as a documented alternative, not an active workflow). Verify `make up` starts postgres, api and sync, and show me the sync container logs.
```

**Phase 3**
```
Read PLAN.md. Implement Phase 3 (compare up to 4 players): GET /players/compare with validation and bye/dnp/upcoming statuses, default_scoring on /auth/me (return "ppr" for now if Phase 4 isn't done), the generalized TrendChart component reused on the player page, the /compare page with URL state, and the entry points. Use the exact color palette in the plan. Add API tests. Run all checks.
```

**Phase 4**
```
Read PLAN.md. Implement Phase 4 (Sleeper team sync + My Team, sign-in required): migration 006, the Sleeper client, /connections and /me endpoints, rename watchlist to targets (DB + API + UI, with a /watchlist redirect), the My Team page, and daily roster refresh in the scheduler. Mock Sleeper with httpx.MockTransport in tests. Run all checks and tell me how to test it with a real Sleeper username.
```

**Phase 5**
```
Read PLAN.md. Implement Phase 5 (ESPN team sync): espn-api wrapper, encrypted cookie storage with CONNECTION_ENCRYPTION_KEY, the ESPN endpoints and the connect UI with the cookie help panel. Never log or return cookies. Mock espn_api in tests, including a test that the stored value is not plaintext. Run all checks.
```

**Phase 6**
```
Read PLAN.md. Implement Phase 6 in order: 6.1 matchup context, 6.2 start/sit helper on My Team (with FLEX/SUPER_FLEX eligibility and the transparent score tooltip), 6.3 waivers/trending page with "available in your league" filtering and Sleeper attribution. Add unit tests for the score formula and eligibility. Run all checks.
```
