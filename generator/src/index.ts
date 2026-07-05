import "dotenv/config";
import { send } from "./transport";
import { getPlantConditions } from "./solarModel";
import { generateInverterReading } from "./inverterModel";
import { applyScenarios, applyStuckSensor } from "./scenarios";
import { EnvReading } from "./types";

const PLANT_ID = "PLANT-001";
const INVERTER_IDS = Array.from(
  { length: 8 },
  (_, i) => `INV-${String(i + 1).padStart(2, "0")}`
);

let elapsedSeconds = 0;

function buildEnvReading(): EnvReading {
  return {
    timestamp: new Date().toISOString(),
    plant_id: PLANT_ID,
    ...getPlantConditions(new Date()),
  };
}

function sendInverterReadings(): void {
  const conditions = applyStuckSensor(buildEnvReading(), elapsedSeconds);

  for (const inverterId of INVERTER_IDS) {
    const reading = generateInverterReading(
      inverterId,
      conditions.poa_irradiance_w_m2,
      conditions.module_temp_c
    );
    const finalReading = applyScenarios(inverterId, reading, elapsedSeconds);
    if (finalReading === null) continue;
    send({ type: "inverter_reading", payload: finalReading });

    console.log("Emitted the inverter event");
  }
}

function sendEnvReading(): void {
  const envReading = applyStuckSensor(buildEnvReading(), elapsedSeconds);
  send({ type: "env_reading", payload: envReading });
  console.log("Emitted the Env event");
}

setInterval(() => {
  if (elapsedSeconds % 10 === 0) {
    sendInverterReadings();
  }
  if (elapsedSeconds % 30 === 0) {
    sendEnvReading();
  }
  elapsedSeconds++;
}, 1000);
