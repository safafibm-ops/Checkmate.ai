import sys
import asyncio
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
    try:
        from uvicorn.loops import asyncio as uvicorn_asyncio
        uvicorn_asyncio.setup = lambda: None
    except ImportError:
        pass

from database import init_db
from routers import auth, scan, projects, test_runs


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(
    title="Checkmate.ai API",
    description="Autonomous AI-powered QA testing platform",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "https://checkmate.ai"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(scan.router)
app.include_router(projects.router)
app.include_router(test_runs.router)


@app.get("/")
async def root():
    return {"status": "ok", "service": "Checkmate.ai API v1.0"}


@app.get("/health")
async def health():
    return {"status": "healthy"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)