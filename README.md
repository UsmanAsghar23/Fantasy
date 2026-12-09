# Fantasy Football Analytics

NFL fantasy football analytics platform, using nflverse data.

| Layer | Stack |
|-------|--------|
| Frontend | Next.js 16, React, Tailwind |
| Backend | FastAPI, SQLAlchemy, Alembic |
| Database | PostgreSQL 16 |
| Auth | Google OAuth → API JWT |
| Deploy | Vercel (web), Docker (API), Neon/RDS (DB) |

## Quick start (Docker)

```bash
cp .env.example .env
# Edit JWT_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
# For ESPN private leagues: set CONNECTION_ENCRYPTION_KEY (Fernet; see .env.example)

make up          # postgres + api + sync (the first start loads the current season)
# API: http://localhost:8000/docs
# DB: localhost:5432
make sync-logs   # watch the first sync finish

cp apps/web/.env.local.example apps/web/.env.local
# Set NEXT_PUBLIC_GOOGLE_CLIENT_ID and NEXT_PUBLIC_API_URL=http://localhost:8000
cd apps/web && npm install && npm run dev
# Web: http://localhost:3000
```

## Project layout

```
Fantasy/
├── apps/
│   ├── api/                 # FastAPI + Alembic + ETL scripts
│   └── web/                 # Next.js
├── docker/
│   └── docker-compose.yml   # postgres + api + sync (daily scheduler)
├── .github/workflows/ci.yml
├── Makefile
└── README.md
```

## API endpoints

| Method | Path | Auth |
|--------|------|------|
| GET | `/health` | No |
| GET | `/players?q=&position=&include_inactive=` | No |
| GET | `/players/compare?ids=a,b[,c,d]&metric=&season=&last_n=` | No |
| GET | `/players/{id}` | No |
| GET | `/players/{id}/analytics?metric=fpts_ppr` | No |
| POST | `/auth/sync` | No |
| GET | `/auth/me` (includes `default_scoring`) | Bearer |
| GET | `/connections` | Bearer |
| POST | `/connections/sleeper/lookup` | Bearer |
| POST | `/connections/sleeper` | Bearer |
| POST | `/connections/{id}/sync` · `/activate` · `DELETE /connections/{id}` | Bearer |
| GET | `/me/team` | Bearer |
| GET/POST/DELETE | `/me/targets/{player_id}` | Bearer |

### Compare players

`GET /players/compare` takes 1–4 comma-separated player ids (anything else is a 400; an unknown
id is a 404 naming it). `metric` is one of `fpts_ppr` (default), `fpts_half`, `fpts_std`,
`targets`, `receptions`, `receiving_yards`, `carries`, `rushing_yards`, `passing_yards`,
`passing_tds`, `rushing_tds`, `receiving_tds`, `fg_made`. `season` defaults to the current season;
`last_n` keeps only the last N completed weeks.

Each player gets one point per regular-season week with a `status`:

- `played`: has a game log (`value` is null if the stat doesn't apply, e.g. receptions for a DST);
- `bye`: their team has no game that week;
- `dnp`: their team played, but they have no log;
- `upcoming`: the game hasn't been played yet.

Plus `season_avg` and `last3_avg` (per played game), position rank for the metric, bye week,
injury status, and the next opponent with its rank vs the player's position. Statuses use the
player's current team, so a mid-season trade can show the old team's weeks as `dnp`.

In the web app, `/compare?ids=a,b,c&metric=fpts_half&season=2025&last_n=5` keeps all state in the
URL, so links are shareable. Players can be added from the search box (max 4), the "Compare"
button on a player page, or the checkboxes on the players list. The metric defaults to the
signed-in user's `default_scoring` (from their active connected league, otherwise `ppr`).

### My Team (Sleeper + ESPN)

Signed-in users can connect a league on `/my-team`:

- **Sleeper** — look up a public username, pick a league, sync roster by `players.sleeper_id`.
- **ESPN** — enter a league id (and `espn_s2` / `SWID` cookies for private leagues), pick your
  team, sync by `players.espn_id` (D/ST by team abbreviation). Cookies are Fernet-encrypted at
  rest with `CONNECTION_ENCRYPTION_KEY` and never returned by the API. If ESPN rejects cookies on
  re-sync, the connection is marked `needs_reauth` and My Team prompts for fresh cookies.

Unmatched ids (IDP, etc.) are reported, not fatal. `/auth/me` returns the active league's scoring
as `default_scoring`. Re-sync from the page or via the daily Docker scheduler (after the nflverse
sync). Former watchlist rows live in `user_targets` under Targets on My Team; `/watchlist`
redirects there.

### Decision tools

- **Matchups** — `GET /matchups/defense-vs-position?position=WR&scoring=ppr` ranks all 32 defenses.
  Next-opponent rank is colored on player pages, compare, My Team, and waivers (red = tough 1–8,
  amber = middle, green = easy 25–32).
- **Start/sit** — My Team shows a transparent guide score
  (`0.5×last3 + 0.3×season + 0.2×matchup-adjusted`) and “Consider starting X over Y” when an
  eligible bench player beats a starter by ≥ 10% (FLEX / SUPER_FLEX aware). Bye and Out/IR score 0.
- **Waivers** — `/waivers` lists Sleeper trending adds/drops (cached 1 hour). With an active
  league, “Available in your league” hides players already rostered (Sleeper league rosters or
  ESPN full-league rosters). Attribution: “Trending data from Sleeper”.

## Local development (without Docker API)

```bash
docker compose -f docker/docker-compose.yml up -d postgres

cd apps/api && source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

## ETL

```bash
make sync         # run once now, inside the sync container
make sync-logs    # follow the scheduler's logs
make sync-local   # run once with the local venv instead of Docker
# or: cd apps/api && python -m scripts.sync_stats [--season 2025]   # override for debugging
```

### Scheduled sync

`make up` starts a `sync` service (`python -m scripts.scheduler`) built from the API image. It:

- runs the sync every day at **6:00 AM America/New_York**;
- runs once at startup if the database has no game logs for the current season yet;
- logs start, finish, counts and the next scheduled run time. A failed run is logged and the
  scheduler keeps going.

`sync` waits for the API container to be healthy, so migrations (`alembic upgrade head`, run by
the API entrypoint) are always applied first. The Sleeper player cache lives in the `sync_cache`
volume, so restarts and `make sync` still fetch it at most once a day. The service runs the code
baked into the image: after changing sync code, run `make up` again to rebuild it.

Before the current season has any games, the startup check stays true, so each container restart
re-runs the sync. That's harmless, because the sync is idempotent.

#### Alternative: GitHub Actions cron

Only use this if the database is reachable from the public internet (hosted Postgres such as
Neon or RDS). It can't reach a database that only lives in local Docker. Add `DATABASE_URL` as a
repository secret, then save this as `.github/workflows/sync.yml` (not included in the repo):

```yaml
name: NFL sync
on:
  schedule:
    - cron: "0 11 * * *"   # 6:00 AM EST / 7:00 AM EDT (cron is UTC)
  workflow_dispatch:
jobs:
  sync:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: apps/api
    env:
      DATABASE_URL: ${{ secrets.DATABASE_URL }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: pip
          cache-dependency-path: apps/api/requirements.txt
      - run: pip install -r requirements.txt
      - run: alembic upgrade head
      - run: python -m scripts.sync_stats
```

### What a sync does

The sync covers the current season and last season. The current season comes from
Sleeper's `/v1/state/nfl` (falling back to: September or later → this year, otherwise last year).
Each run:

- Loads players from nflverse **current-season rosters** (each team's latest roster week) at
  QB/RB/WR/TE/K, plus one **DST** per team. Cut and retired players are skipped; anyone no longer
  on a roster is marked `is_active = false` (never deleted).
- Fills missing Sleeper ids and injury status from Sleeper's player list, cached in
  `apps/api/.cache/` and fetched at most once per day.
- Upserts the schedule (`games`, used for bye weeks and next opponent), weekly game logs and
  season stats. Every log and season row gets `fpts_std`, `fpts_half` and `fpts_ppr`
  (kickers and DST use standard scoring, see `app/services/scoring.py`).
- Recomputes `defense_vs_position`: fantasy points each defense allows per game to each position,
  ranked 1 = fewest allowed.

Re-running is safe: everything is an upsert, so counts stay the same and nothing duplicates.

## Auth setup

1. [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → OAuth **Web client**
2. Authorized JavaScript origins: `http://localhost:3000` (add production URL later)
3. Copy credentials to root `.env` and `apps/web/.env.local`

## Upload 7 — Deploy and CI

### CI (GitHub Actions)

On push/PR to `main`:

- **API:** Ruff lint, pytest (Postgres service), migration check
- **Web:** ESLint, `next build`
- **Docker:** API image build

Run locally:

```bash
# Create test DB once
docker exec -it fantasy-postgres psql -U fantasy -c "CREATE DATABASE fantasy_test;"

make test-api   # or: cd apps/api && pytest
make test-web
make lint
```

### Deploy frontend (Vercel)

1. Import repo; set **Root Directory** to `apps/web`
2. Environment variables:

| Variable | Example |
|----------|---------|
| `NEXT_PUBLIC_API_URL` | `https://api.yourdomain.com` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | `....apps.googleusercontent.com` |

3. Add production URL to Google OAuth authorized origins

### Deploy API (Docker)

Build and run anywhere (Railway, Fly.io, ECS, etc.):

```bash
docker build -t fantasy-api apps/api
docker run -p 8000:8000 \
  -e DATABASE_URL=postgresql://user:pass@host:5432/fantasy \
  -e JWT_SECRET=... \
  -e GOOGLE_CLIENT_ID=... \
  -e GOOGLE_CLIENT_SECRET=... \
  -e CORS_ORIGINS=https://your-app.vercel.app \
  fantasy-api
```

Or use `docker compose -f docker/docker-compose.yml up -d` with production `.env`.

### Database (production)

Use managed Postgres ([Neon](https://neon.tech), AWS RDS, etc.). Set `DATABASE_URL` on the API. Run migrations once:

```bash
cd apps/api && alembic upgrade head
```

Fresh stats come from the `sync` service in docker compose, or from the GitHub Actions cron
alternative under [Scheduled sync](#scheduled-sync).

### Production checklist

- [ ] Strong `JWT_SECRET` (not the dev default)
- [ ] `CONNECTION_ENCRYPTION_KEY` set if ESPN connections are enabled
- [ ] `CORS_ORIGINS` set to your Vercel URL only
- [ ] Google OAuth origins + redirect URIs include production domains
- [ ] `DATABASE_URL` uses SSL in production
- [ ] ETL cron for fresh stats
- [ ] Secrets in platform env (Vercel/Railway), never committed

## Feature roadmap (all uploads complete)

| Upload | Feature |
|--------|---------|
| 1 | Monorepo scaffold |
| 2 | Database schema |
| 3 | ETL + player API |
| 4 | Auth + Sleeper My Team |
| 5 | Web UI |
| 6 | Analytics + charts |
| 7 | CI + Docker + deploy docs |
