import db from "./database";
import type { InverterReading, EnvReading } from "../types";

export interface InverterLatestRow extends InverterReading {
  received_at: string;
}

export interface EnvLatestRow extends EnvReading {
  received_at: string;
  stuck_since: string | null;
}

const insertInverterReadingStmt = db.prepare(`
  INSERT OR IGNORE INTO inverter_readings
    (plant_id, inverter_id, ts, ac_power_kw, dc_power_kw, dc_voltage_v, dc_current_a, inverter_temp_c, status_code, received_at)
  VALUES
    (@plant_id, @inverter_id, @ts, @ac_power_kw, @dc_power_kw, @dc_voltage_v, @dc_current_a, @inverter_temp_c, @status_code, @received_at)
`);

const upsertInverterLatestStmt = db.prepare(`
  INSERT INTO inverter_latest
    (inverter_id, plant_id, ts, ac_power_kw, dc_power_kw, dc_voltage_v, dc_current_a, inverter_temp_c, status_code, received_at)
  VALUES
    (@inverter_id, @plant_id, @ts, @ac_power_kw, @dc_power_kw, @dc_voltage_v, @dc_current_a, @inverter_temp_c, @status_code, @received_at)
  ON CONFLICT(inverter_id) DO UPDATE SET
    plant_id = excluded.plant_id,
    ts = excluded.ts,
    ac_power_kw = excluded.ac_power_kw,
    dc_power_kw = excluded.dc_power_kw,
    dc_voltage_v = excluded.dc_voltage_v,
    dc_current_a = excluded.dc_current_a,
    inverter_temp_c = excluded.inverter_temp_c,
    status_code = excluded.status_code,
    received_at = excluded.received_at
  WHERE excluded.ts > inverter_latest.ts
`);

const insertEnvReadingStmt = db.prepare(`
  INSERT OR IGNORE INTO env_readings
    (plant_id, ts, poa_irradiance_w_m2, ghi_w_m2, ambient_temp_c, module_temp_c, wind_speed_m_s, received_at)
  VALUES
    (@plant_id, @ts, @poa_irradiance_w_m2, @ghi_w_m2, @ambient_temp_c, @module_temp_c, @wind_speed_m_s, @received_at)
`);

const upsertEnvLatestStmt = db.prepare(`
  INSERT INTO env_latest
    (plant_id, ts, poa_irradiance_w_m2, module_temp_c, received_at)
  VALUES
    (@plant_id, @ts, @poa_irradiance_w_m2, @module_temp_c, @received_at)
  ON CONFLICT(plant_id) DO UPDATE SET
    ts = excluded.ts,
    poa_irradiance_w_m2 = excluded.poa_irradiance_w_m2,
    module_temp_c = excluded.module_temp_c,
    received_at = excluded.received_at
  WHERE excluded.ts > env_latest.ts
`);

const getInverterLatestStmt = db.prepare(`
  SELECT
    inverter_id, plant_id, ts AS timestamp, ac_power_kw, dc_power_kw,
    dc_voltage_v, dc_current_a, inverter_temp_c, status_code, received_at
  FROM inverter_latest
  WHERE inverter_id = ?
`);

const getAllInverterLatestStmt = db.prepare(`
  SELECT
    inverter_id, plant_id, ts AS timestamp, ac_power_kw, dc_power_kw,
    dc_voltage_v, dc_current_a, inverter_temp_c, status_code, received_at
  FROM inverter_latest
  WHERE plant_id = ?
`);

const getEnvLatestStmt = db.prepare(`
  SELECT plant_id, ts AS timestamp, poa_irradiance_w_m2, module_temp_c, received_at, stuck_since
  FROM env_latest
  WHERE plant_id = ? order by timestamp desc
`);

const getKnownPlantIdsStmt = db.prepare(`
  SELECT DISTINCT plant_id FROM inverter_latest
`);

const getInverterHistoryStmt = db.prepare(`
  SELECT
    plant_id, inverter_id, ts AS timestamp, ac_power_kw, dc_power_kw,
    dc_voltage_v, dc_current_a, inverter_temp_c, status_code
  FROM inverter_readings
  WHERE inverter_id = ?
    AND ts >= datetime('now', '-' || ? || ' minutes')
  ORDER BY ts ASC
`);

export function insertInverterReading(payload: InverterReading): { changes: number } {
  return insertInverterReadingStmt.run({
    plant_id: payload.plant_id,
    inverter_id: payload.inverter_id,
    ts: payload.timestamp,
    ac_power_kw: payload.ac_power_kw,
    dc_power_kw: payload.dc_power_kw,
    dc_voltage_v: payload.dc_voltage_v,
    dc_current_a: payload.dc_current_a,
    inverter_temp_c: payload.inverter_temp_c,
    status_code: payload.status_code,
    received_at: new Date().toISOString(),
  });
}

export function upsertInverterLatest(payload: InverterReading): void {
  upsertInverterLatestStmt.run({
    inverter_id: payload.inverter_id,
    plant_id: payload.plant_id,
    ts: payload.timestamp,
    ac_power_kw: payload.ac_power_kw,
    dc_power_kw: payload.dc_power_kw,
    dc_voltage_v: payload.dc_voltage_v,
    dc_current_a: payload.dc_current_a,
    inverter_temp_c: payload.inverter_temp_c,
    status_code: payload.status_code,
    received_at: new Date().toISOString(),
  });
}

export function insertEnvReading(payload: EnvReading): { changes: number } {
  return insertEnvReadingStmt.run({
    plant_id: payload.plant_id,
    ts: payload.timestamp,
    poa_irradiance_w_m2: payload.poa_irradiance_w_m2,
    ghi_w_m2: payload.ghi_w_m2,
    ambient_temp_c: payload.ambient_temp_c,
    module_temp_c: payload.module_temp_c,
    wind_speed_m_s: payload.wind_speed_m_s,
    received_at: new Date().toISOString(),
  });
}

export function upsertEnvLatest(payload: EnvReading): void {
  upsertEnvLatestStmt.run({
    plant_id: payload.plant_id,
    ts: payload.timestamp,
    poa_irradiance_w_m2: payload.poa_irradiance_w_m2,
    module_temp_c: payload.module_temp_c,
    received_at: new Date().toISOString(),
  });
}

export function getInverterLatest(inverterId: string): InverterLatestRow | null {
  const row = getInverterLatestStmt.get(inverterId) as InverterLatestRow | undefined;
  return row ?? null;
}

export function getEnvLatest(plantId: string): EnvLatestRow | null {
  const row = getEnvLatestStmt.get(plantId) as EnvLatestRow | undefined;
  return row ?? null;
}

export function getInverterHistory(inverterId: string, minutes: number): InverterReading[] {
  return getInverterHistoryStmt.all(inverterId, minutes) as InverterReading[];
}

export function getAllInverterLatest(plantId: string): InverterLatestRow[] {
  return getAllInverterLatestStmt.all(plantId) as InverterLatestRow[];
}

export function getKnownPlantIds(): string[] {
  return (getKnownPlantIdsStmt.all() as { plant_id: string }[]).map((row) => row.plant_id);
}

export interface HistoryWithExpectedRow {
  ts: string;
  ac_power_kw: number;
  dc_power_kw: number;
  inverter_temp_c: number;
  expected_kw: number;
}

const getInverterHistoryWithExpectedStmt = db.prepare(`
  SELECT
    r.ts,
    r.ac_power_kw,
    r.dc_power_kw,
    r.inverter_temp_c,
    500.0 * (COALESCE(e.poa_irradiance_w_m2, 0) / 1000.0)
           * (1.0 - 0.004 * (COALESCE(e.module_temp_c, 25) - 25)) AS expected_kw
  FROM inverter_readings r
  LEFT JOIN env_readings e ON e.plant_id = r.plant_id
    AND e.ts = (
      SELECT MAX(ts) FROM env_readings
      WHERE plant_id = r.plant_id AND ts <= r.ts
    )
  WHERE r.inverter_id = ?
    AND r.ts >= datetime('now', '-' || ? || ' minutes')
  ORDER BY r.ts ASC
`);

export function getInverterHistoryWithExpected(
  inverterId: string,
  minutes: number
): HistoryWithExpectedRow[] {
  return getInverterHistoryWithExpectedStmt.all(
    inverterId,
    minutes
  ) as HistoryWithExpectedRow[];
}
