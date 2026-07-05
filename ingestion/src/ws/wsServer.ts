import { WebSocketServer, WebSocket } from "ws";
import type { RawData } from "ws";
import type * as http from "node:http";
import type { InboundMessage, OutboundUpdate, AckMessage, InverterReading, EnvReading, HealthStatus } from "../types";
import {
  insertInverterReading,
  upsertInverterLatest,
  insertEnvReading,
  upsertEnvLatest,
  getInverterLatest,
  getEnvLatest,
  getInverterHistory,
  getAllInverterLatest,
  getKnownPlantIds,
} from "../db/repo";
import { classify } from "../health/classify";
import { checkStuck } from "../health/stuckSensor";

const SLOW_CLIENT_BUFFER_LIMIT = 1_000_000;
const STALE_SWEEP_INTERVAL_MS = 10_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidInverterReading(payload: unknown): payload is InverterReading {
  if (!isRecord(payload)) return false;
  return (
    typeof payload.timestamp === "string" &&
    typeof payload.plant_id === "string" &&
    typeof payload.inverter_id === "string" &&
    isFiniteNumber(payload.ac_power_kw) &&
    isFiniteNumber(payload.dc_power_kw) &&
    isFiniteNumber(payload.dc_voltage_v) &&
    isFiniteNumber(payload.dc_current_a) &&
    isFiniteNumber(payload.inverter_temp_c) &&
    (payload.status_code === 0 ||
      payload.status_code === 1 ||
      payload.status_code === 2 ||
      payload.status_code === 3)
  );
}

function isValidEnvReading(payload: unknown): payload is EnvReading {
  if (!isRecord(payload)) return false;
  return (
    typeof payload.timestamp === "string" &&
    typeof payload.plant_id === "string" &&
    isFiniteNumber(payload.poa_irradiance_w_m2) &&
    isFiniteNumber(payload.ghi_w_m2) &&
    isFiniteNumber(payload.ambient_temp_c) &&
    isFiniteNumber(payload.module_temp_c) &&
    isFiniteNumber(payload.wind_speed_m_s)
  );
}

export function attachWebSockets(server: http.Server): void {
  const ingestWss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
  const liveWss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

  server.on("upgrade", (request, socket, head) => {
    const { pathname } = new URL(request.url ?? "", `http://${request.headers.host ?? "localhost"}`);

    if (pathname === "/ingest") {
      ingestWss.handleUpgrade(request, socket, head, (ws) => {
        ingestWss.emit("connection", ws, request);
      });
    } else if (pathname === "/live") {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit("connection", ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  const dashboardClients = new Set<WebSocket>();

  liveWss.on("connection", (ws) => {
    dashboardClients.add(ws);
    ws.on("close", () => {
      dashboardClients.delete(ws);
    });
  });

  function broadcast(update: OutboundUpdate): void {
    const data = JSON.stringify(update);
    for (const client of dashboardClients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (client.bufferedAmount > SLOW_CLIENT_BUFFER_LIMIT) continue;
      client.send(data);
    }
  }

  function sendAck(ws: WebSocket, ack: AckMessage): void {
    ws.send(JSON.stringify(ack));
  }

  const lastBroadcastStatus = new Map<string, HealthStatus>();

  function sweepStaleInverters(): void {
    for (const plantId of getKnownPlantIds()) {
      for (const inverter of getAllInverterLatest(plantId)) {
        const health = classify(inverter.inverter_id, plantId);
        if (lastBroadcastStatus.get(inverter.inverter_id) === health.status) continue;

        lastBroadcastStatus.set(inverter.inverter_id, health.status);
        broadcast({
          type: "inverter_update",
          inverter_id: inverter.inverter_id,
          ts: inverter.timestamp,
          ac_power_kw: inverter.ac_power_kw,
          dc_power_kw: inverter.dc_power_kw,
          expected_kw: health.expected_kw,
          performance_ratio: health.performance_ratio,
          status: health.status,
        });
      }
    }
  }

  setInterval(sweepStaleInverters, STALE_SWEEP_INTERVAL_MS);

  function handleInverterReading(ws: WebSocket, payload: unknown): void {
    if (!isValidInverterReading(payload)) {
      sendAck(ws, { ack: false, reason: "schema_error" });
      return;
    }

    const result = insertInverterReading(payload);
    if (result.changes === 0) {
      sendAck(ws, { ack: true });
      return;
    }

    upsertInverterLatest(payload);
    const health = classify(payload.inverter_id, payload.plant_id);
    lastBroadcastStatus.set(payload.inverter_id, health.status);
    broadcast({
      type: "inverter_update",
      inverter_id: payload.inverter_id,
      ts: payload.timestamp,
      ac_power_kw: payload.ac_power_kw,
      dc_power_kw: payload.dc_power_kw,
      expected_kw: health.expected_kw,
      performance_ratio: health.performance_ratio,
      status: health.status,
    });
    sendAck(ws, { ack: true });
  }

  function handleEnvReading(ws: WebSocket, payload: unknown): void {
    if (!isValidEnvReading(payload)) {
      sendAck(ws, { ack: false, reason: "schema_error" });
      return;
    }

    const result = insertEnvReading(payload);
    if (result.changes === 0) {
      sendAck(ws, { ack: true });
      return;
    }

    upsertEnvLatest(payload);
    const stuck = checkStuck(payload.plant_id, payload.poa_irradiance_w_m2);
    broadcast({
      type: "env_update",
      ts: payload.timestamp,
      poa_irradiance_w_m2: payload.poa_irradiance_w_m2,
      module_temp_c: payload.module_temp_c,
      stuck,
    });
    sendAck(ws, { ack: true });
  }

  function handleIngestMessage(ws: WebSocket, raw: RawData): void {
    try {
      let parsed: unknown;
      console.log("Message received")
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        sendAck(ws, { ack: false, reason: "malformed_json" });
        return;
      }

      if (!isRecord(parsed) || (parsed.type !== "inverter_reading" && parsed.type !== "env_reading")) {
        sendAck(ws, { ack: false, reason: "unknown_type" });
        return;
      }

      const message = parsed as InboundMessage;

      if (message.type === "inverter_reading") {
        handleInverterReading(ws, message.payload);
      } else {
        console.log("Env reading received")
        handleEnvReading(ws, message.payload);
      }
    } catch {
      sendAck(ws, { ack: false, reason: "processing_error" });
    }
  }

  ingestWss.on("connection", (ws) => {
    ws.on("message", (raw) => {
      handleIngestMessage(ws, raw);
    });
  });
}
