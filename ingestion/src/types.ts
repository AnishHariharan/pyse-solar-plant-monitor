export interface InverterReading {
  timestamp: string;
  plant_id: string;
  inverter_id: string;
  ac_power_kw: number;
  dc_power_kw: number;
  dc_voltage_v: number;
  dc_current_a: number;
  inverter_temp_c: number;
  status_code: 0 | 1 | 2 | 3;
}

export interface EnvReading {
  timestamp: string;
  plant_id: string;
  poa_irradiance_w_m2: number;
  ghi_w_m2: number;
  ambient_temp_c: number;
  module_temp_c: number;
  wind_speed_m_s: number;
}

export type InboundMessage =
  | { type: "inverter_reading"; payload: InverterReading }
  | { type: "env_reading"; payload: EnvReading };

export interface AckMessage {
  ack: boolean;
  reason?: string;
}

export type HealthStatus =
  | "HEALTHY"
  | "UNDERPERFORMING"
  | "FAULT_LIKE"
  | "OFFLINE_STALE"
  | "STANDBY_NIGHT";

export interface ClassifyResult {
  status: HealthStatus;
  expected_kw: number;
  performance_ratio: number | null;
}

export interface InverterUpdate {
  type: "inverter_update";
  inverter_id: string;
  ts: string;
  ac_power_kw: number;
  dc_power_kw: number;
  expected_kw: number;
  performance_ratio: number | null;
  status: HealthStatus;
}

export interface EnvUpdate {
  type: "env_update";
  ts: string;
  poa_irradiance_w_m2: number;
  module_temp_c: number;
  stuck: boolean;
}

export type OutboundUpdate = InverterUpdate | EnvUpdate;
