import { getInverterLatest, getEnvLatest, getAllInverterLatest } from "../db/repo";
import type { ClassifyResult, HealthStatus } from "../types";

const STALE_THRESHOLD_MS = 20000;
const NIGHT_IRRADIANCE_THRESHOLD = 20;
const IDLE_PEER_POWER_THRESHOLD_KW = 10;

function ratioToStatus(ratio: number): HealthStatus {
  if (ratio >= 0.85) return "HEALTHY";
  if (ratio >= 0.5) return "UNDERPERFORMING";
  return "FAULT_LIKE";
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function isOffline(inverter: { received_at: string; status_code: number }): boolean {
  const ageMs = Date.now() - new Date(inverter.received_at).getTime();
  return ageMs > STALE_THRESHOLD_MS || inverter.status_code === 3;
}

export function classify(inverterId: string, plantId: string): ClassifyResult {
  const inverterLatest = getInverterLatest(inverterId);

  if (inverterLatest === null) {
    return { status: "OFFLINE_STALE", expected_kw: 0, performance_ratio: null };
  }

  if (isOffline(inverterLatest)) {
    return { status: "OFFLINE_STALE", expected_kw: 0, performance_ratio: null };
  }

  if (inverterLatest.status_code === 2) {
    return { status: "FAULT_LIKE", expected_kw: 0, performance_ratio: null };
  }

  const envLatest = getEnvLatest(plantId);

  if (envLatest === null || envLatest.poa_irradiance_w_m2 < NIGHT_IRRADIANCE_THRESHOLD) {
    return { status: "STANDBY_NIGHT", expected_kw: 0, performance_ratio: null };
  }

  if (inverterLatest.status_code === 1) {
    return { status: "STANDBY_NIGHT", expected_kw: 0, performance_ratio: null };
  }

  if (envLatest.stuck_since !== null) {
    const peers = getAllInverterLatest(plantId).filter(
      (peer) => peer.inverter_id !== inverterId && !isOffline(peer),
    );
    const medianPower = median(peers.map((peer) => peer.ac_power_kw));

    if (medianPower < IDLE_PEER_POWER_THRESHOLD_KW) {
      return { status: "STANDBY_NIGHT", expected_kw: medianPower, performance_ratio: null };
    }

    const ratio = inverterLatest.ac_power_kw / medianPower;
    return { status: ratioToStatus(ratio), expected_kw: medianPower, performance_ratio: ratio };
  }

  const tempDerate = 1 - 0.004 * (envLatest.module_temp_c - 25);
  const expectedKw = 500 * (envLatest.poa_irradiance_w_m2 / 1000) * tempDerate;
  const performanceRatio = inverterLatest.ac_power_kw / expectedKw;

  return {
    status: ratioToStatus(performanceRatio),
    expected_kw: expectedKw,
    performance_ratio: performanceRatio,
  };
}
