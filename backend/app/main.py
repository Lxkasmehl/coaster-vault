from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from app.config import settings
from app.database import run_migrations
from app.services.embeddings import embedding_index, blob_to_embedding
from app.services.scheduler import start_scheduler, stop_scheduler
from app.routers import auth, breweries, coasters, scan, import_, activity, backup


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Run DB migrations
    await run_migrations()

    # Pre-load ML models (importing triggers lazy init on first call)
    # Actually load them explicitly so the first scan isn't slow
    from app.services.embeddings import get_model
    from app.services.ocr import get_reader
    get_model()
    get_reader()

    # Load all embeddings into memory
    import aiosqlite
    db_path = settings.database_url.replace("sqlite+aiosqlite:///", "")
    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT coaster_id, side, embedding FROM coaster_embeddings"
        ) as cur:
            rows = await cur.fetchall()
    embedding_index.load([(r["coaster_id"], r["side"], r["embedding"]) for r in rows])

    # Ensure image dir exists
    settings.image_dir.mkdir(parents=True, exist_ok=True)

    start_scheduler()

    yield

    stop_scheduler()


app = FastAPI(title="Coaster Vault", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api")
app.include_router(breweries.router, prefix="/api")
app.include_router(coasters.router, prefix="/api")
app.include_router(scan.router, prefix="/api")
app.include_router(import_.router, prefix="/api")
app.include_router(activity.router, prefix="/api")
app.include_router(backup.router, prefix="/api")


@app.get("/api/health")
async def health():
    return {"status": "ok"}


# Serve frontend static files (in production, nginx handles this)
frontend_dist = Path(__file__).parent.parent / "static"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="static")
