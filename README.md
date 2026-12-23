# Fantasy Analytics

[![CI](https://github.com/UsmanAsghar23/Fantasy/actions/workflows/ci.yml/badge.svg)](https://github.com/UsmanAsghar23/Fantasy/actions/workflows/ci.yml)

NFL fantasy football analytics for weekly start/sit decisions, player comparisons and matchups,
built on [nflverse](https://github.com/nflverse) stats and your own Sleeper or ESPN league.

**Live site:** [fantasy-two-vert.vercel.app](https://fantasy-two-vert.vercel.app)

## Features

- **Players**: every player on a current NFL roster, ranked by this season's PPR points, with
  search, position filters, game logs and injury status.
- **Compare**: up to four players week by week on one chart, across 13 stats (PPR, half PPR,
  standard, targets, yards, touchdowns and more). The URL holds the full state, so comparisons
  are shareable.
- **Matchups**: every defense ranked by fantasy points allowed to each position, shown as an
  easy / middle / tough rating next to each player's upcoming opponent.
- **My Team**: connect a Sleeper or ESPN league (public or private) to see your roster, guide
  scores and start/sit suggestions, plus a watch list of players outside your roster.

### How start/sit works

Each player gets a transparent guide score:

```
0.5 × last-3-game average + 0.3 × season average + 0.2 × matchup-adjusted average
```

My Team suggests "Consider starting X over Y" when an eligible bench player beats a starter by
at least 10% (FLEX and SUPER_FLEX aware). Players on bye, Out or IR score 0.

## Tech stack

| Layer | Technology |
|---|---|
| Web | Next.js 16 (App Router), React 19, Tailwind CSS 4, Recharts |
| API | FastAPI, SQLAlchemy 2, Alembic, Python 3.12 |
| Database | PostgreSQL 16 |
| Data | nflverse via `nflreadpy`, Sleeper API, ESPN API |
| Auth | Google sign-in, exchanged for an API-issued JWT |
| Hosting | Vercel (web), Render (API, Docker), Neon (Postgres), GitHub Actions (CI and daily sync) |

```mermaid
flowchart LR
  Browser --> Web["Next.js on Vercel"]
  Browser --> API["FastAPI on Render"]
  Web -- "prerenders Players page" --> API
  API --> DB[("Postgres on Neon")]
  Sync["Daily sync (GitHub Actions)"] --> DB
  Sync -- "nflverse, Sleeper, ESPN" --> Sources(("Data sources"))
```

## Getting started

**Requirements:** Docker, Node.js 20+, and a Google OAuth client
([setup below](#google-sign-in)).

```bash
# 1. API, database and daily sync scheduler
cp .env.example .env        # fill in JWT_SECRET and the Google values
make up                     # first start loads the current season (takes a few minutes)
make sync-logs              # watch the first sync finish

# 2. Web app
cp apps/web/.env.local.example apps/web/.env.local
cd apps/web && npm install && npm run dev
```

- Web: http://localhost:3000
- API docs (Swagger): http://localhost:8000/docs

### Running the API without Docker

```bash
docker compose -f docker/docker-compose.yml up -d postgres
cd apps/api
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
python -m scripts.sync_stats   # load stats once
```

## Configuration

### API (`.env` locally, Render in production)

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string |
| `JWT_SECRET` | Yes | Signs session tokens; use a long random value |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Yes | Verifies Google sign-in |
| `CORS_ORIGINS` | Yes | Comma-separated web origins allowed to call the API |
| `CONNECTION_ENCRYPTION_KEY` | For ESPN | Encrypts stored ESPN cookies. Never change it once leagues are connected |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | No | AI start/sit assistant (in progress, see [Roadmap](#roadmap)) |
| `JWT_EXPIRE_MINUTES` | No | Session length, default 7 days |

### Web (`apps/web/.env.local` locally, Vercel in production)

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Base URL of the API |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Same client ID as the API |
| `REVALIDATE_SECRET` | Production only: lets the daily sync refresh the prerendered Players page |

### Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an OAuth
   client of type **Web application**.
2. Under **Authorized JavaScript origins**, add `http://localhost:3000` and your production URL.
   Redirect URIs aren't needed.
3. Put the client ID and secret in `.env`, and the client ID in `apps/web/.env.local`.

## Data and sync

Stats come from nflverse, which updates overnight. A sync covers the current and previous season
and:

- loads current NFL rosters (QB, RB, WR, TE, K, plus one DST per team) and matches players to
  Sleeper and ESPN IDs; players who leave a roster are marked inactive, never deleted
- upserts schedules, weekly game logs and season totals, with standard, half-PPR and PPR points
- recomputes defense-vs-position rankings
- with `--connections`, refreshes every connected Sleeper and ESPN roster

Every write is an upsert, so re-running a sync is always safe.

| Where | How it runs |
|---|---|
| Local | The `sync` Docker service runs daily at 6:00 AM Eastern, and on startup if the season has no data |
| Production | [`nightly-sync.yml`](.github/workflows/nightly-sync.yml) runs twice daily, then refreshes the Players page. Start it manually from the Actions tab at any time |

```bash
make sync         # run once inside Docker
make sync-local   # run once with the local virtualenv
cd apps/api && python -m scripts.sync_stats --season 2025   # specific season, for debugging
```

## Testing

CI runs on every push and pull request to `main`: Ruff and pytest for the API (against a real
Postgres), ESLint and a production build for the web app, and a Docker image build.

```bash
docker exec -it fantasy-postgres psql -U fantasy -c "CREATE DATABASE fantasy_test;"  # once
make test-api
make test-web
make lint
```

## Deployment

| Piece | Setup |
|---|---|
| **Web (Vercel)** | Import the repo with root directory `apps/web` and set the web variables above |
| **API (Render)** | [`render.yaml`](render.yaml) builds `apps/api/Dockerfile`; migrations run on every start. Set the API variables in the Render dashboard |
| **Database (Neon)** | Any hosted Postgres works. Use its connection string as `DATABASE_URL` |
| **Daily sync** | Add repository secrets `PROD_DATABASE_URL`, `CONNECTION_ENCRYPTION_KEY` and `REVALIDATE_SECRET` (same values as on Render and Vercel) |
| **Keep-alive** | Render's free plan sleeps after about 15 idle minutes. An uptime monitor (for example UptimeRobot) requesting `/health` every 5 minutes keeps it awake |

Never commit secrets: set them in the Vercel, Render and GitHub dashboards.

## Project structure

```
Fantasy/
├── apps/
│   ├── api/
│   │   ├── app/          # FastAPI routers, services, models, schemas
│   │   ├── alembic/      # database migrations
│   │   ├── scripts/      # sync CLI and scheduler
│   │   └── tests/
│   └── web/
│       └── src/          # Next.js pages, components, API client
├── docker/               # docker-compose: postgres, api, sync
├── .github/workflows/    # CI and nightly sync
├── render.yaml
└── Makefile
```

## API reference

Interactive docs are served at `/docs` on any running API.

| Method | Path | Auth |
|---|---|---|
| GET | `/players?q=&position=&page=&page_size=` | – |
| GET | `/players/{id}` · `/players/{id}/analytics` | – |
| GET | `/players/compare?ids=a,b,c,d&metric=&season=&last_n=` | – |
| GET | `/matchups/defense-vs-position?position=&scoring=` | – |
| POST | `/auth/sync` (Google ID token → JWT) | – |
| GET | `/auth/me` | Bearer |
| GET · POST · DELETE | `/connections`, `/connections/sleeper`, `/connections/espn`, `/connections/{id}/sync` | Bearer |
| GET | `/me/team` | Bearer |
| GET · POST · DELETE | `/me/targets/{player_id}` | Bearer |
| PUT · DELETE | `/me/ai-key` (in progress) | Bearer |
| POST | `/ai/chat` (in progress; streams server-sent events) | Bearer |

## Roadmap

### Features

- [ ] **AI start/sit assistant**: chat about lineup decisions with answers grounded in your
      synced roster (Google Gemini). The chat drawer and API endpoint are scaffolded but not
      finished
- [ ] **Yahoo leagues**: needs a Yahoo OAuth app and sign-in flow (Sleeper and ESPN are done)
- [ ] **Weekly projections**: projected points alongside actual stats, feeding the start/sit score
- [ ] **Custom league scoring**: use each league's exact scoring rules instead of the nearest
      preset (PPR, half PPR or standard)
- [ ] **IDP support**: individual defensive players (currently reported as unmatched on sync)
- [ ] **Sortable tables**: sort the Players and Compare tables by any column
- [ ] **Shareable Players filters**: keep search, position and page in the URL, like Compare does

### Cleanup and quality

- [ ] Remove the unused waivers API (router, service, schema and tests); the web page is gone
- [ ] Rename `middleware.ts` to `proxy.ts` (Next.js 16 deprecation)
- [ ] Update GitHub Actions (`actions/checkout`, `actions/setup-python`) to releases built for
      Node 24
- [ ] Add front-end tests (component tests and an end-to-end smoke test of the main pages)

## Credits

Stats from [nflverse](https://github.com/nflverse); player data and league rosters from
[Sleeper](https://sleeper.com) and ESPN. Not affiliated with the NFL, Sleeper or ESPN.

© 2026 Usman Asghar. All rights reserved.
