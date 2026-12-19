import httpx
from pydantic import BaseModel, Field, FiniteFloat, ValidationError

from .feeds import FeedCache, ProviderError, fetch_json, station_key
from .settings import PARIS

PROVIDER = "Open-Meteo"


class Hour(BaseModel):
    time: str
    temperature: FiniteFloat
    precipitation_probability: int | None


class Weather(BaseModel):
    city: str
    current_temp: FiniteFloat
    feels_like: FiniteFloat | None
    wind_speed: FiniteFloat | None
    is_day: int
    weather_code: int
    next_hours: list[Hour]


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
    is_day: int
    weather_code: int


class _Hourly(BaseModel):
    time: list[str]
    temperature_2m: list[FiniteFloat | None]
    precipitation_probability: list[int | None] = Field(default_factory=list)


class _Forecast(BaseModel):
    current: _Current
    hourly: _Hourly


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
                    "current": "temperature_2m,is_day,weather_code,apparent_temperature,wind_speed_10m",
                    "hourly": "temperature_2m,precipitation_probability",
                    "forecast_days": 2,
                    "timezone": PARIS.key,
                },
            )
            forecast = _Forecast.model_validate(payload)
        except ValidationError as exc:
            raise ProviderError(PROVIDER, "Invalid weather forecast") from exc

        current, hourly = forecast.current, forecast.hourly
        next_hours = []
        for index, (time, temperature) in enumerate(zip(hourly.time, hourly.temperature_2m)):
            if time <= current.time or temperature is None:
                continue
            probability = hourly.precipitation_probability
            next_hours.append(
                Hour(
                    time=time,
                    temperature=temperature,
                    precipitation_probability=probability[index]
                    if index < len(probability)
                    else None,
                )
            )
            if len(next_hours) == 4:
                break

        return Weather(
            city=place.name,
            current_temp=current.temperature_2m,
            feels_like=current.apparent_temperature,
            wind_speed=current.wind_speed_10m,
            is_day=current.is_day,
            weather_code=current.weather_code,
            next_hours=next_hours,
        ), 600
