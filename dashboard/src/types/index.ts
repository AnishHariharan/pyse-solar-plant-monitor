export interface InverterHistoryPoint {
  ts: string;
  ac_power_kw: number;
  dc_power_kw: number;
  inverter_temp_c: number;
  expected_kw: number;
}

export interface EnvLatest {
  plant_id: string;
  timestamp: string;
  poa_irradiance_w_m2: number;
  module_temp_c: number;
  received_at: string;
  stuck_since: string | null;
}

export interface InverterUpdate {
  type: 'inverter_update';
  inverter_id: string;
  ts: string;
  ac_power_kw: number;
  dc_power_kw: number;
  expected_kw: number;
  performance_ratio: number;
  status: string;
}

export interface EnvUpdate {
  type: 'env_update';
  ts: string;
  poa_irradiance_w_m2: number;
  module_temp_c: number;
  stuck: boolean;
}

export type LiveMessage = InverterUpdate | EnvUpdate;

export interface InverterView {
  id: string;
  ts: string;
  status: string;
  ac_power_kw: number;
  dc_power_kw: number | null;
  inverter_temp_c: number | null;
  expected_kw: number | null;
  performance_ratio: number | null;
}
