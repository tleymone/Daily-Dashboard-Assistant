"""SQLCipher storage. Run conversion before starting the single application process."""

import os
import sys
from contextlib import closing
from pathlib import Path
from tempfile import NamedTemporaryFile

import sqlcipher3


def key_literal():
    raw = Path(os.getenv("APP_DATABASE_KEY", "private/database.key")).read_bytes()
    if len(raw) != 32:
        raise ValueError("Expected a 32-byte database key")
    return f"\"x'{raw.hex()}'\""


def connect(path):
    key = key_literal()
    db = sqlcipher3.connect(str(path))
    try:
        if not db.execute("PRAGMA cipher_version").fetchone():
            raise RuntimeError("SQLCipher unavailable")
        db.execute(f"PRAGMA key = {key}")
        db.execute("PRAGMA temp_store = MEMORY")
        db.execute("SELECT count(*) FROM sqlite_master")
        return db
    except Exception:
        db.close()
        raise


def verify(db):
    if (
        db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]
        or db.execute("PRAGMA foreign_key_check").fetchone()
    ):
        raise RuntimeError("Database integrity check failed")


def prepare(path):
    """Offline only. Never replace an unreadable encrypted file."""
    key = key_literal()
    if not path.exists():
        return
    with path.open("rb") as source:
        plain = source.read(16) == b"SQLite format 3\0"
    if not plain:
        with closing(connect(path)) as db:
            verify(db)
        return
    with NamedTemporaryFile(dir=path.parent, delete=False) as target:
        tmp = Path(target.name)
    try:
        with closing(sqlcipher3.connect(str(path))) as db:
            db.execute("PRAGMA temp_store = MEMORY")
            if db.execute("PRAGMA journal_mode").fetchone() != ("delete",):
                raise RuntimeError("Expected DELETE journal mode")
            verify(db)
            version = db.execute("PRAGMA user_version").fetchone()[0]
            db.execute(f"ATTACH DATABASE ? AS sealed KEY {key}", (str(tmp),))
            db.execute("BEGIN EXCLUSIVE")
            db.execute("SELECT sqlcipher_export('sealed')").fetchone()
            db.execute(f"PRAGMA sealed.user_version={version}")
            for (name,) in db.execute("SELECT name FROM main.sqlite_master WHERE type='table'"):
                table = '"' + name.replace('"', '""') + '"'
                for left, right in (("main", "sealed"), ("sealed", "main")):
                    if db.execute(
                        f"SELECT * FROM {left}.{table} EXCEPT SELECT * FROM {right}.{table} LIMIT 1"
                    ).fetchone():
                        raise RuntimeError("Database conversion mismatch")
            db.commit()
        with closing(connect(tmp)) as copy:
            verify(copy)
            if copy.execute("PRAGMA cipher_integrity_check").fetchall():
                raise RuntimeError("SQLCipher integrity check failed")
        os.replace(tmp, path)
        fd = os.open(path.parent, os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    finally:
        tmp.unlink(missing_ok=True)


if __name__ == "__main__":
    os.umask(0o077)
    for file in [Path("data/notes.sqlite3"), Path("data/devices.sqlite")]:
        prepare(file)
    if sys.argv[1:]:
        os.execvp(sys.argv[1], sys.argv[1:])
