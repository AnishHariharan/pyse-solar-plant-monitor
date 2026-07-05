import {
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import type { InverterHistoryPoint } from '../types';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

const LINE_COLORS = [
  '#f87171', '#fb923c', '#facc15', '#4ade80',
  '#2dd4bf', '#60a5fa', '#a78bfa', '#f472b6',
];

const MAX_CHART_POINTS = 300;

export function PowerChart({ history }: { history: Record<string, InverterHistoryPoint[]> }) {
  const inverterIds = Object.keys(history).sort();

  const allTs = new Set<string>();
  for (const points of Object.values(history)) {
    for (const point of points) allTs.add(point.ts);
  }
  let timestamps = [...allTs].sort();

  if (timestamps.length > MAX_CHART_POINTS) {
    const step = Math.ceil(timestamps.length / MAX_CHART_POINTS);
    timestamps = timestamps.filter((_, i) => i % step === 0);
  }

  const valueByInverterAndTs: Record<string, Map<string, number>> = {};
  for (const id of inverterIds) {
    valueByInverterAndTs[id] = new Map(history[id].map((point) => [point.ts, point.ac_power_kw]));
  }

  const spanMs =
    timestamps.length > 1
      ? new Date(timestamps[timestamps.length - 1]).getTime() - new Date(timestamps[0]).getTime()
      : 0;
  const labelFormat: Intl.DateTimeFormatOptions =
    spanMs > 60 * 60 * 1000
      ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { hour: '2-digit', minute: '2-digit' };

  const labels = timestamps.map((ts) => new Date(ts).toLocaleTimeString([], labelFormat));

  const expectedByTs = new Map<string, number[]>();
  for (const points of Object.values(history)) {
    for (const p of points) {
      if (p.expected_kw != null && !isNaN(p.expected_kw)) {
        const bucket = expectedByTs.get(p.ts) ?? [];
        bucket.push(p.expected_kw);
        expectedByTs.set(p.ts, bucket);
      }
    }
  }

  const data = {
    labels,
    datasets: [
      ...inverterIds.map((id, i) => ({
        label: id,
        data: timestamps.map((ts) => valueByInverterAndTs[id].get(ts) ?? null),
        borderColor: LINE_COLORS[i % LINE_COLORS.length],
        backgroundColor: LINE_COLORS[i % LINE_COLORS.length],
        pointRadius: 0,
        borderWidth: 1.5,
        tension: 0.25,
        spanGaps: true,
      })),
      {
        label: 'Expected (avg)',
        data: timestamps.map((ts) => {
          const vals = expectedByTs.get(ts);
          if (!vals || vals.length === 0) return null;
          return vals.reduce((a, b) => a + b, 0) / vals.length;
        }),
        borderColor: '#6b7280',
        borderDash: [4, 4],
        borderWidth: 1.5,
        backgroundColor: '#6b7280',
        pointRadius: 0,
        tension: 0.25,
        spanGaps: true,
      },
    ],
  };

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 h-80">
      <Line
        data={data}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: {
            x: { ticks: { color: '#9ca3af', maxTicksLimit: 12 }, grid: { color: 'rgba(255,255,255,0.05)' } },
            y: {
              ticks: { color: '#9ca3af' },
              grid: { color: 'rgba(255,255,255,0.05)' },
              title: { display: true, text: 'AC kW', color: '#9ca3af' },
            },
          },
          plugins: {
            legend: { labels: { color: '#d1d5db', boxHeight: 6 } },
          },
        }}
      />
    </div>
  );
}
