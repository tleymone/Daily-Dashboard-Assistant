import os
from dataclasses import dataclass, field
from zoneinfo import ZoneInfo

PARIS = ZoneInfo("Europe/Paris")


def minutes_from_env(name: str, default: int, maximum: int) -> int:
    try:
        return max(0, min(maximum, int(os.getenv(name, str(default)))))
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer") from exc


@dataclass(frozen=True)
class Settings:
    station: str = "Bourg-la-Reine"
    weather_city: str | None = None
    prim_api_key: str = field(default="", repr=False)
    stop_area_id: str = "43097"
    line_ref: str = "STIF:Line::C01743:"
    excluded_destinations: tuple[str, ...] = ("Robinson",)
    walk_minutes: int = 6
    leave_buffer_minutes: int = 2
    default_language: str = "fr"

    @classmethod
    def from_env(cls) -> "Settings":
        language = os.getenv("DASHBOARD_DEFAULT_LANGUAGE", cls.default_language).strip().lower()
        return cls(
            station=os.getenv("TRANSPORT_STATION_NAME", cls.station).strip() or cls.station,
            weather_city=os.getenv("WEATHER_CITY", "").strip() or None,
            prim_api_key=os.getenv("PRIM_API_KEY", "").strip(),
            stop_area_id=os.getenv("RER_B_STOP_AREA_ID", cls.stop_area_id).strip(),
            line_ref=os.getenv("RER_B_LINE_REF", cls.line_ref).strip(),
            excluded_destinations=tuple(
                name.strip()
                for name in os.getenv(
                    "RER_B_EXCLUDED_DESTINATIONS", ",".join(cls.excluded_destinations)
                ).split(",")
                if name.strip()
            ),
            walk_minutes=minutes_from_env("WALK_TO_STATION_MINUTES", cls.walk_minutes, 60),
            leave_buffer_minutes=minutes_from_env(
                "LEAVE_BUFFER_MINUTES", cls.leave_buffer_minutes, 30
            ),
            default_language=language if language in {"en", "fr"} else cls.default_language,
        )
