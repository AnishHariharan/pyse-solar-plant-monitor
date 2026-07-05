import { EnvReading, InverterReading } from "./types";

function getEnvString(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

function getEnvNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function getEnvBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw.toLowerCase() === "true";
}

export const scenarioConfig = {
  DROPOUT_INVERTER: getEnvString("DROPOUT_INVERTER", "INV-04"),
  DROPOUT_START_S: getEnvNumber("DROPOUT_START_S", 120),
  DROPOUT_DURATION_S: getEnvNumber("DROPOUT_DURATION_S", 180),

  FAULT_INVERTER: getEnvString("FAULT_INVERTER", "INV-07"),
  FAULT_START_S: getEnvNumber("FAULT_START_S", 60),
  FAULT_DECAY_RATE: getEnvNumber("FAULT_DECAY_RATE", 0.08),

  STUCK_SENSOR_AT_S: getEnvNumber("STUCK_SENSOR_AT_S", 0),

  DUPLICATE_RATE: getEnvNumber("DUPLICATE_RATE", 0.03),
  OUT_OF_ORDER: getEnvBool("OUT_OF_ORDER", false),
};

let frozenIrradiance: number | null = null;

export function applyScenarios(
  inverterId: string,
  reading: InverterReading,
  elapsedSeconds: number
): InverterReading | null {
  const isDropoutInverter = inverterId === scenarioConfig.DROPOUT_INVERTER;
  const dropoutEnd =
    scenarioConfig.DROPOUT_START_S + scenarioConfig.DROPOUT_DURATION_S;
  if (
    isDropoutInverter &&
    elapsedSeconds >= scenarioConfig.DROPOUT_START_S &&
    elapsedSeconds < dropoutEnd
  ) {
    return null;
  }

  const isFaultInverter = inverterId === scenarioConfig.FAULT_INVERTER;
  if (isFaultInverter && elapsedSeconds >= scenarioConfig.FAULT_START_S) {
    const minutesSinceFault =
      (elapsedSeconds - scenarioConfig.FAULT_START_S) / 60;
    const decayMultiplier = Math.pow(
      1 - scenarioConfig.FAULT_DECAY_RATE,
      minutesSinceFault
    );
    return {
      ...reading,
      ac_power_kw: reading.ac_power_kw * decayMultiplier,
      dc_power_kw: reading.dc_power_kw * decayMultiplier,
    };
  }

  return reading;
}

export function applyStuckSensor(
  reading: EnvReading,
  elapsedSeconds: number
): EnvReading {
  if (scenarioConfig.STUCK_SENSOR_AT_S != 0 && elapsedSeconds > scenarioConfig.STUCK_SENSOR_AT_S) {
    if (frozenIrradiance === null) {
      frozenIrradiance = reading.poa_irradiance_w_m2;
    }
    return { ...reading, poa_irradiance_w_m2: frozenIrradiance };
  }
  return reading;
}
