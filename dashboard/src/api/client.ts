import { REST_BASE_URL } from '../config';
import type { EnvLatest, InverterHistoryPoint } from '../types';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${REST_BASE_URL}${path}`);
  if (!res.ok) {
    throw new Error(`GET ${path} failed: ${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export function fetchInverterHistory(
  inverterId: string,
  minutes = 60,
): Promise<InverterHistoryPoint[]> {
  return getJson(`/api/inverters/${inverterId}/history?minutes=${minutes}`);
}

export async function fetchEnvLatest(): Promise<EnvLatest | null> {
  const res = await fetch(`${REST_BASE_URL}/api/env/latest`);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`GET /api/env/latest failed: ${res.status} ${res.statusText}`);
  }
  return res.json();
}
