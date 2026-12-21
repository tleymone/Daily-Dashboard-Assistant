import httpx
from pydantic import BaseModel, Field, FiniteFloat, ValidationError

from .feeds import FeedCache, ProviderError, fetch_json, station_key
from .settings import PARIS

PROVIDER = "Open-Meteo"


class Hour(BaseModel):
    time: str
    temperature: FiniteFloat
    precipitation_probability: int | None
    weather_code: int | None = None
    is_day: int | None = None


class Day(BaseModel):
    date: str
    temperature_2m_min: FiniteFloat | None = None
    temperature_2m_max: FiniteFloat | None = None
    sunrise: str | None = None
    sunset: str | None = None
    uv_index_max: FiniteFloat | None = None
    weather_code: int | None = None
    precipitation_probability_max: int | None = None


DAILY_FIELDS = [name for name in Day.model_fields if name != "date"]


class Weather(BaseModel):
    city: str
    current_temp: FiniteFloat
    feels_like: FiniteFloat | None
    wind_speed: FiniteFloat | None
    humidity: int | None = None
    days: list[Day] = Field(default_factory=list)
    is_day: int
    weather_code: int
    next_hours: list[Hour]
    morning: Hour | None = None
    evening: Hour | None = None


class _Place(BaseModel):
    name: str
    latitude: FiniteFloat
    longitude: FiniteFloat


class _Geocoding(BaseModel):
    results: list[_Place] = Field(default_factory=list)


class _Current(BaseModel):
    time: str
    temperature_2m: FiniteFloat
    apparent_temperature: FiniteFloat | None = None
    wind_speed_10m: FiniteFloat | None = None
    relative_humidity_2m: int | None = None
    is_day: int
    weather_code: int


class _Hourly(BaseModel):
    time: list[str]
    temperature_2m: list[FiniteFloat | None]
    precipitation_probability: list[int | None] = Field(default_factory=list)
    weather_code: list[int | None] = Field(default_factory=list)
    is_day: list[int | None] = Field(default_factory=list)


class _Forecast(BaseModel):
    current: _Current
    hourly: _Hourly
    daily: dict[str, list] = Field(default_factory=dict)

    def days(self) -> list[Day]:
        return [
            Day(
                date=date,
                **{
                    key: self.daily[key][index]
                    for key in DAILY_FIELDS
                    if index < len(self.daily.get(key, []))
                },
            )
            for index, date in enumerate(self.daily.get("time", []))
        ]


class WeatherFeed:
    def __init__(self, client: httpx.AsyncClient, city: str):
        self._client = client
        self._city = city
        self._place: _Place | None = None
        self._cache = FeedCache[Weather]()

    async def get(self) -> Weather:
        return await self._cache.get(self._load)

    async def _geocode(self) -> _Place:
        payload = await fetch_json(
            self._client,
            PROVIDER,
            "https://geocoding-api.open-meteo.com/v1/search",
            {
                "name": self._city,
                "count": 10,
                "language": "fr",
                "format": "json",
                "countryCode": "FR",
            },
        )
        city_key = station_key(self._city)
        for place in _Geocoding.model_validate(payload).results:
            if station_key(place.name) == city_key:
                return place
        raise ProviderError(PROVIDER, "Weather city not found")

    async def _load(self) -> tuple[Weather, float]:
        try:
            if self._place is None:
                self._place = await self._geocode()
            place = self._place
            payload = await fetch_json(
                self._client,
                PROVIDER,
                "https://api.open-meteo.com/v1/forecast",
                {
                    "latitude": place.latitude,
                    "longitude": place.longitude,
                    "current": (
                        "temperature_2m,is_day,weather_code,apparent_temperature,"
                        "wind_speed_10m,relative_humidity_2m"
                    ),
                    "hourly": "temperature_2m,precipitation_probability,weather_code,is_day",
                    "daily": ",".join(DAILY_FIELDS),
                    "forecast_days": 7,
                    "timezone": PARIS.key,
                },
            )
            forecast = _Forecast.model_validate(payload)
            days = forecast.days()
        except ValidationError as exc:
            raise ProviderError(PROVIDER, "Invalid weather forecast") from exc

        current, hourly = forecast.current, forecast.hourly
        upcoming = []
        for index, (time, temperature) in enumerate(zip(hourly.time, hourly.temperature_2m)):
            if time <= current.time or temperature is None:
                continue
            probability = hourly.precipitation_probability
            upcoming.append(
                Hour(
                    time=time,
                    temperature=temperature,
                    precipitation_probability=probability[index]
                    if index < len(probability)
                    else None,
                    weather_code=hourly.weather_code[index]
                    if index < len(hourly.weather_code)
                    else None,
                    is_day=hourly.is_day[index] if index < len(hourly.is_day) else None,
                )
            )

        return Weather(
            city=place.name,
            current_temp=current.temperature_2m,
            feels_like=current.apparent_temperature,
            wind_speed=current.wind_speed_10m,
            humidity=current.relative_humidity_2m,
            days=days,
            is_day=current.is_day,
            weather_code=current.weather_code,
            next_hours=upcoming[:24],
            morning=next((hour for hour in upcoming if hour.time[11:16] == "08:00"), None),
            evening=next((hour for hour in upcoming if hour.time[11:16] == "18:00"), None),
        ), 600
