import asyncio
import os
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import ANY, patch

import httpx

from backend.feeds import ProviderError
from backend.main import app, lifespan
from backend.settings import Settings
from backend.transport import TransportFeed
from backend.weather import WeatherFeed


def visit(
    destination: str, arrival: str, departure: str | None = None, platform: str | None = None
) -> dict:
    return {
        "MonitoredVehicleJourney": {
            "MonitoredCall": {
                "DestinationDisplay": [{"value": destination}],
                "ExpectedArrivalTime": arrival,
                "ExpectedDepartureTime": departure,
                "DeparturePlatformName": {"value": platform} if platform else None,
            },
        },
    }


def siri(*deliveries: dict) -> dict:
    return {"Siri": {"ServiceDelivery": {"StopMonitoringDelivery": list(deliveries)}}}


class RoutesTest(unittest.IsolatedAsyncioTestCase):
    async def test_shared_notes(self):
        env = {"NOTES_WRITE_KEY": "writer", "NOTES_DISPLAY_KEY": "screen"}
        write = {"X-Notes-Key": "writer"}
        display = {"X-Notes-Key": "screen"}
        url = "/api/notes"
        with (
            TemporaryDirectory() as folder,
            patch("backend.notes.DATABASE", Path(folder) / "notes.db"),
            patch.dict(os.environ, env, clear=True),
        ):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://dashboard"
            ) as client:
                async with lifespan(app):
                    self.assertIs((await client.get("/api/config")).json()["notes_enabled"], True)
                    for headers in ({}, write):
                        self.assertEqual((await client.get(url, headers=headers)).status_code, 403)
                    for text in ("   ", "a" * 501):
                        result = await client.post(url, headers=write, json={"text": text})
                        self.assertEqual(result.status_code, 422)
                    body = {"text": "  Laundry 🧺  "}
                    result = await client.post(url, headers=display, json=body)
                    self.assertEqual(result.status_code, 403)
                    result = await client.post(url, headers=write, json=body)
                    self.assertEqual(result.status_code, 201)
                    note = result.json()
                    self.assertEqual(note["text"], "Laundry 🧺")
                async with lifespan(app):
                    self.assertEqual((await client.get(url, headers=display)).json(), [note])
                    item = f"{url}/{note['id']}"
                    self.assertEqual((await client.delete(item, headers=write)).status_code, 403)
                    self.assertEqual((await client.delete(item, headers=display)).status_code, 204)
                    self.assertEqual((await client.get(url, headers=display)).json(), [])

    async def test_config_falls_back_to_a_supported_default_language(self):
        transport = httpx.ASGITransport(app=app)
        for extra_env, expected in (
            ({}, "fr"),
            ({"DASHBOARD_DEFAULT_LANGUAGE": " EN "}, "en"),
            ({"DASHBOARD_DEFAULT_LANGUAGE": "fr"}, "fr"),
            ({"DASHBOARD_DEFAULT_LANGUAGE": "unsupported"}, "fr"),
        ):
            env = {"PRIM_API_KEY": "test-key", **extra_env}
            with self.subTest(env=extra_env), patch.dict(os.environ, env, clear=True):
                async with lifespan(app), httpx.AsyncClient(transport=transport) as client:
                    response = await client.get("http://dashboard/api/config")
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json()["default_language"], expected)

    async def test_config_exposes_public_dashboard_defaults(self):
        env = {
            "PRIM_API_KEY": "test-key",
            "DASHBOARD_DEFAULT_NAME": " Camille ",
            "DASHBOARD_DEFAULT_THEME": " DARK ",
            "DASHBOARD_DEFAULT_WIDGET_ORDER": " trains,unknown,trains,clock ",
            "DASHBOARD_DEFAULT_HIDDEN_WIDGETS": " weather,unknown ",
            "DASHBOARD_HOME_TRAIN_ROWS": "5",
            "DASHBOARD_DEFAULT_TRAIN_ROWS": "9",
        }
        transport = httpx.ASGITransport(app=app)
        with patch.dict(os.environ, env, clear=True):
            async with lifespan(app), httpx.AsyncClient(transport=transport) as client:
                response = await client.get("http://dashboard/api/config")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "default_language": "fr",
                "default_name": "Camille",
                "default_theme": "dark",
                "notes_enabled": False,
                "default_widget_order": ["trains", "clock", "weather", "notes"],
                "default_hidden_widgets": ["weather"],
                "home_train_rows": 5,
                "default_train_rows": 6,
            },
        )

    async def test_weather_city_can_be_configured_independently_of_the_station(self):
        for extra_env, city in (
            ({}, "Fontaine-Michalon"),
            ({"WEATHER_CITY": "  "}, "Fontaine-Michalon"),
            ({"WEATHER_CITY": " Massy "}, "Massy"),
        ):
            env = {"TRANSPORT_STATION_NAME": "Fontaine-Michalon", **extra_env}
            with (
                self.subTest(env=env),
                patch.dict(os.environ, env, clear=True),
                patch("backend.main.WeatherFeed") as weather_feed,
            ):
                async with lifespan(app):
                    weather_feed.assert_called_once_with(ANY, city)

    async def test_application_starts_without_external_services(self):
        transport = httpx.ASGITransport(app=app)
        with patch.dict(os.environ, {"PRIM_API_KEY": ""}):
            async with lifespan(app), httpx.AsyncClient(transport=transport) as client:
                root = "http://dashboard"
                self.assertEqual((await client.get(f"{root}/health")).json(), {"status": "ok"})
                for route in ("next_departures", "rer_north", "rer_south"):
                    response = await client.get(f"{root}/api/{route}")
                    self.assertEqual(response.status_code, 503)
                schema = (await client.get(f"{root}/openapi.json")).json()
                self.assertIn("Board", schema["components"]["schemas"])


class TransportTest(unittest.IsolatedAsyncioTestCase):
    async def test_travel_times_require_matching_active_arrivals(self):
        now = datetime.now(UTC)

        def stop(ref, destination, minutes):
            item = visit(destination, (now + timedelta(minutes=minutes)).isoformat())
            item["MonitoredVehicleJourney"]["FramedVehicleJourneyRef"] = {
                "DatedVehicleJourneyRef": ref
            }
            return item

        cancelled = stop("D", "Paris Nord", 22)
        cancelled["MonitoredVehicleJourney"]["MonitoredCall"]["ArrivalStatus"] = "cancelled"
        areas = {
            "43097": [
                stop("A", "Paris Nord", 5),
                stop("B", "Saint-Rémy", 6),
                stop("C", "Antony", 7),
                stop("D", "Paris Nord", 8),
            ],
            "473890": [stop("A", "Paris Nord", 16), cancelled],
            "58774": [stop("B", "Saint-Rémy", 20), stop("E", "Antony", 21)],
        }

        def handler(request):
            area = request.url.params["MonitoringRef"].split(":")[-2]
            if area not in areas:
                return httpx.Response(503)
            return httpx.Response(200, json=siri({"MonitoredStopVisit": areas[area]}))

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            for expected in ([11, 14, None, None], [11, None, None, None]):
                board = await TransportFeed(client, Settings(prim_api_key="test-key")).get()
                self.assertEqual([t.travel_minutes for t in board.departures], expected)
                areas.pop("58774", None)

    async def test_departures_are_sorted_deduplicated_and_shared_across_requests(self):
        now = datetime.now(UTC)
        soon = (now + timedelta(minutes=5)).isoformat()
        later = (now + timedelta(minutes=6)).isoformat()
        north = visit("Paris Nord", later, soon, "2")
        cancelled = visit("Mitry - Claye", soon)
        cancelled["MonitoredVehicleJourney"]["MonitoredCall"]["DepartureStatus"] = "cancelled"
        terminates_here = visit("Bourg-la-Reine", soon)
        calls = 0

        async def handler(request):
            nonlocal calls
            calls += 1
            self.assertEqual(request.url.params["MonitoringRef"], "STIF:StopArea:SP:43097:")
            self.assertEqual(request.url.params["LineRef"], "STIF:Line::C01743:")
            self.assertEqual(request.headers["apiKey"], "test-key")
            return httpx.Response(
                200,
                json=siri(
                    {"MonitoredStopVisit": [visit("Saint-Rémy", later), visit("Robinson", soon)]},
                    {
                        "MonitoredStopVisit": [
                            north,
                            north,
                            visit("Paris Nord", now.isoformat()),
                            cancelled,
                            terminates_here,
                        ],
                    },
                ),
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            feed = TransportFeed(client, Settings(prim_api_key="test-key"))
            first, second = await asyncio.gather(feed.get(), feed.get())

        self.assertEqual(calls, 1)
        self.assertEqual(first, second)
        self.assertEqual(
            [departure.direction for departure in first.departures], ["north", "south"]
        )
        self.assertEqual(
            first.departures[0].time.timestamp(), int(datetime.fromisoformat(soon).timestamp())
        )
        self.assertIsNotNone(first.departures[0].time.utcoffset())
        self.assertEqual(first.departures[0].platform, "2")

    async def test_legacy_and_empty_responses_keep_their_contract(self):
        def handler(request):
            if request.url.params["MonitoringRef"] == "STIF:StopPoint:Q:473954:":
                # The two UTC instants are in the repeated local hour when daylight saving ends.
                return httpx.Response(
                    200,
                    json=siri(
                        {
                            "MonitoredStopVisit": [
                                visit("Paris Nord", "2026-10-25T00:30:00Z"),
                                visit("Paris Nord", "2026-10-25T01:30:00Z"),
                            ]
                        }
                    ),
                )
            return httpx.Response(200, json=siri({}))

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            feed = TransportFeed(client, Settings(prim_api_key="test-key"))
            self.assertEqual((await feed.get()).departures, [])
            result = await feed.legacy("north")
        self.assertEqual(
            result.model_dump(),
            {
                "departures": [
                    {"time": "2026-10-25 02:30:00", "destination": "Paris Nord", "status": None},
                    {"time": "2026-10-25 02:30:00", "destination": "Paris Nord", "status": None},
                ]
            },
        )

    async def test_invalid_provider_payload_is_not_an_empty_board(self):
        response = httpx.Response(200, content=b"not json")
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: response)) as client:
            feed = TransportFeed(client, Settings(prim_api_key="test-key"))
            with self.assertRaises(ProviderError) as error:
                await feed.get()
        self.assertEqual(error.exception.status, 502)


class WeatherTest(unittest.IsolatedAsyncioTestCase):
    async def test_upcoming_hours_and_next_morning_and_evening(self):
        start = datetime(2026, 12, 19)
        times = [
            (start + timedelta(hours=hour)).isoformat(timespec="minutes") for hour in range(48)
        ]

        def handler(request):
            if request.url.path.endswith("/search"):
                return httpx.Response(
                    200,
                    json={"results": [{"name": "Massy", "latitude": 48.7, "longitude": 2.3}]},
                )
            return httpx.Response(
                200,
                json={
                    "current": {
                        "time": "2026-12-19T19:15",
                        "relative_humidity_2m": 78,
                        "temperature_2m": 10,
                        "weather_code": 0,
                        "is_day": 0,
                    },
                    "daily": {
                        "time": ["2026-12-19", "2026-12-20"],
                        "temperature_2m_min": [0, -2],
                        "sunset": ["2026-12-19T16:55"],
                    },
                    "hourly": {
                        "time": times,
                        "temperature_2m": list(range(48)),
                        "precipitation_probability": [20] * 48,
                        "weather_code": [61 if hour == 42 else 0 for hour in range(48)],
                        "is_day": [int(8 <= hour % 24 < 18) for hour in range(48)],
                    },
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            data = await WeatherFeed(client, "Massy").get()
        self.assertEqual(data.humidity, 78)
        self.assertEqual(data.days[0].sunset, "2026-12-19T16:55")
        self.assertIsNone(data.days[1].sunset)
        self.assertEqual(data.days[1].temperature_2m_min, -2)
        self.assertEqual(len(data.next_hours), 24)
        self.assertEqual(data.next_hours[0].time, "2026-12-19T20:00")
        self.assertEqual(data.next_hours[-1].time, "2026-12-20T19:00")
        self.assertEqual(data.morning.time, "2026-12-20T08:00")
        self.assertEqual(data.evening.time, "2026-12-20T18:00")
        self.assertEqual((data.morning.weather_code, data.morning.is_day), (0, 1))
        self.assertEqual((data.evening.weather_code, data.evening.is_day), (61, 0))

    async def test_forecast_crosses_midnight_and_tolerates_missing_optional_values(self):
        def handler(request):
            if request.url.path.endswith("/search"):
                return httpx.Response(
                    200,
                    json={
                        "results": [
                            {"name": "Bourg-la-Reine", "latitude": 48.78, "longitude": 2.31},
                        ]
                    },
                )
            self.assertEqual(request.url.params["forecast_days"], "7")
            self.assertIn("uv_index_max", request.url.params["daily"])
            return httpx.Response(
                200,
                json={
                    "current": {
                        "time": "2026-12-19T23:15",
                        "temperature_2m": 0.5,
                        "weather_code": 3,
                        "is_day": 0,
                    },
                    "hourly": {
                        "time": ["2026-12-19T23:00", "2026-12-20T00:00", "2026-12-20T01:00"],
                        "temperature_2m": [0.5, 0.0, None],
                    },
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            data = await WeatherFeed(client, "Bourg-la-Reine").get()
        self.assertEqual(data.current_temp, 0.5)
        self.assertIsNone(data.wind_speed)
        self.assertEqual([hour.time for hour in data.next_hours], ["2026-12-20T00:00"])
        self.assertIsNone(data.next_hours[0].precipitation_probability)
