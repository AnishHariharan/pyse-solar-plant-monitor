import { InverterReading } from "./types";

const PLANT_ID = "PLANT-001";
const NAMEPLATE_KW = 500;
const DC_LOSS_FACTOR = 0.97;
const STANDBY_IRRADIANCE_THRESHOLD_W_M2 = 5;

export function generateInverterReading(
  inverterId: string,
  irradiance: number,
  moduleTemp: number
): InverterReading {
  const expectedKw = Math.max(
    0,
    NAMEPLATE_KW * (irradiance / 1000) * (1 - 0.004 * (moduleTemp - 25))
  );

  const efficiency = 0.97 + Math.random() * 0.03;
  const acPowerKw = expectedKw * efficiency;
  const dcPowerKw = acPowerKw / DC_LOSS_FACTOR;

  const dcVoltageV = 650 + Math.random() * 100;
  const dcCurrentA = (dcPowerKw * 1000) / dcVoltageV;

  const tempNoise = (Math.random() * 2 - 1) * 1.5;
  const inverterTempC = 35 + (acPowerKw / NAMEPLATE_KW) * 20 + tempNoise;

  const statusCode: InverterReading["status_code"] =
    irradiance < STANDBY_IRRADIANCE_THRESHOLD_W_M2 ? 1 : 0;

  return {
    timestamp: new Date().toISOString(),
    plant_id: PLANT_ID,
    inverter_id: inverterId,
    ac_power_kw: acPowerKw,
    dc_power_kw: dcPowerKw,
    dc_voltage_v: dcVoltageV,
    dc_current_a: dcCurrentA,
    inverter_temp_c: inverterTempC,
    status_code: statusCode,
  };
}
