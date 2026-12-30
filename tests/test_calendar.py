import os
import unittest
from datetime import datetime
from unittest.mock import patch

import httpx

from backend.calendar import CalendarFeed
from backend.main import app, lifespan
from backend.settings import PARIS


class CalendarTests(unittest.IsolatedAsyncioTestCase):
    async def test_private_calendar(self):
        with patch.dict(os.environ, {"CALENDAR_URLS": ""}):
            async with (
                lifespan(app),
                httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=app), base_url="http://test"
                ) as client,
            ):
                for key in ("", "wrong", "test-key"):
                    response = await client.get("/api/calendar", headers={"X-Calendar-Key": key})
                    self.assertEqual(response.status_code, 401)
                with patch("backend.access.devices.authenticated", return_value=True):
                    response = await client.get("/api/calendar")
                self.assertEqual(response.status_code, 200)
                self.assertNotIn("test-key", response.text)

    async def test_merge_and_cache_with_unavailable_source(self):
        today = datetime.now(PARIS).strftime("%Y%m%d")
        calls = []

        def respond(request):
            calls.append(request.url.scheme)
            if request.url.path == "/secret":
                return httpx.Response(503)
            start = (
                f"DTSTART;VALUE=DATE:{today}"
                if request.url.path == "/day"
                else f"DTSTART:{today}T100000Z\nRRULE:FREQ=DAILY;COUNT=2"
            )
            return httpx.Response(
                200,
                text=f"""BEGIN:VCALENDAR
VERSION:2.0
X-WR-CALNAME:Work
BEGIN:VEVENT
UID:abc
SUMMARY:Meeting
{start}
END:VEVENT
END:VCALENDAR""",
            )

        urls = (
            "https://example.org/work",
            "webcal://example.org/day",
            "https://example.org/secret",
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            feed = CalendarFeed(client, urls, ("me@example.org",))
            result = await feed.get()
            self.assertEqual(await feed.get(), result)
        self.assertEqual(calls, ["https"] * 3)
        self.assertTrue(result.incomplete)
        self.assertEqual(result.sources[0].name, "Work")
        self.assertEqual(result.sources[0].account, "me@example.org")
        self.assertEqual(result.sources[2].status, 503)
        self.assertNotIn("secret", result.model_dump_json())
        self.assertEqual([event.source for event in result.events], [1, 0, 0])
        self.assertTrue(result.events[0].all_day)
        self.assertIn(result.events[1].start.hour, (11, 12))
