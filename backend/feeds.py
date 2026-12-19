import asyncio
import unicodedata
from collections.abc import Awaitable, Callable, Mapping
from time import monotonic

import httpx


class ProviderError(Exception):
    def __init__(self, provider: str, detail: str, status: int = 502):
        super().__init__(detail)
        self.provider = provider
        self.status = status


async def fetch_json(
    client: httpx.AsyncClient,
    provider: str,
    url: str,
    params: Mapping[str, str | int | float],
    headers: Mapping[str, str] | None = None,
) -> dict:
    try:
        async with asyncio.timeout(6):
            response = await client.get(url, params=params, headers=headers)
            response.raise_for_status()
            payload = response.json()
    except (TimeoutError, httpx.TimeoutException) as exc:
        raise ProviderError(provider, f"Request to {provider} timed out", 504) from exc
    except httpx.HTTPStatusError as exc:
        raise ProviderError(
            provider, f"{provider} returned HTTP {exc.response.status_code}"
        ) from exc
    except httpx.RequestError as exc:
        raise ProviderError(provider, f"Could not reach {provider}") from exc
    except ValueError as exc:
        raise ProviderError(provider, f"Invalid response from {provider}") from exc
    if not isinstance(payload, dict):
        raise ProviderError(provider, f"Invalid response from {provider}")
    return payload


class FeedCache[T]:
    """Per-process cache with one concurrent load per feed."""

    def __init__(self) -> None:
        self._entry: tuple[T, float] | None = None
        self._lock = asyncio.Lock()

    async def get(self, load: Callable[[], Awaitable[tuple[T, float]]]) -> T:
        async with self._lock:
            if self._entry is not None:
                data, expires_at = self._entry
                if monotonic() < expires_at:
                    return data
            data, ttl = await load()
            self._entry = (data, monotonic() + ttl)
            return data


def station_key(name: str) -> str:
    text = unicodedata.normalize("NFKD", name.casefold()).encode("ascii", "ignore").decode()
    return "".join(char for char in text if char.isalnum())
