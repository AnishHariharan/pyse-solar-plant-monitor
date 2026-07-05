export const REST_BASE_URL = import.meta.env.VITE_REST_BASE_URL ?? '';
export const WS_URL = import.meta.env.VITE_WS_URL ?? 'ws://localhost:8080/live';
export const PLANT_ID = 'PLANT-001';
export const INVERTER_COUNT = 8;

export const INVERTER_IDS = Array.from(
  { length: INVERTER_COUNT },
  (_, i) => `INV-${String(i + 1).padStart(2, '0')}`,
);

export interface ChartRangeOption {
  label: string;
  minutes: number;
}

export const CHART_RANGE_OPTIONS: ChartRangeOption[] = [
  { label: '1m', minutes: 1 },
  { label: '5m', minutes: 5 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '1d', minutes: 1440 },
];

export const DEFAULT_CHART_RANGE_MINUTES = 60;
