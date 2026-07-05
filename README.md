# Solar Plant Monitoring System

Real-time monitoring dashboard for a solar PV plant with 8 inverters.
Three independent processes: a telemetry generator, an ingestion service,
and a React dashboard.

## Future Enhancements (Proposed)

Ideas for hardening this system toward a production-grade pipeline:

1. **Durable payload logging at the generator.** Persist every payload
   the generator sends (e.g. to a table/append-only log) at emit time,
   not just at the ingestion side. If a message never makes it into
   ingestion — dropped connection, ingestion outage, network blip — a
   nightly reconciliation job can diff the generator's log against
   ingestion's stored data and backfill anything missing. Today, data
   loss during a prolonged ingestion outage is only bounded by the
   generator's in-memory buffer (`transport.ts`, capped at 100
   messages); a durable log removes that cap entirely.

2. **Move generator → ingestion transport from WebSocket to a queue
   (e.g. SQS).** Instead of the generator pushing directly over a
   WebSocket, have it publish to a queue. Ingestion consumes from the
   queue, and:
   - A transient ingestion failure triggers the queue's built-in retry
     behavior instead of relying on the generator's own backoff/buffer.
   - After exhausting max retries, the message lands in a **Dead Letter
     Queue (DLQ)** instead of being silently dropped.
   - A separate process drains the DLQ into a "failed messages" table,
     which can be inspected or replayed later.
   - Net effect: no data loss even under sustained ingestion downtime,
     and failures become observable/replayable instead of invisible.

3. **Notifications on fault / stuck-sensor events.** Right now a fault
   or stuck sensor is only visible if someone is looking at the
   dashboard. Add an alerting hook (email/SMS/Slack/PagerDuty-style)
   that fires when an inverter transitions to `FAULT_LIKE` or the
   environmental sensor is flagged `stuck`, with an acknowledgment
   flow so an on-call user can ack the alert without needing to open
   the UI.

4. **Ledger/activity-log page in the UI.** A dedicated view showing
   the historical timeline of state changes per inverter and for the
   plant as a whole (status transitions, fault windows, offline
   windows, stuck-sensor windows) — an audit trail distinct from the
   live power chart, useful for post-incident review and SLA/uptime
   reporting.

## Prerequisites

- Docker + Docker Compose (recommended), **or**
- Node.js 20+ (for running services individually)

## Deploy with Docker Compose

The recommended way to run the full stack. Builds and starts all three
services with a single command — no local Node install, dependency
versions, or manual process management to worry about.

```
docker compose up -d --build
```

Dashboard: http://localhost:8081
Ingestion API + WS: http://localhost:8080

Ingestion's SQLite data persists in a named Docker volume (`ingestion_data`)
across restarts. The generator's simulated fault scenarios (see below) are
picked up from `generator/.env` at container start via `env_file` — no
image rebuild needed after changing them, just:

```
docker compose restart generator
```

Stop everything with `docker compose down` (add `-v` to also drop the
SQLite volume).

## Local Development (without Docker)

Useful when actively editing a service and you want hot-reload (`npm run dev`)
instead of rebuilding a container on every change.

```
# Terminal 1 — ingestion service
cd ingestion
npm install
npm run dev

# Terminal 2 — generator
cd generator
npm install
npm run dev

# Terminal 3 — dashboard
cd dashboard
npm install
npm run dev
```

Dashboard: http://localhost:5173
Ingestion API + WS: http://localhost:8080

## Triggering Scenarios

Copy generator/.env.example to generator/.env and set these vars,
then restart the generator:

| Scenario                                 | Env var(s)                                            | Default                   |
| ---------------------------------------- | ----------------------------------------------------- | ------------------------- |
| Inverter communication dropout           | DROPOUT_INVERTER, DROPOUT_START_S, DROPOUT_DURATION_S | INV-04, 120s, 180s        |
| Genuine inverter fault (decaying output) | FAULT_INVERTER, FAULT_START_S, FAULT_DECAY_RATE       | INV-07, 60s, 0.08/min     |
| Stuck irradiance sensor                  | STUCK_SENSOR_AT_S                                     | 200s after start          |
| Duplicate messages                       | DUPLICATE_RATE                                        | 0.03 (3% chance per send) |
| Out-of-order messages                    | OUT_OF_ORDER                                          | false                     |

## Architecture

Three OS processes, no shared memory. Only contract is the JSON
message shape over WebSocket.

```
[Generator] --WS /ingest--> [Ingestion Service] --WS /live--> [Dashboard]
                                    |
                                 SQLite
```

SQLite (better-sqlite3) stores two tables per concern:

- Raw history (append-only, deduplicated) — used for charts
- Latest state (one row per device) — used for overview and health checks

## Health Classification Logic

Evaluated in this order for each inverter:

1. No reading received in >20s → OFFLINE_STALE
2. status_code === 2 → FAULT_LIKE (device-reported fault)
3. status_code === 3 → OFFLINE_STALE (comms-only mode)
4. irradiance < 20 W/m² OR status_code === 1 → STANDBY_NIGHT
   (irradiance is simulated against the plant's fixed local timezone —
   Asia/Kolkata, UTC+5.5 — with sunrise at 06:00 and sunset at 19:00,
   independent of the host/container clock's timezone)
5. Stuck sensor detected → compare against median of peer inverters
6. Compute performance_ratio = ac_power_kw / expected_kw
   > = 0.85 → HEALTHY
   > = 0.50 → UNDERPERFORMING
   > < 0.50 → FAULT_LIKE

Expected power formula:

```
expected_kw = 500 x (poa_irradiance / 1000) x (1 - 0.004 x (module_temp - 25))
```

## Messy Data Handling

| Scenario                  | How it is handled                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Duplicate messages        | UNIQUE(inverter_id, ts) + INSERT OR IGNORE — second copy is a silent no-op                                                           |
| Out-of-order messages     | Conditional upsert WHERE excluded.ts > current ts — late arrivals still go into history but never regress the current-state snapshot |
| Communication dropout     | sweepStaleInverters() runs every 10s and broadcasts OFFLINE_STALE for any device whose received_at is too old                        |
| Stuck irradiance sensor   | Rolling 6-value buffer — if all identical, sets stuck_since and switches classification to peer-median comparison                    |
| Malformed messages        | Caught at WS handler, nack sent with reason, connection stays alive                                                                  |
| Store briefly unavailable | Caught at handler level, nack sent, process does not crash                                                                           |

## Trade-offs and Known Limitations

- SQLite chosen over Postgres: zero setup, adequate throughput for
  8 inverters x 10s cadence
- expected_kw computed via LEFT JOIN at query time in the history
  endpoint — acceptable at this scale, would move to a stored column
  at higher volume
- No authentication on WebSocket endpoints
- Stuck sensor detection uses exact equality on floats — works for
  the simulated freeze scenario; a production version would use a
  variance threshold
