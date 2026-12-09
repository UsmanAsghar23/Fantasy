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

make up
# API: http://localhost:8000/docs
# DB: localhost:5432

cd apps/api && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m scripts.sync_stats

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
│   └── docker-compose.yml   # postgres + api
├── .github/workflows/ci.yml
├── Makefile
└── README.md
```

## API endpoints

| Method | Path | Auth |
|--------|------|------|
| GET | `/health` | No |
| GET | `/players?q=&position=&include_inactive=` | No |
| GET | `/players/{id}` | No |
| GET | `/players/{id}/analytics?metric=fpts_ppr` | No |
| POST | `/auth/sync` | No |
| GET | `/auth/me` | Bearer |
| GET | `/watchlist` | Bearer |
| POST | `/watchlist/{player_id}` | Bearer |
| DELETE | `/watchlist/{player_id}` | Bearer |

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
make sync
# or: cd apps/api && python -m scripts.sync_stats [--season 2025]   # override for debugging
```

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

Schedule ETL via cron, GitHub Actions `workflow_dispatch`, or a worker:

```bash
python -m scripts.sync_stats
```

### Production checklist

- [ ] Strong `JWT_SECRET` (not the dev default)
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
| 4 | Auth + watchlist API |
| 5 | Web UI |
| 6 | Analytics + charts |
| 7 | CI + Docker + deploy docs |
