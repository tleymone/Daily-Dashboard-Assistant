"""Device approvals and short-lived sessions. Run as a module for operator access."""

import argparse
import base64
import hashlib
import re
import secrets
import time
from contextlib import closing, contextmanager
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, utils

from . import storage

LIFETIME = 8 * 3600
DATABASE = Path("data/devices.sqlite")


@contextmanager
def database():
    DATABASE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(storage.connect(DATABASE)) as db, db:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE")
        db.execute("CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY,label TEXT NOT NULL)")
        db.execute("""CREATE TABLE IF NOT EXISTS grants(
            digest BLOB PRIMARY KEY, device TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
            purpose TEXT NOT NULL, expires REAL NOT NULL)""")
        db.execute("DELETE FROM grants WHERE expires<=?", (time.time(),))
        yield db


def public_key(encoded):
    raw = base64.b64decode(encoded, validate=True)
    if len(raw) != 65 or raw[0] != 4:
        raise ValueError
    identity = hashlib.sha256(raw).hexdigest()[:24]
    return identity, ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)


def digest(value):
    return hashlib.sha256(value.encode()).digest()


def issue(db, device, purpose, lifetime):
    value = secrets.token_urlsafe(32)
    db.execute(
        "INSERT INTO grants VALUES(?,?,?,?)",
        (digest(value), device, purpose, time.time() + lifetime),
    )
    return value


def challenge(encoded):
    device, _ = public_key(encoded)
    with database() as db:
        if not db.execute("SELECT 1 FROM profiles WHERE id=?", (device,)).fetchone():
            return {"unpaired": device}, 403
        return {"nonce": issue(db, device, "login", 60)}, 200


def login(headers):
    try:
        device, key = public_key(headers.get("X-Device", ""))
        nonce = headers.get("X-Nonce", "")
        signature = base64.b64decode(headers.get("X-Signature", ""), validate=True)
        if len(signature) != 64:
            return None
        der = utils.encode_dss_signature(
            int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:], "big")
        )
        key.verify(der, nonce.encode(), ec.ECDSA(hashes.SHA256()))
    except (ValueError, InvalidSignature):
        return None
    with database() as db:
        if db.execute(
            "DELETE FROM grants WHERE digest=? AND device=? AND purpose='login'",
            (digest(nonce), device),
        ).rowcount:
            return issue(db, device, "session", LIFETIME)
    return None


def authenticated(token):
    if not token:
        return False
    with database() as db:
        return bool(
            db.execute(
                "SELECT 1 FROM grants WHERE digest=? AND purpose='session'", (digest(token),)
            ).fetchone()
        )


def logout(token):
    with database() as db:
        db.execute("DELETE FROM grants WHERE digest=? AND purpose='session'", (digest(token),))


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list")
    pair = commands.add_parser("pair")
    pair.add_argument("id")
    pair.add_argument("label", nargs="?", default="")
    commands.add_parser("revoke").add_argument("id")
    args = parser.parse_args()
    with database() as db:
        if args.command == "list":
            for identity, label in db.execute("SELECT id,label FROM profiles"):
                print(identity, label)
        elif not re.fullmatch("[0-9a-f]{24}", args.id):
            parser.error("Expected a 24-character device ID")
        elif args.command == "pair":
            if len(args.label) > 60 or not args.label.isprintable():
                parser.error("Invalid label")
            db.execute("INSERT OR IGNORE INTO profiles VALUES(?,?)", (args.id, args.label))
        elif not db.execute("DELETE FROM profiles WHERE id=?", (args.id,)).rowcount:
            parser.error("Unknown device")


if __name__ == "__main__":
    main()
