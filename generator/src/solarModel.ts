import { EnvReading } from "./types";

const PLANT_UTC_OFFSET_HOURS = 5.5; // Asia/Kolkata — plant's local time, independent of host/container clock
const SUNRISE_HOUR = 6;
const SUNSET_HOUR = 19;
const PEAK_IRRADIANCE_W_M2 = 950;
const MIN_AMBIENT_TEMP_C = 25;
const MAX_AMBIENT_TEMP_C = 35;
const NOISE_FRACTION = 0.05;

type PlantConditions = Omit<EnvReading, "timestamp" | "plant_id">;

function withNoise(value: number): number {
  const noise = 1 + (Math.random() * 2 - 1) * NOISE_FRACTION;
  return value * noise;
}

function getHourOfDay(now: Date): number {
  const utcHour =
    now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  return (utcHour + PLANT_UTC_OFFSET_HOURS) % 24;
}

function getBasePoaIrradiance(hour: number): number {
  if (hour <= SUNRISE_HOUR || hour >= SUNSET_HOUR) return 0;
  const dayFraction = (hour - SUNRISE_HOUR) / (SUNSET_HOUR - SUNRISE_HOUR);
  return PEAK_IRRADIANCE_W_M2 * Math.sin(dayFraction * Math.PI);
}

function getBaseAmbientTemp(hour: number): number {
  const mid = (MIN_AMBIENT_TEMP_C + MAX_AMBIENT_TEMP_C) / 2;
  const amplitude = (MAX_AMBIENT_TEMP_C - MIN_AMBIENT_TEMP_C) / 2;
  return mid + amplitude * Math.cos((2 * Math.PI * (hour - 12)) / 24);
}

export function getPlantConditions(now: Date): PlantConditions {
  const hour = getHourOfDay(now);

  const basePoa = getBasePoaIrradiance(hour);
  const baseAmbient = getBaseAmbientTemp(hour);
  const baseModule = baseAmbient + basePoa * 0.03;
  const baseGhi = basePoa * 0.95;

  return {
    poa_irradiance_w_m2: withNoise(basePoa),
    ghi_w_m2: withNoise(baseGhi),
    ambient_temp_c: withNoise(baseAmbient),
    module_temp_c: withNoise(baseModule),
    wind_speed_m_s: 1 + Math.random() * 4,
  };
}
