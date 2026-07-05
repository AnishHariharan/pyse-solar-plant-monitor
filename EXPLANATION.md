# Solar Plant Monitoring System — Full Walkthrough

A real-time monitoring stack for a simulated 8-inverter, 4 MW solar PV plant.
Three independent processes talk to each other only over WebSocket JSON
messages — no shared memory, no shared database.

```
[Generator] --WS /ingest--> [Ingestion Service] --WS /live--> [Dashboard]
   (fake plant)                (brain: DB + rules)          (React UI)
                                      |
                                   SQLite
```

Why this shape: it mirrors how a real plant SCADA/telemetry pipeline works —
field devices push data over a socket, a backend service is the single
source of truth, and any number of UIs can subscribe to live state without
touching the database directly.

---

## 1. The Generator — simulating the plant

**Location:** `generator/src/`
**Job:** pretend to be 8 real inverters + a weather station, at realistic
values, on a realistic day/night cycle, with realistic device misbehavior
mixed in.

### 1.1 How it produces data (`solarModel.ts`, `inverterModel.ts`)

- **Plant clock is independent of the host machine.** It computes the
  plant's local hour using a fixed UTC offset (`+5.5`, Asia/Kolkata) rather
  than reading the container's local time — so the simulation behaves the
  same no matter where it's deployed.
- **Irradiance curve:** a half-sine between sunrise (06:00) and sunset
  (19:00), peaking at 950 W/m² at solar noon. Outside that window,
  irradiance is 0 (night).
- **Ambient temperature:** a cosine wave between 25°C (coolest, night) and
  35°C (hottest, midday).
- **Module temperature:** ambient + a bump proportional to irradiance
  (panels heat up in the sun).
- **Noise:** every environmental value gets ±5% multiplicative random
  noise so the chart doesn't look like a synthetic sine wave.
- **Per-inverter output** is derived from that shared irradiance/temp, not
  independently randomized per inverter, so all 8 inverters plausibly track
  each other (this matters later for peer-comparison fault detection):
  ```
  expected_kw = 500 * (irradiance / 1000) * (1 - 0.004 * (module_temp - 25))
  ac_power_kw = expected_kw * efficiency        // efficiency ~ 0.97–1.00
  dc_power_kw = ac_power_kw / 0.97              // small conversion loss
  ```
  This is the standard PVWatts-style temperature-derating formula: output
  scales linearly with irradiance and drops ~0.4%/°C above 25°C module
  temperature.
- Voltage, current, and inverter temperature are back-derived from power to
  stay internally consistent (V·I = P, hotter when producing more).
- **Emission cadence:** inverter readings every 10s, environmental readings
  every 30s (weather doesn't need to be sampled as often as power) — set in
  `generator/src/index.ts` on a 1-second tick.

### 1.2 Fault/edge-case injection (`scenarios.ts`) — the "messy data" story

This is the part worth emphasizing to an interviewer: **the generator
deliberately breaks itself** so the rest of the system has something real
to detect and handle. All controlled via env vars (`generator/.env`), no
rebuild needed, just `docker compose restart generator`:

| Scenario | Mechanism |
|---|---|
| **Comms dropout** | For a configured inverter/time window, `applyScenarios` returns `null` and the reading is simply never sent — simulates a device going silent on the network. |
| **Genuine fault (decaying output)** | After a start time, AC/DC power is multiplied by `(1 - decay_rate)^minutes_elapsed` — an exponential decay, simulating a degrading inverter rather than a hard stop. |
| **Stuck sensor** | After a configured time, the irradiance value is frozen to whatever it was at that instant and never updates again — simulates a sensor physically stuck/frozen. |
| **Duplicate messages** | In `transport.ts`, before sending the current message there's a random chance (default 3%) of re-sending the *previous* message first — simulates network-level retries/duplication. |
| **Out-of-order delivery** | Optional mode that holds each inverter's (or env's) previous reading and, once its next reading is ready, sends the newer one first and the held older one second — a genuine timestamp regression for that specific device, which is what actually exercises the ingestion service's "don't let an older reading overwrite the latest state" guard. |

### 1.3 Transport resilience (`transport.ts`)

- Reconnects to the ingestion WebSocket with **exponential backoff** (1s →
  doubling → capped at 30s).
- While disconnected, outbound messages go into a **bounded ring buffer**
  (max 100) so short outages don't lose data, but a long outage doesn't
  grow memory unbounded — oldest messages are dropped first.
- Listens for ack/nack replies from the ingestion service and logs
  rejections (schema errors etc.) — so a misbehaving generator would be
  visible in its own logs.

---

## 2. The Ingestion Service — the brain

**Location:** `ingestion/src/`
**Job:** accept the generator's messages, validate them, persist them
correctly despite duplicates/out-of-order arrival, compute health/performance,
and broadcast live state to dashboards. Built on Express (REST) + `ws`
(WebSocket) + `better-sqlite3`, all in one Node process.

### 2.1 Ingest path (`ws/wsServer.ts`)

Two independent WebSocket endpoints on the same HTTP server:
- `/ingest` — generator → service (write path)
- `/live` — service → dashboard(s) (read/broadcast path, many clients)

For every inbound message:
1. Parse JSON — malformed JSON gets a `nack` with `reason: "malformed_json"`, connection stays open.
2. Structural validation (`isValidInverterReading` / `isValidEnvReading`) — every field is type- and finite-number-checked. Unknown/bad shape → `nack` with `schema_error`.
3. Insert into the **append-only history table** with `INSERT OR IGNORE` on a `UNIQUE(inverter_id, ts)` constraint — a duplicate (same inverter, same timestamp) silently becomes a no-op (`changes: 0`), acked as success anyway since the generator doesn't need to know it was a dup.
4. If it was a genuinely new row, upsert into the **latest-state table**, but only if the incoming timestamp is *newer* than what's already stored — `ON CONFLICT DO UPDATE ... WHERE excluded.ts > current.ts`. This means a late/out-of-order message still lands in history (for accurate charts) but can never regress the "current" snapshot used for live status.
5. Recompute health classification and broadcast the update to every connected dashboard client.
6. Any unexpected exception in the handler is caught and turned into a `processing_error` nack rather than crashing the process or the socket.

Slow/backed-up dashboard clients are protected against: broadcast skips any
client whose `bufferedAmount` exceeds 1MB rather than letting one slow
client back-pressure the whole broadcast loop.

### 2.2 Storage model (`db/database.ts`, `db/repo.ts`)

SQLite (via `better-sqlite3`, WAL mode) with **two tables per data type**,
which is the key design decision to call out:

- `inverter_readings` / `env_readings` — append-only raw history, deduplicated by a unique constraint. Used for charts/trend queries.
- `inverter_latest` / `env_latest` — exactly one row per device, used for the overview and live health checks. Cheap to read, always reflects current answer to "what's the state of INV-03 right now."

This split avoids scanning/aggregating the full history table just to
answer "what is the current status" — that's an O(1) lookup — while still
keeping full time-series data for the charts.

`env_latest` also carries a `stuck_since` timestamp column, set the moment
the stuck-sensor detector fires (see below), so the whole system knows the
irradiance sensor can't be trusted.

### 2.3 Ingestion APIs (REST, `api/routes.ts`)

| Endpoint | Purpose |
|---|---|
| `GET /api/plants/:plantId` | Static plant metadata (name, nameplate capacity, inverter count) |
| `GET /api/plants/:plantId/overview` | Aggregated snapshot: total AC kW, total expected kW, plant-wide performance ratio, env summary, per-inverter status list — this is what a plant-level summary card would use |
| `GET /api/inverters/:inverterId` | Latest reading + live health classification for one inverter |
| `GET /api/inverters/:inverterId/history?minutes=N` | Time-series for charting: ac/dc power, temp, **and `expected_kw` computed per-row via a SQL join** against the closest-preceding environmental reading |
| `GET /api/env/latest` | Latest weather/irradiance reading |
| `GET /healthz` | Liveness probe (used by the Docker healthcheck) |

The history endpoint's `expected_kw` calculation is worth explaining
directly because it's a real query, not app code:
```sql
SELECT r.*, 500.0 * (poa_irradiance/1000.0) * (1 - 0.004*(module_temp-25)) AS expected_kw
FROM inverter_readings r
LEFT JOIN env_readings e
  ON e.plant_id = r.plant_id
 AND e.ts = (SELECT MAX(ts) FROM env_readings WHERE plant_id = r.plant_id AND ts <= r.ts)
```
i.e., for every power reading, find the most recent weather reading at or
before that timestamp and derive what the inverter *should* have produced
under those conditions — a correlated subquery doing an "as-of" join. Noted
as a scale trade-off in the README: fine at 8 inverters/10s cadence,
would become a materialized/stored column at higher volume.

### 2.4 Health classification — the actual "calculation" logic (`health/classify.ts`)

Evaluated in strict order, first match wins, for every inverter on every
update:

1. **No reading in >20s** → `OFFLINE_STALE`
2. **`status_code === 2`** (device self-reports fault) → `FAULT_LIKE`
3. **`status_code === 3`** (comms-only heartbeat) → `OFFLINE_STALE`
4. **Irradiance < 20 W/m² or `status_code === 1`** → `STANDBY_NIGHT` (correctly not "faulted" just because it's dark)
5. **Irradiance sensor is stuck** → fall back to **peer-median comparison**: take the median AC power of all other online inverters and compare this inverter against that instead of a physics-based expectation (see below)
6. Otherwise, compute **performance ratio**:
   ```
   expected_kw = 500 * (poa_irradiance/1000) * (1 - 0.004*(module_temp-25))
   performance_ratio = ac_power_kw / expected_kw
   ratio >= 0.85 → HEALTHY
   ratio >= 0.50 → UNDERPERFORMING
   ratio <  0.50 → FAULT_LIKE
   ```

This is the same expected-power physics formula the generator itself uses
to *produce* the data — the classifier is essentially checking "does this
inverter's actual output match what physics says it should produce given
current sun and temperature," which is exactly how real-world SCADA
performance-ratio monitoring works.

### 2.5 Stuck-sensor detector (`health/stuckSensor.ts`)

Keeps a rolling 6-reading buffer of irradiance values per plant. If all 6
are bit-for-bit identical, it's flagged as stuck (`stuck_since` set); as
soon as values vary again, the flag clears. Deliberately called out in the
README as a known simplification — exact float equality works for the
simulated "frozen" scenario but a production system would use a variance
threshold instead, since real noise almost never repeats identically.

### 2.6 Live broadcast + stale sweep

Every inverter update triggers an immediate broadcast over `/live` with the
recomputed status. Separately, a 10-second interval (`sweepStaleInverters`)
re-classifies every known inverter even if no new message arrived — this is
what actually detects and announces a comms dropout: nothing "pushes" an
offline event, the sweep notices the last-seen timestamp aged out and
proactively broadcasts `OFFLINE_STALE`. It also de-dupes broadcasts so a
client isn't spammed with the same status repeatedly.

### 2.7 Summary of messy-data handling (this is the headline story)

| Problem | Where handled | How |
|---|---|---|
| Duplicate messages | DB layer | `UNIQUE(inverter_id, ts)` + `INSERT OR IGNORE` |
| Out-of-order messages | DB layer | Conditional upsert, `WHERE excluded.ts > current.ts` |
| Comms dropout | Background sweep | 10s interval checks `received_at` age, broadcasts `OFFLINE_STALE` |
| Stuck sensor | Health layer | Rolling buffer of identical values, switch to peer-median comparison |
| Malformed/invalid payloads | WS handler | Validated, nacked with reason, connection stays alive |
| Handler exceptions | WS handler | Caught, nacked, process doesn't crash |
| Slow dashboard client | Broadcast loop | Skipped if `bufferedAmount` too high, doesn't block others |

---

## 3. The Dashboard — presenting it

**Location:** `dashboard/src/` — React + TypeScript + Tailwind + Chart.js,
built with Vite.

### 3.1 Data flow

- `useLiveData` hook owns a single WebSocket to `/live`, auto-reconnects
  every 2s on drop, and keeps two pieces of state: the latest update per
  inverter (`Record<inverterId, InverterUpdate>`) and the latest env
  reading. This is the "real-time" half.
- `useInverterHistory` hook fetches REST history per inverter on mount and
  every 60s thereafter (the "catch-up/backfill" half), then **appends**
  incoming live WS updates onto those series in-memory — so the chart
  shows both historical REST data and new live points without re-fetching
  everything. It trims to the selected time window and defensively
  filters out anything the backend might return outside the requested
  cutoff.
- Initial env snapshot comes from `GET /api/env/latest` so the page isn't
  blank before the first WS message arrives; live updates then take over.

This REST+WebSocket combo is a common realtime-dashboard pattern: REST for
"give me the state as of now / history," WebSocket for "tell me the instant
anything changes," rather than polling REST repeatedly.

### 3.2 Features

- **Connection indicator** — colored dot + label (`Connecting…` / `Live` /
  `Disconnected`) reflecting the live socket's real state, not assumed.
- **Plant summary tiles** — total AC power across all 8 inverters, average
  performance ratio, count of currently-healthy inverters — all derived
  client-side from the merged per-inverter view.
- **Sensor-stuck banner** — a visible warning banner appears plant-wide
  when the env sensor is flagged stuck, explicitly telling the viewer that
  health status is now based on peer comparison rather than sunlight
  data — surfacing the backend's fallback logic to the user instead of
  hiding it.
- **Environment card** — current irradiance (W/m²) and module temperature,
  with its own "sensor stuck" chip.
- **Per-inverter cards (×8)** — status badge (color-coded: healthy/warning/
  fault/offline), AC power vs. expected power, DC power, inverter
  temperature, and performance ratio %. Each card independently tracks
  **staleness on the client side too** (dims to 40% opacity and shows a
  "STALE" tag if its own last-seen timestamp is >20s old) — a second,
  independent staleness check on top of the backend's `OFFLINE_STALE`
  classification, so the UI degrades gracefully even if a WS message was
  missed.
- **AC power time-series chart** — one line per inverter plus a dashed
  "Expected (avg)" reference line, so a viewer can visually compare actual
  vs. expected output over time and immediately spot an underperforming or
  faulted inverter diverging from the pack. Downsamples to a max of 300
  points so long ranges (e.g., 1 day) don't choke the chart, and adapts its
  time-axis label format (hour:minute vs. date+time) based on the span
  selected.
- **Range selector** — 1m / 5m / 30m / 1h / 1d chart windows.

### 3.3 Resilience choices in the UI

- Merged view (`InverterView`) always **prefers live WS data but falls
  back to the last REST value** per field — so a field the WS payload
  doesn't carry (e.g. `inverter_temp_c`, which only comes via REST) still
  displays correctly even while live updates are the primary driver for
  power/status.
- All network calls (env fetch, history fetch) are wrapped so a failure
  degrades to an empty/`null` state instead of crashing the page.

---

## 4. End-to-end example (a good interview narrative)

1. Generator computes irradiance = 700 W/m², module temp = 40°C using the
   sine/cosine day model, derives `expected_kw` for INV-07, applies 3%
   efficiency noise, and — because `INV-07` is the configured fault
   inverter — multiplies the result by a decay factor since fault start.
2. Sends `{type: "inverter_reading", payload: {...INV-07...}}` over
   `/ingest`. Backoff/reconnect logic isn't invoked because the socket is
   healthy.
3. Ingestion validates the shape, inserts into `inverter_readings`
   (new row, not a dup), upserts `inverter_latest` (timestamp is newer, so
   it's accepted), classifies: irradiance is well above night threshold,
   sensor isn't stuck, so it computes `performance_ratio` from real
   physics — decayed output vs. expected — which has dropped below 0.5,
   so status = `FAULT_LIKE`.
4. Broadcasts `{type:"inverter_update", inverter_id:"INV-07", status:"FAULT_LIKE", ...}` to every connected dashboard.
5. Dashboard's `useLiveData` hook updates state; `App.tsx` re-renders
   INV-07's card red with `FAULT_LIKE`, updates the plant-wide "healthy
   count" tile, and the chart's INV-07 line visibly diverges below the
   dashed expected line.

---

## 5. Trade-offs worth naming proactively

- **SQLite over Postgres** — zero ops overhead, more than sufficient for
  8 devices at a 10s cadence; would not be the choice at fleet scale.
- **`expected_kw` computed at query time via SQL join**, not stored — fine
  here, would become a write-time computed column under higher write
  volume to avoid repeated joins on read.
- **Stuck-sensor detection via exact float equality** — correct for the
  simulated freeze scenario, would use a variance/tolerance threshold in
  production since real sensor noise is never bit-identical by chance.
- **No auth on the WebSocket endpoints** — acceptable for a local/demo
  system, would need token-based auth (and TLS) before being exposed
  beyond localhost.
