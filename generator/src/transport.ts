import WebSocket from "ws";
import { AckMessage, InboundMessage } from "./types";
import { scenarioConfig } from "./scenarios";

const INGEST_URL = process.env.INGEST_URL ?? "ws://localhost:8080/ingest";
const INITIAL_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30000;
const MAX_BUFFER_SIZE = 100;

let ws: WebSocket | null = null;
let backoffMs = INITIAL_BACKOFF_MS;
const buffer: InboundMessage[] = [];
let lastSentMessage: string | null = null;
const outOfOrderPending = new Map<string, string>();

function outOfOrderKey(message: InboundMessage): string {
  return message.type === "inverter_reading" ? message.payload.inverter_id : "env";
}

function bufferMessage(message: InboundMessage): void {
  if (buffer.length >= MAX_BUFFER_SIZE) {
    buffer.shift();
  }
  buffer.push(message);
}

function flushBuffer(): void {
  while (buffer.length > 0 && ws?.readyState === WebSocket.OPEN) {
    const message = buffer.shift()!;
    ws.send(JSON.stringify(message));
  }
}

function scheduleReconnect(): void {
  setTimeout(connect, backoffMs);
  backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
}

function connect(): void {
  ws = new WebSocket(INGEST_URL);

  ws.onopen = () => {
    backoffMs = INITIAL_BACKOFF_MS;
    flushBuffer();
  };

  ws.onmessage = (event) => {
    try {
      const ack: AckMessage = JSON.parse(event.data.toString());
      if (!ack.ack) {
        console.error(`Ingestion service rejected message: ${ack.reason ?? "unknown reason"}`);
      }
    } catch {
      console.error("Received malformed ack from ingestion service");
    }
  };

  ws.onclose = () => {
    ws = null;
    scheduleReconnect();
  };

  ws.onerror = () => {
    ws?.close();
  };
}

connect();

export function send(message: InboundMessage): void {
  const raw = JSON.stringify(message);

  if (ws?.readyState === WebSocket.OPEN) {
    if (lastSentMessage !== null && Math.random() < scenarioConfig.DUPLICATE_RATE) {
      ws.send(lastSentMessage);
    }

    if (scenarioConfig.OUT_OF_ORDER) {
      const key = outOfOrderKey(message);
      const pending = outOfOrderPending.get(key);
      if (pending === undefined) {
        outOfOrderPending.set(key, raw);
      } else {
        ws.send(raw);
        ws.send(pending);
        lastSentMessage = pending;
        outOfOrderPending.delete(key);
      }
    } else {
      ws.send(raw);
      lastSentMessage = raw;
    }
  } else {
    bufferMessage(message);
  }
}
