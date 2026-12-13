import asyncio
import logging
from motor.motor_asyncio import AsyncIOMotorClient
from app.core.config import settings

logger = logging.getLogger("medicare")

class Database:
    client: AsyncIOMotorClient = None
    db = None
    _index_task: asyncio.Task = None

db_instance = Database()

async def _ensure_indexes():
    """Create MongoDB indexes concurrently in the background so Render cold starts don't block."""
    if db_instance.db is None:
        return
    try:
        db = db_instance.db
        await asyncio.gather(
            db.users.create_index("username", unique=True),
            db.users.create_index("email", unique=True),
            db.users.create_index([("status", 1), ("role", 1)]),
            db.medicines.create_index("sku", unique=True),
            db.batches.create_index("batch_number", unique=True),
            db.batches.create_index([("manufacturer_id", 1), ("status", 1)]),
            db.shipments.create_index("shipment_id", unique=True),
            db.shipments.create_index([("sender_id", 1), ("updated_at", -1)]),
            db.shipments.create_index([("receiver_id", 1), ("updated_at", -1)]),
            db.scans.create_index("serial_number"),
            db.scans.create_index("is_anomaly"),
            db.activity_logs.create_index([("username", 1), ("timestamp", -1)]),
            db.counterfeit_reports.create_index([("created_at", -1)]),
        )
        logger.info("MongoDB indexes verified concurrently.")
    except Exception as e:
        logger.warning(f"Background MongoDB index check failed: {e}")

async def connect_to_mongo():
    logger.info("Connecting to MongoDB...")
    try:
        # Configure connection pooling, zlib wire compression & lean minPoolSize for Render
        db_instance.client = AsyncIOMotorClient(
            settings.MONGODB_URL,
            connectTimeoutMS=3000,
            serverSelectionTimeoutMS=3000,
            maxPoolSize=50,
            minPoolSize=1,
            maxIdleTimeMS=45000,
            compressors="zlib",
        )
        db_instance.db = db_instance.client[settings.DATABASE_NAME]
        db_instance._index_task = asyncio.create_task(_ensure_indexes())
        logger.info("MongoDB client initialized.")
    except Exception as e:
        logger.warning(f"Could not connect to MongoDB: {e}")
        logger.warning("The application is starting up in offline mode. Database calls will fail until MongoDB is connected/started.")

async def close_mongo_connection():
    if db_instance._index_task and not db_instance._index_task.done():
        db_instance._index_task.cancel()
    if db_instance.client:
        logger.info("Closing MongoDB connection...")
        db_instance.client.close()
        logger.info("MongoDB connection closed.")

def get_database():
    return db_instance.db
