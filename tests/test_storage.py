import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import sqlcipher3

from backend import storage


class StorageTest(unittest.TestCase):
    def test_conversion_and_wrong_key(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        path, key = root / "legacy.sqlite", root / "key"
        self.enterContext(patch.dict("os.environ", APP_DATABASE_KEY=str(key)))
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("CREATE TABLE sample(id INTEGER PRIMARY KEY AUTOINCREMENT, value BLOB)")
            db.execute("INSERT INTO sample VALUES(42, ?)", (b"synthetic fixture",))
            db.execute("PRAGMA user_version=3")
        original = path.read_bytes()
        with self.assertRaises(FileNotFoundError):
            storage.prepare(path)
        self.assertEqual(original, path.read_bytes())
        key.write_bytes(b"a" * 32)
        storage.prepare(path)
        storage.prepare(path)
        sealed = path.read_bytes()
        self.assertNotIn(b"synthetic fixture", sealed)
        with closing(sqlite3.connect(path)) as db, self.assertRaises(sqlite3.DatabaseError):
            db.execute("SELECT * FROM sample")
        with closing(storage.connect(path)) as db:
            self.assertEqual(
                db.execute("SELECT * FROM sample").fetchall(), [(42, b"synthetic fixture")]
            )
            self.assertEqual(db.execute("PRAGMA user_version").fetchone(), (3,))
        key.write_bytes(b"b" * 32)
        with self.assertRaises(sqlcipher3.DatabaseError):
            storage.prepare(path)
        self.assertEqual(sealed, path.read_bytes())
