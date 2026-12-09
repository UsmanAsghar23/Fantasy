.PHONY: up down logs api-logs sync test-api test-web lint

COMPOSE = docker compose -f docker/docker-compose.yml

up:
	$(COMPOSE) up -d --build

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f

api-logs:
	$(COMPOSE) logs -f api

sync:
	cd apps/api && .venv/bin/python -m scripts.sync_stats

test-api:
	cd apps/api && DATABASE_URL=postgresql://fantasy:fantasy@localhost:5432/fantasy_test pytest -q

test-web:
	cd apps/web && npm run lint && npm run build

lint:
	cd apps/api && ruff check .
	cd apps/web && npm run lint
