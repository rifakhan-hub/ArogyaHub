from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.models import Message
from app.schemas.common import as_utc, blank_to_none


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)

    @field_validator("body", mode="before")
    @classmethod
    def strip(cls, value):
        return blank_to_none(value)


class MessageOut(BaseModel):
    id: str
    sender: Literal["patient", "doctor"]
    body: str
    created_at: datetime
    read: bool

    @field_validator("created_at")
    @classmethod
    def utc(cls, value):
        return as_utc(value)

    @classmethod
    def build(cls, message: Message) -> "MessageOut":
        return cls(
            id=str(message.id),
            sender=message.sender,
            body=message.body,
            created_at=message.created_at,
            read=message.read_at is not None,
        )


class ContactOut(BaseModel):
    id: str
    name: str
    detail: str | None
    last_message: str | None
    last_sender: Literal["patient", "doctor"] | None
    last_at: datetime | None
    unread: int
    attended: bool
    last_visit: datetime

    @field_validator("last_at", "last_visit")
    @classmethod
    def utc(cls, value):
        return as_utc(value)
