from __future__ import annotations

from datetime import datetime
from typing import Any

from app.config import settings


def record_chat_turn(user_id: str, dataset_id: str, question: str, answer: dict[str, Any]) -> None:
    if not settings.mongodb_url:
        return
    from pymongo import MongoClient

    client = MongoClient(settings.mongodb_url, serverSelectionTimeoutMS=3000)
    try:
        client[settings.mongodb_database]["chat_history"].insert_one({
            "user_id": user_id,
            "dataset_id": dataset_id,
            "question": question,
            "answer": answer,
            "created_at": datetime.utcnow(),
        })
    finally:
        client.close()
