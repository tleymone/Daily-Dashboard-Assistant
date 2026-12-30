import base64
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils
from fastapi.testclient import TestClient

from backend import devices
from backend.main import app


class Approval(unittest.TestCase):
    def test_device_session(self):
        key_file = Path(self.enterContext(tempfile.TemporaryDirectory())) / "key"
        key_file.write_bytes(b"a" * 32)
        self.enterContext(patch.dict("os.environ", APP_DATABASE_KEY=str(key_file)))
        key = ec.generate_private_key(ec.SECP256R1())
        raw = key.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
        headers = {"X-Device": base64.b64encode(raw).decode(), "Origin": "https://dashboard"}
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.object(devices, "DATABASE", Path(folder) / "devices.sqlite"),
            TestClient(app, base_url="https://dashboard") as client,
        ):
            for path in ("config", "notes", "calendar", "weather", "next_departures"):
                self.assertEqual(client.get("/api/" + path).status_code, 401)
            url = "/api/v1/challenge"
            self.assertEqual(client.post(url).status_code, 403)
            unknown = client.post(url, headers=headers)
            self.assertEqual(unknown.status_code, 403)
            with devices.database() as db:
                db.execute("INSERT INTO profiles VALUES(?,?)", (unknown.json()["unpaired"], "test"))
            nonce = client.post(url, headers=headers).json()["nonce"]
            signature = key.sign(nonce.encode(), ec.ECDSA(hashes.SHA256()))
            proof = b"".join(x.to_bytes(32, "big") for x in utils.decode_dss_signature(signature))
            headers.update({"X-Nonce": nonce, "X-Signature": base64.b64encode(proof).decode()})
            login = "/api/v1/login"
            self.assertEqual(client.post(login, headers=headers).status_code, 204)
            self.assertEqual(client.post(login, headers=headers).status_code, 401)
            self.assertEqual(client.get("/api/config").status_code, 200)
            with devices.database() as db:
                db.execute("DELETE FROM profiles")
            self.assertEqual(client.get("/api/config").status_code, 401)
