from datetime import datetime

from beanie import Document, Replace, Save, SaveChanges, before_event
from pydantic import Field

from app.utils import utcnow


class TimestampedDocument(Document):
    """Base document: created_at / updated_at maintained automatically."""

    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)

    @before_event(Replace, Save, SaveChanges)
    def _touch(self):
        self.updated_at = utcnow()
