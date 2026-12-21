import asyncio
from datetime import date, datetime, time, timedelta

import httpx
import recurring_ical_events
from icalendar import Calendar
from pydantic import BaseModel

from .feeds import FeedCache
from .settings import PARIS


class Event(BaseModel):
    title: str
    start: datetime
    end: datetime
    all_day: bool
    source: int


class Source(BaseModel):
    name: str = ""
    account: str = ""
    status: int = 200


class Agenda(BaseModel):
    sources: list[Source]
    enabled: bool
    incomplete: bool
    events: list[Event]


def local(value: date) -> datetime:
    if not isinstance(value, datetime):
        return datetime.combine(value, time.min, PARIS)
    return value.astimezone(PARIS) if value.tzinfo else value.replace(tzinfo=PARIS)


def expand(content: bytes, source: int, today: date) -> tuple[str, list[Event]]:
    calendar = Calendar.from_ical(content)
    # Include tomorrow's full week so a cached result survives midnight.
    first, last = local(today), local(today + timedelta(days=8))
    events = []
    for item in recurring_ical_events.of(calendar).between(first, last):
        if item.get("STATUS") == "CANCELLED":
            continue
        start = item.decoded("DTSTART")
        events.append(
            Event(
                title=str(item.get("SUMMARY", "")).strip(),
                start=local(start),
                end=local(item.decoded("DTEND", start)),
                all_day=not isinstance(start, datetime),
                source=source,
            )
        )
    return str(calendar.get("X-WR-CALNAME") or calendar.get("NAME") or ""), events


class CalendarFeed:
    def __init__(
        self, client: httpx.AsyncClient, urls: tuple[str, ...], accounts: tuple[str, ...] = ()
    ):
        self.accounts = accounts
        self.client = client
        self.urls = urls
        self.cache = FeedCache[Agenda]()

    async def get(self) -> Agenda:
        return await self.cache.get(self.load)

    async def fetch(self, source: int, url: str, today: date) -> tuple[str, list[Event]]:
        url = url.replace("webcal://", "https://", 1)
        if not url.startswith("https://"):
            raise ValueError("Calendar subscriptions require HTTPS")
        async with asyncio.timeout(10):
            response = await self.client.get(url, follow_redirects=True)
            response.raise_for_status()
            return await asyncio.to_thread(expand, response.content, source, today)

    async def load(self) -> tuple[Agenda, float]:
        today = datetime.now(PARIS).date()
        results = await asyncio.gather(
            *(self.fetch(i, url, today) for i, url in enumerate(self.urls)),
            return_exceptions=True,
        )
        # Never expose provider exceptions: they may contain secret subscription URLs.
        events = []
        sources = []
        for i, result in enumerate(results):
            source = Source(account=self.accounts[i] if i < len(self.accounts) else "")
            if isinstance(result, httpx.HTTPStatusError):
                source.status = result.response.status_code
            elif isinstance(result, BaseException):
                source.status = 0
            else:
                source.name, items = result
                events.extend(items)
            sources.append(source)
        events.sort(key=lambda event: (not event.all_day, event.start.timestamp()))
        incomplete = any(isinstance(result, BaseException) for result in results)
        return Agenda(
            enabled=bool(self.urls), incomplete=incomplete, events=events, sources=sources
        ), 60 if incomplete else 300
