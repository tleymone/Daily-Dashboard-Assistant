import sqlite3
from contextlib import closing, contextmanager
from datetime import UTC, datetime
from pathlib import Path
from secrets import compare_digest
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Request, Response
from pydantic import BaseModel, StringConstraints

from .settings import Settings

router = APIRouter(prefix="/api/notes")
DATABASE = Path("data/notes.sqlite3")
Key = Annotated[str, Header(alias="X-Notes-Key")]


class Message(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class Note(Message):
    id: int
    created_at: datetime


@contextmanager
def database(request: Request, key: str):
    settings: Settings = request.app.state.settings
    if not settings.notes_enabled:
        raise HTTPException(503, "Notes are disabled")
    expected = settings.notes_write_key if request.method == "POST" else settings.notes_display_key
    if not compare_digest(key.encode(), expected.encode()):
        raise HTTPException(403, "Invalid notes key")
    DATABASE.parent.mkdir(exist_ok=True)
    with closing(sqlite3.connect(DATABASE)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute(
            "CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT,"
            " text TEXT NOT NULL, created_at TEXT NOT NULL)"
        )
        yield db


@router.get("")
def list_notes(request: Request, response: Response, key: Key = "") -> list[Note]:
    response.headers["Cache-Control"] = "no-store"
    with database(request, key) as db:
        return [Note(**row) for row in db.execute("SELECT * FROM notes ORDER BY id DESC")]


@router.post("", status_code=201)
def add_note(request: Request, message: Message, key: Key = "") -> Note:
    with database(request, key) as db:
        row = db.execute(
            "INSERT INTO notes (text, created_at) VALUES (?, ?) RETURNING *",
            (message.text, datetime.now(UTC).isoformat()),
        ).fetchone()
        return Note(**row)


@router.delete("/{note_id}", status_code=204)
def delete_note(request: Request, note_id: int, key: Key = "") -> None:
    with database(request, key) as db:
        db.execute("DELETE FROM notes WHERE id = ?", (note_id,))
