import os
from dataclasses import dataclass, field
from zoneinfo import ZoneInfo

PARIS = ZoneInfo("Europe/Paris")
WIDGETS = ("clock", "weather", "trains", "notes")


def integer_from_env(name: str, default: int, maximum: int, *, minimum: int = 0) -> int:
    try:
        value = os.getenv(name, "").strip()
        return max(minimum, min(maximum, int(value) if value else default))
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer") from exc


def widgets_from_env(name: str, default: tuple[str, ...] = ()) -> tuple[str, ...]:
    values = os.getenv(name, ",".join(default)).split(",")
    return tuple(dict.fromkeys(widget for value in values if (widget := value.strip()) in WIDGETS))


@dataclass(frozen=True)
class Settings:
    calendar_urls: tuple[str, ...] = field(default=(), repr=False)
    calendar_accounts: tuple[str, ...] = field(default=(), repr=False)
    calendar_display_key: str = field(default="", repr=False)
    station: str = "Bourg-la-Reine"
    weather_city: str | None = None
    prim_api_key: str = field(default="", repr=False)
    notes_write_key: str = field(default="", repr=False)
    notes_display_key: str = field(default="", repr=False)

    stop_area_id: str = "43097"
    line_ref: str = "STIF:Line::C01743:"
    excluded_destinations: tuple[str, ...] = ("Robinson",)
    walk_minutes: int = 6
    leave_buffer_minutes: int = 2
    default_language: str = "fr"
    default_name: str = ""
    default_theme: str = "auto"
    default_widget_order: tuple[str, ...] = WIDGETS
    default_hidden_widgets: tuple[str, ...] = ()
    home_train_rows: int = 3
    default_train_rows: int = 4

    @property
    def notes_enabled(self) -> bool:
        return bool(
            self.notes_write_key
            and self.notes_display_key
            and self.notes_write_key != self.notes_display_key
        )

    @classmethod
    def from_env(cls) -> "Settings":
        language = os.getenv("DASHBOARD_DEFAULT_LANGUAGE", cls.default_language).strip().lower()
        theme = os.getenv("DASHBOARD_DEFAULT_THEME", cls.default_theme).strip().lower()
        order = widgets_from_env("DASHBOARD_DEFAULT_WIDGET_ORDER", cls.default_widget_order)
        return cls(
            calendar_urls=tuple(os.getenv("CALENDAR_URLS", "").split()),
            calendar_accounts=tuple(
                value.strip() for value in os.getenv("CALENDAR_ACCOUNTS", "").split(",")
            ),
            calendar_display_key=os.getenv("CALENDAR_DISPLAY_KEY", "").strip(),
            station=os.getenv("TRANSPORT_STATION_NAME", cls.station).strip() or cls.station,
            weather_city=os.getenv("WEATHER_CITY", "").strip() or None,
            prim_api_key=os.getenv("PRIM_API_KEY", "").strip(),
            notes_write_key=os.getenv("NOTES_WRITE_KEY", "").strip(),
            notes_display_key=os.getenv("NOTES_DISPLAY_KEY", "").strip(),
            stop_area_id=os.getenv("RER_B_STOP_AREA_ID", cls.stop_area_id).strip(),
            line_ref=os.getenv("RER_B_LINE_REF", cls.line_ref).strip(),
            excluded_destinations=tuple(
                name.strip()
                for name in os.getenv(
                    "RER_B_EXCLUDED_DESTINATIONS", ",".join(cls.excluded_destinations)
                ).split(",")
                if name.strip()
            ),
            walk_minutes=integer_from_env("WALK_TO_STATION_MINUTES", cls.walk_minutes, 60),
            leave_buffer_minutes=integer_from_env(
                "LEAVE_BUFFER_MINUTES", cls.leave_buffer_minutes, 30
            ),
            default_language=language if language in {"en", "fr"} else cls.default_language,
            default_name=os.getenv("DASHBOARD_DEFAULT_NAME", "").strip()[:24],
            default_theme=theme if theme in {"auto", "light", "dark"} else cls.default_theme,
            default_widget_order=order + tuple(widget for widget in WIDGETS if widget not in order),
            default_hidden_widgets=widgets_from_env("DASHBOARD_DEFAULT_HIDDEN_WIDGETS"),
            home_train_rows=integer_from_env(
                "DASHBOARD_HOME_TRAIN_ROWS", cls.home_train_rows, 6, minimum=1
            ),
            default_train_rows=integer_from_env(
                "DASHBOARD_DEFAULT_TRAIN_ROWS", cls.default_train_rows, 6, minimum=3
            ),
        )
