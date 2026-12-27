import logging

from beanie import init_beanie
from motor.motor_asyncio import AsyncIOMotorClient

from app.config import get_settings
from app.models import DOCUMENT_MODELS

log = logging.getLogger("tiny_treasures.db")

_client: AsyncIOMotorClient | None = None


async def init_db(client=None):
    """Connect to MongoDB and create all collections/indexes declared on the models.
    A pre-built client can be injected (used by the test-suite)."""
    global _client
    s = get_settings()
    _client = client or AsyncIOMotorClient(s.mongodb_uri, serverSelectionTimeoutMS=8000, tz_aware=True)
    await init_beanie(database=_client[s.mongodb_db], document_models=DOCUMENT_MODELS)
    log.info("MongoDB ready (db=%s)", s.mongodb_db)
    return _client


async def close_db():
    global _client
    if _client is not None:
        _client.close()
        _client = None
