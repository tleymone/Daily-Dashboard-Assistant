import asyncio
from datetime import datetime
from typing import Literal

import httpx
from pydantic import AliasChoices, AliasPath, AwareDatetime, BaseModel, Field, ValidationError

from .feeds import FeedCache, ProviderError, fetch_json, station_key
from .settings import PARIS, Settings

Direction = Literal["north", "south", "unknown"]

# RER B geographic order. Branches share the rank of their section.
ROUTE = [
    ("Charles de Gaulle", "CDG", "Roissy", "Mitry", "Ch de Gaulle", "Aéroport Ch. de Gaulle"),
    ("Parc des Expositions", "Villeparisis"),
    ("Villepinte", "Sevran Livry"),
    ("Sevran Beaudottes",),
    ("Aulnay",),
    ("Le Blanc Mesnil",),
    ("Drancy",),
    ("Le Bourget",),
    ("La Courneuve",),
    ("La Plaine",),
    ("Gare du Nord", "Paris Nord"),
    ("Châtelet",),
    ("Saint Michel",),
    ("Luxembourg",),
    ("Port Royal",),
    ("Denfert",),
    ("Cité Universitaire",),
    ("Gentilly",),
    ("Laplace",),
    ("Arcueil",),
    ("Bagneux",),
    ("Bourg la Reine",),
    ("Parc de Sceaux", "Sceaux"),
    ("La Croix de Berny", "Fontenay aux Roses"),
    ("Antony", "Robinson"),
    ("Fontaine Michalon",),
    ("Les Baconnets",),
    ("Massy Verrières",),
    ("Massy Palaiseau",),
    ("Palaiseau",),
    ("Palaiseau Villebon",),
    ("Lozère",),
    ("Le Guichet",),
    ("Orsay",),
    ("Bures",),
    ("La Hacquinière",),
    ("Gif",),
    ("Courcelle",),
    ("Saint Rémy", "St Rémy"),
]
STATION_RANKS = {station_key(alias): rank for rank, names in enumerate(ROUTE) for alias in names}
LEGACY_STOP_POINTS = {"north": "473954", "south": "473955"}
TRANSFER_AREAS = {"north": "473890", "south": "58774"}
INACTIVE_DEPARTURE_STATUSES = {"departed", "cancelled", "canceled", "supprimé", "supprime"}


class Departure(BaseModel):
    journey_id: str | None = None
    travel_minutes: int | None = None
    time: AwareDatetime
    destination: str
    direction: Direction
    status: str
    platform: str | None = None


class Board(BaseModel):
    station: str
    walk_minutes: int
    leave_buffer_minutes: int
    departures: list[Departure]


class LegacyDeparture(BaseModel):
    time: str | None
    destination: str
    status: str | None


class LegacyBoard(BaseModel):
    departures: list[LegacyDeparture]


class _Call(BaseModel):
    arrival_status: str | None = Field(None, alias="ArrivalStatus")
    alighting: str | None = Field(None, alias="ArrivalBoardingActivity")
    destination: str | None = Field(
        None, validation_alias=AliasPath("DestinationDisplay", 0, "value")
    )
    departure: str | None = Field(None, alias="ExpectedDepartureTime")
    arrival: str | None = Field(None, alias="ExpectedArrivalTime")
    status: str | None = Field(None, alias="DepartureStatus")
    platform: str | None = Field(
        None,
        validation_alias=AliasChoices(
            AliasPath("DeparturePlatformName", "value"),
            AliasPath("DeparturePlatformName", 0, "value"),
        ),
    )


class _Journey(BaseModel):
    journey_id: str | None = Field(
        None, validation_alias=AliasPath("FramedVehicleJourneyRef", "DatedVehicleJourneyRef")
    )
    call: _Call = Field(alias="MonitoredCall")
    destination: str | None = Field(None, validation_alias=AliasPath("DestinationName", 0, "value"))


class _Visit(BaseModel):
    journey: _Journey = Field(alias="MonitoredVehicleJourney")


class _Delivery(BaseModel):
    status: bool = Field(True, alias="Status")
    visits: list[_Visit] = Field(default_factory=list, alias="MonitoredStopVisit")


class _StopMonitoring(BaseModel):
    deliveries: list[_Delivery] = Field(
        validation_alias=AliasPath("Siri", "ServiceDelivery", "StopMonitoringDelivery")
    )


def _station_rank(name: str) -> int | None:
    key = station_key(name)
    matches = [(len(token), rank) for token, rank in STATION_RANKS.items() if token in key]
    return max(matches)[1] if matches else None


def _direction(origin: int | None, destination: str) -> Direction:
    target = _station_rank(destination)
    if origin is None or target is None or origin == target:
        return "unknown"
    return "north" if target < origin else "south"


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is not None:
            return parsed.astimezone(PARIS)
    except (ValueError, OverflowError):
        pass
    return None


class TransportFeed:
    def __init__(self, client: httpx.AsyncClient, settings: Settings):
        self._client = client
        self._settings = settings
        self._cache = FeedCache[Board]()
        self._excluded = tuple(filter(None, map(station_key, settings.excluded_destinations)))
        self._origin = _station_rank(settings.station)
        self._station_key = station_key(settings.station)

    async def get(self) -> Board:
        return await self._cache.get(self._load)

    async def _visits(self, monitoring_ref: str, line_ref: str | None = None) -> list[_Journey]:
        if not self._settings.prim_api_key:
            raise ProviderError("PRIM", "PRIM_API_KEY is not configured", 503)
        params = {"MonitoringRef": monitoring_ref}
        if line_ref is not None:
            params["LineRef"] = line_ref
        payload = await fetch_json(
            self._client,
            "PRIM",
            "https://prim.iledefrance-mobilites.fr/marketplace/stop-monitoring",
            params,
            headers={"apiKey": self._settings.prim_api_key},
        )
        try:
            deliveries = _StopMonitoring.model_validate(payload).deliveries
        except ValidationError as exc:
            raise ProviderError("PRIM", "Invalid SIRI response from PRIM") from exc
        if any(not delivery.status for delivery in deliveries):
            raise ProviderError("PRIM", "PRIM monitoring data is unavailable")
        return [visit.journey for delivery in deliveries for visit in delivery.visits]

    async def legacy(self, direction: Literal["north", "south"]) -> LegacyBoard:
        stop_point = LEGACY_STOP_POINTS[direction]
        journeys = await self._visits(f"STIF:StopPoint:Q:{stop_point}:")
        departures = []
        for journey in journeys[:2]:
            call = journey.call
            time = _parse_time(call.arrival)
            departures.append(
                LegacyDeparture(
                    time=time.strftime("%Y-%m-%d %H:%M:%S") if time else None,
                    destination=call.destination or "",
                    status=call.status,
                )
            )
        return LegacyBoard(departures=departures)

    async def _add_travel_times(self, area: str, trains: dict[str, Departure]) -> None:
        if not trains or area == self._settings.stop_area_id:
            return
        try:
            visits = await self._visits(f"STIF:StopArea:SP:{area}:", self._settings.line_ref)
        except ProviderError:
            # Keep the origin board usable when a connecting station is unavailable.
            return
        for visit in visits:
            train = trains.get(visit.journey_id or "")
            call = visit.call
            arrival = _parse_time(call.arrival)
            if not train or not arrival or call.alighting == "noAlighting":
                continue
            if any(
                (status or "").strip().casefold() in INACTIVE_DEPARTURE_STATUSES
                for status in (call.arrival_status, call.status)
            ):
                continue
            seconds = arrival.timestamp() - train.time.timestamp()
            if seconds > 0:
                train.travel_minutes = max(1, int((seconds + 30) // 60))

    async def _load(self) -> tuple[Board, float]:
        settings = self._settings
        # PRIM provides upcoming SNCF calls at the stop area.
        journeys = await self._visits(
            f"STIF:StopArea:SP:{settings.stop_area_id}:", settings.line_ref
        )
        now = datetime.now(PARIS).timestamp()
        departures_by_key: dict[tuple[float, str], Departure] = {}
        for journey in journeys:
            call = journey.call
            status = call.status or ""
            if status.strip().casefold() in INACTIVE_DEPARTURE_STATUSES:
                continue
            destination = call.destination or journey.destination or "Destination inconnue"
            destination_key = station_key(destination)
            if destination_key == self._station_key:
                continue
            if any(excluded in destination_key for excluded in self._excluded):
                continue
            time = _parse_time(call.departure) or _parse_time(call.arrival)
            if time is None or time.timestamp() <= now:
                continue
            time = time.replace(microsecond=0)
            if time.timestamp() <= now:
                continue
            departures_by_key[(time.timestamp(), destination)] = Departure(
                journey_id=journey.journey_id,
                time=time,
                destination=destination,
                direction=_direction(self._origin, destination),
                status=status,
                platform=call.platform,
            )

        departures = [
            departures_by_key[key] for key in sorted(departures_by_key, key=lambda key: key[0])
        ]
        await asyncio.gather(
            *(
                self._add_travel_times(
                    area,
                    {
                        t.journey_id: t
                        for t in departures
                        if t.direction == direction and t.journey_id
                    },
                )
                for direction, area in TRANSFER_AREAS.items()
            )
        )
        ttl = min(60.0, departures[0].time.timestamp() - now) if departures else 60.0
        return Board(
            station=settings.station,
            walk_minutes=settings.walk_minutes,
            leave_buffer_minutes=settings.leave_buffer_minutes,
            departures=departures,
        ), ttl
