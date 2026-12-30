# Smart Dashboard

A bilingual French and English dashboard for Paris time, local weather, and upcoming RER B departures. The default station is Bourg-la-Reine.

Use the expand button beside Customize to enter wall display mode. Navigation stays visible as you scroll. The compact layout also works when the browser blocks fullscreen. Tap the collapse button to exit, or press Escape in native fullscreen.

## Run with Docker

Browser access requires HTTPS or localhost, Web Crypto and persistent IndexedDB.
Compare the 24-character ID on the actual device before granting access:

```sh
docker compose exec dashboard python -m backend.devices pair ID "Kitchen"
docker compose exec dashboard python -m backend.devices list
docker compose exec dashboard python -m backend.devices revoke ID
```

Each approval grants access to the whole dashboard, including calendar, notes and
deletion. Revocation invalidates sessions on the next request. The browser retries
every 15 seconds while waiting and renews its eight-hour session after four hours.
Clearing browser data or using a transient Cast profile requires fresh approval.
Retire `NOTES_DISPLAY_KEY` and `CALENDAR_DISPLAY_KEY`; keep the writer credential
private. Forward cookies, Origin and Host on `/api/` at the reverse proxy.

Requirements: Docker and Docker Compose v2.

```sh
cp .env.example .env
# Set PRIM_API_KEY in .env to display train departures.
docker compose up -d --build
```

Open the dashboard at <http://localhost:8000>. By default, the port is published on all interfaces so other devices can access it. Set `DASHBOARD_BIND_ADDRESS=127.0.0.1` to restrict access to the host machine.

| Variable | Default | Description |
|---|---|---|
| `PRIM_API_KEY` | empty | Server-only [PRIM](https://prim.iledefrance-mobilites.fr/) API key. The clock and weather still work without it. |
| `TRANSPORT_STATION_NAME` | `Bourg-la-Reine` | Station shown on the dashboard. Also used for weather lookup if `WEATHER_CITY` is unset or empty. |
| `WEATHER_CITY` | value of `TRANSPORT_STATION_NAME` | Municipality to look up in Open-Meteo, e.g. `WEATHER_CITY=Massy` for Fontaine-Michalon station. |
| `RER_B_STOP_AREA_ID` | `43097` | PRIM stop area ID. Update it when changing stations. |
| `RER_B_LINE_REF` | `STIF:Line::C01743:` | PRIM line reference. |
| `RER_B_EXCLUDED_DESTINATIONS` | `Robinson` | Comma-separated list of destinations to exclude. An empty value disables the filter. |
| `WALK_TO_STATION_MINUTES` | `6` | Walking time to the station, from 0 to 60 minutes. |
| `LEAVE_BUFFER_MINUTES` | `2` | Extra time to allow before departure, from 0 to 30 minutes. |
| `DASHBOARD_PORT` | `8000` | Host port published by Compose. |
| `DASHBOARD_DEFAULT_LANGUAGE` | `fr` | Default UI language (`fr` or `en`). Unset or unsupported values fall back to French. |
| `DASHBOARD_DEFAULT_NAME` | empty | Legacy setting; the clock no longer displays a greeting. |
| `CALENDAR_URLS` | empty | Space-separated iCalendar subscription links (HTTPS or webcal). |
| `CALENDAR_ACCOUNTS` | empty | Optional comma-separated account emails or labels in URL order. Use an empty slot for an unknown account. |
| `DASHBOARD_DEFAULT_THEME` | `auto` | Default appearance: `auto` (system), `light`, or `dark`. |
| `DASHBOARD_DEFAULT_WIDGET_ORDER` | `clock,weather,trains,notes` | Comma-separated home widget order. Omitted widgets follow in their built-in order. |
| `DASHBOARD_DEFAULT_HIDDEN_WIDGETS` | empty | Comma-separated home widgets to hide: `clock`, `weather`, `trains`, or `notes`. |
| `NOTES_WRITE_KEY` | empty | Secret for adding notes via the API. |
| `DASHBOARD_HOME_TRAIN_ROWS` | `3` | Maximum departures per direction on the home page (1–6). |
| `DASHBOARD_BIND_ADDRESS` | `0.0.0.0` | Host address on which Compose publishes the port. |

After changing `.env`, run `docker compose up -d` to apply the new configuration. Saved browser preferences override the corresponding server defaults. Use **Reset** to follow the server defaults again for all preferences except language; use **Server default** in the language selector to reset that choice.

Run `docker compose ps` to check the service's health. `/health` checks that the server responds independently of PRIM and Open-Meteo. To troubleshoot an unavailable feed, check `docker compose logs --tail=100 dashboard` and the corresponding endpoint (`/api/next_departures` or `/api/weather`). The legacy `/api/rer_north` and `/api/rer_south` endpoints are deprecated but remain available.

## Use the dashboard

- Use **Settings** to choose a theme, standby screen and visible home widgets. The compact Nest Hub layout fixes widget positions. Other layouts also support reordering. The RER B page lists all upcoming departures returned by the provider; scroll for later trains. The old `DASHBOARD_DEFAULT_TRAIN_ROWS` setting and saved row counts are ignored.
- Use the **Language** selector to choose English or French for this browser. Choose **Server default** to follow `DASHBOARD_DEFAULT_LANGUAGE`.
- The browser expires departures to the second. Unrecognized destinations appear under **Direction unconfirmed**. Canceled trains remain marked until their scheduled departure time.
- The browser refreshes departures based on the next train and refreshes weather every 20 minutes. The server shares cached results across requests for up to 60 seconds for trains and 10 minutes for weather. The refresh buttons also use these caches.
- Returning to the tab or reconnecting triggers a refresh. If a refresh fails, the dashboard retries automatically and marks the last available data as stale. During a failure, weather data older than an hour is hidden.

### Shared notes


Set a unique `NOTES_WRITE_KEY` to enable notes. Only approved browsers can read or delete them. To add a note, export `NOTES_WRITE_KEY` in the sending shell and run:

```sh
curl -fsS http://localhost:8000/api/notes \
  -H "X-Notes-Key: $NOTES_WRITE_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"text":"Take out the trash"}'
```

`POST /api/notes` accepts 1–500 characters after trimming and returns the saved note (`id`, `text`, `created_at`) with status 201. An approved session allows `GET /api/notes` (newest first) and `DELETE /api/notes/{id}` (204). The widget refreshes every 15 seconds while visible. Confirming deletion removes the note for everyone.

SQLite stores notes in `data/notes.sqlite3` under the working directory. Compose mounts the `notes` volume at `/app/data`. Rebuilding preserves notes; `docker compose down -v` deletes the volume.

## Roadmap ideas

Suggested priorities for the next iterations:

1. **Frontend tests:** Simulate time passing and network outages to check departure expiry, stale data warnings, and recovery.
2. **RER B alerts:** Show disruptions and planned works affecting the selected station, with expected recovery times when available through PRIM.
3. **Rain on the way to the station:** Highlight the chance of rain during the walk to the next reachable train.
4. **Favorite stations:** Switch between home and work in the dashboard, with a separate walking time for each station.

### Calendar

For Google Calendar, copy the secret address in iCal format under **Integrate calendar**. For iCloud, copy a public calendar link only if you are comfortable with anyone holding that link reading the calendar. Keep these links private. Set the following in `.env`, then run `docker compose up -d`:

```dotenv
CALENDAR_URLS="https://… webcal://…"
CALENDAR_ACCOUNTS="first@example.org,second@example.org"
```

Approve each browser or Cast receiver separately. Remove old keys from saved URLs. Account labels come from configuration because subscription feeds do not reliably identify the owner.

The clock shows up to two events today. Tap the summary or open Calendar for seven days in Paris time. Each feed has its own color. Subscriptions are read-only and cached for five minutes.

## Develop locally

Requirements: Python 3.12 and either Node 22 LTS (22.13 or later) or Node 24 LTS. If you use `nvm`, `nvm install` reads `.nvmrc`.

From the project root, start the backend in one terminal:

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
uvicorn backend.main:app --reload
```

When running without Docker, export any settings you need in this terminal. Compose loads `.env` automatically; this Uvicorn command does not.

Start the frontend in a second terminal:

```sh
cd smart-dashboard
npm ci
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to `127.0.0.1:8000`. FastAPI documents the response contracts at <http://localhost:8000/docs>.

### Project layout and checks

- `backend/`: routes and application lifecycle in `main.py`, configuration in `settings.py`, and provider logic in `transport.py` and `weather.py`. `feeds.py` handles shared HTTP access and caching.
- `smart-dashboard/src/`: React dashboard, widgets in `components/`, browser preferences, and feed refresh logic.
- `tests/`: backend tests with mocked provider responses. The Docker image builds the frontend and serves it through FastAPI.

```sh
python -m unittest discover -s tests -v
uvx ruff check backend tests
uvx ruff format --check backend tests
cd smart-dashboard
npm run lint
npm run build  # includes TypeScript type checking
```

Python dependencies are pinned in `backend/requirements.txt`. When updating them, verify that they install in a fresh virtual environment and rerun the tests.

Data sources: [Île-de-France Mobilités / PRIM](https://prim.iledefrance-mobilites.fr/) and [Open-Meteo](https://open-meteo.com/). Weather icons: [Meteocons](https://github.com/basmilius/weather-icons) (MIT license).

## VPS · dashboard-deploy

2026-12-30: The user requested automatic updates after merges. A systemd timer checks origin/main every two minutes. A clean, fast-forwardable main checkout is required. Compose rebuilds and a local HTTP check gates the revision marker. Failures retry without automatic rollback. Only enable after provisioning SSH, Compose settings and persistent storage. Review changes to the deployment units and reinstall manually.

```bash
cd /srv/projects/daily-dashboard-assistant
install -m 755 ops/dashboard-deploy /usr/local/sbin/
install -m 644 ops/dashboard-deploy.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl start dashboard-deploy.service
systemctl enable --now dashboard-deploy.timer
journalctl -u dashboard-deploy.service -n 40
cat /var/lib/dashboard-deploy/revision
```

`systemctl disable --now dashboard-deploy.timer` — pause future checks.

## Encrypted storage

SQLCipher protects notes, device approvals and sessions at rest. Before the first start, provision a 32-byte random `private/database.key`.
Keep its parent private and make the file readable only by the service UID
(Recipe Lab: `APP_UID`; Dashboard/Security: `10001`). For a new key only:

```sh
umask 077
mkdir -p private
(set -C; openssl rand 32 > private/database.key)
# For Compose, set owner to the service UID/GID before starting.
```

Keep a separately protected recovery copy. The key must remain stable on upgrades.

Before deploying, take and verify an encrypted Restic backup. The container
converts an existing plaintext database during startup, checks its contents
and atomically replaces it. Existing device approvals are retained. Run only
one writer during migration; never run the old image against the converted
database. The application refuses to open a database with a missing or wrong key.
For a native install, run `python -m backend.storage` while the service is stopped.
For Compose, rebuild and start `dashboard` after provisioning the key.

To roll back, stop the service and restore the pre-migration snapshot with the
matching image and configuration. Verify on an isolated instance first; a
pre-migration restore omits writes made after the snapshot. Avoid plaintext
disk staging when restoring. SQLCipher protects database files, while the
encrypted Restic repository protects the complete archive. A live server with
access to the key can still read the database.

Verification (2026-12-30): 15 Python tests and the Docker build passed.
A container converted synthetic notes at startup; its encrypted backup
was reopened and the record verified. Production conversion is pending.
