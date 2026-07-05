export interface InverterReading {
  timestamp: string; // ISO-8601 UTC
  plant_id: string;
  inverter_id: string; // INV-01 to INV-08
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
