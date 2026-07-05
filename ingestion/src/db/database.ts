import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const dataDir = path.join(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "plant.db");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS inverter_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plant_id TEXT NOT NULL,
    inverter_id TEXT NOT NULL,
    ts TEXT NOT NULL,
    ac_power_kw REAL,
    dc_power_kw REAL,
    dc_voltage_v REAL,
    dc_current_a REAL,
    inverter_temp_c REAL,
    status_code INTEGER,
    received_at TEXT NOT NULL,
    UNIQUE(inverter_id, ts)
  );

  CREATE TABLE IF NOT EXISTS env_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plant_id TEXT NOT NULL,
    ts TEXT NOT NULL,
    poa_irradiance_w_m2 REAL,
    ghi_w_m2 REAL,
    ambient_temp_c REAL,
    module_temp_c REAL,
    wind_speed_m_s REAL,
    received_at TEXT NOT NULL,
    UNIQUE(plant_id, ts)
  );

  CREATE TABLE IF NOT EXISTS inverter_latest (
    inverter_id TEXT PRIMARY KEY,
    plant_id TEXT NOT NULL,
    ts TEXT NOT NULL,
    ac_power_kw REAL,
    dc_power_kw REAL,
    dc_voltage_v REAL,
    dc_current_a REAL,
    inverter_temp_c REAL,
    status_code INTEGER,
    received_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS env_latest (
    plant_id TEXT PRIMARY KEY,
    ts TEXT NOT NULL,
    poa_irradiance_w_m2 REAL,
    module_temp_c REAL,
    received_at TEXT NOT NULL,
    stuck_since TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_inv_hist ON inverter_readings(inverter_id, ts);
  CREATE INDEX IF NOT EXISTS idx_env_hist ON env_readings(plant_id, ts);
`);

export default db;
