from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.routers import ai, auth, connections, matchups, me, players, waivers

app = FastAPI(
    title="Fantasy Analytics API",
    version="0.1.0",
    description="NFL fantasy football analytics API",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(players.router)
app.include_router(connections.router)
app.include_router(me.router)
app.include_router(matchups.router)
app.include_router(waivers.router)
app.include_router(ai.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/")
def root() -> dict[str, str | bool]:
    return {
        "service": "fantasy-analytics-api",
        "docs": "/docs",
        "health": "/health",
        "database_url_configured": bool(settings.database_url),
    }
