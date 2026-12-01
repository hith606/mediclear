import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError, ServerSelectionTimeoutError

from app.core.config import settings
from app.core.database import connect_to_mongo, close_mongo_connection
from app.core.logging_config import setup_logging
from app.routes import auth, medicine, tracking, ai_engine, opencv_verification, consumer, regulatory, realtime

setup_logging()
logger = logging.getLogger("mediclear.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_to_mongo()
    logger.info("Application starting up...")
    yield
    await close_mongo_connection()
    logger.info("Application shutting down...")


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Enterprise API system for pharmaceutical tracking, batch QR serialization, AI-powered counterfeit detection, and image analysis.",
    version="1.0.0",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan,
)

allowed_origins = list(
    {
        settings.FRONTEND_URL.rstrip("/"),
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    }
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ServerSelectionTimeoutError)
@app.exception_handler(PyMongoError)
async def mongo_exception_handler(request: Request, exc: PyMongoError):
    logger.error(f"Database error on {request.url.path}: {exc}")
    return JSONResponse(
        status_code=503,
        content={
            "detail": (
                "Database unavailable: Could not connect to MongoDB. "
                "Start local MongoDB or set your MongoDB Atlas URI in backend/.env (MONGODB_URL) and restart the backend."
            )
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception(f"Unhandled error on {request.url.path}: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {str(exc)}"},
    )


app.include_router(auth.router, prefix=f"{settings.API_V1_STR}/auth", tags=["User Authentication & Role Management"])
app.include_router(medicine.router, prefix=f"{settings.API_V1_STR}/medicine", tags=["Batch Registration & QR Generation"])
app.include_router(tracking.router, prefix=f"{settings.API_V1_STR}/tracking", tags=["Supply Chain Tracking"])
app.include_router(ai_engine.router, prefix=f"{settings.API_V1_STR}/ai", tags=["AI Counterfeit Detection Engine"])
app.include_router(opencv_verification.router, prefix=f"{settings.API_V1_STR}/opencv", tags=["OpenCV Packaging Verification"])
app.include_router(consumer.router, prefix=f"{settings.API_V1_STR}/consumer", tags=["Consumer Portal"])
app.include_router(regulatory.router, prefix=f"{settings.API_V1_STR}/regulatory", tags=["Regulatory recall & monitoring Dashboard"])
app.include_router(realtime.router, prefix=f"{settings.API_V1_STR}/realtime", tags=["Real-Time WebSocket Events"])


@app.get("/")
async def root():
    return {
        "status": "online",
        "service": settings.PROJECT_NAME,
        "docs_url": f"{settings.API_V1_STR}/docs",
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
