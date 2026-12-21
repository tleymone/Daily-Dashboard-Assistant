import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from secrets import compare_digest

import httpx
from fastapi import FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .calendar import Agenda, CalendarFeed
from .feeds import ProviderError
from .notes import router
from .settings import Settings
from .transport import Board, LegacyBoard, TransportFeed
from .weather import Weather, WeatherFeed

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = Settings.from_env()
    app.state.settings = settings
    async with httpx.AsyncClient(timeout=httpx.Timeout(6, connect=3)) as client:
        app.state.weather = WeatherFeed(client, settings.weather_city or settings.station)
        app.state.transport = TransportFeed(client, settings)
        app.state.calendar = CalendarFeed(
            client, settings.calendar_urls, settings.calendar_accounts
        )
        yield


app = FastAPI(title="Smart Dashboard", lifespan=lifespan)
app.include_router(router)


@app.exception_handler(ProviderError)
async def provider_error(_request: Request, error: ProviderError) -> JSONResponse:
    if error.status != 503:
        logger.warning("Provider %s: %s", error.provider, error)
    return JSONResponse(status_code=error.status, content={"detail": str(error)})


@app.get("/health", include_in_schema=False)
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/weather")
async def get_weather(request: Request) -> Weather:
    return await request.app.state.weather.get()


@app.get("/api/calendar")
async def get_calendar(
    request: Request, response: Response, x_calendar_key: str = Header("")
) -> Agenda:
    expected = request.app.state.settings.calendar_display_key
    if not expected or not compare_digest(expected.encode(), x_calendar_key.encode()):
        raise HTTPException(403, "Invalid calendar key")
    response.headers["Cache-Control"] = "private, no-store"
    return await request.app.state.calendar.get()


@app.get("/api/config")
async def get_config(request: Request) -> dict[str, str | int | bool | tuple[str, ...]]:
    settings: Settings = request.app.state.settings
    return {
        "notes_enabled": settings.notes_enabled,
        "default_language": settings.default_language,
        "default_name": settings.default_name,
        "default_theme": settings.default_theme,
        "default_widget_order": settings.default_widget_order,
        "default_hidden_widgets": settings.default_hidden_widgets,
        "home_train_rows": settings.home_train_rows,
        "default_train_rows": settings.default_train_rows,
    }


@app.get("/api/next_departures")
async def get_next_departures(request: Request) -> Board:
    return await request.app.state.transport.get()


@app.get("/api/rer_north", deprecated=True)
async def get_rer_north(request: Request) -> LegacyBoard:
    return await request.app.state.transport.legacy("north")


@app.get("/api/rer_south", deprecated=True)
async def get_rer_south(request: Request) -> LegacyBoard:
    return await request.app.state.transport.legacy("south")


frontend_dir = Path(__file__).resolve().parent / "frontend"
if frontend_dir.is_dir():
    app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")
