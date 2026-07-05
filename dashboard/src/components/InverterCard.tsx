import { useEffect, useState } from 'react';
import type { InverterView } from '../types';

const STATUS_STYLES: Record<string, string> = {
  HEALTHY: 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30',
  WARNING: 'bg-amber-500/15 text-amber-400 ring-amber-500/30',
  FAULT: 'bg-red-500/15 text-red-400 ring-red-500/30',
  OFFLINE: 'bg-gray-500/15 text-gray-400 ring-gray-500/30',
};

const STATUS_DOT: Record<string, string> = {
  HEALTHY: 'bg-emerald-400',
  WARNING: 'bg-amber-400',
  FAULT: 'bg-red-400',
  OFFLINE: 'bg-gray-500',
};

const DEFAULT_STATUS_STYLE = 'bg-sky-500/15 text-sky-400 ring-sky-500/30';
const DEFAULT_STATUS_DOT = 'bg-sky-400';

export function InverterCard({ inverter }: { inverter: InverterView }) {
  const [isStale, setIsStale] = useState(false);

  useEffect(() => {
    const check = () => {
      if (!inverter.ts) { setIsStale(true); return; }
      const ageMs = Date.now() - new Date(inverter.ts).getTime();
      setIsStale(ageMs > 20000);
    };
    check();
    const interval = setInterval(check, 5000);
    return () => clearInterval(interval);
  }, [inverter.ts]);

  return (
    <div className={`rounded-xl border border-white/10 bg-white/5 p-4 flex flex-col gap-3 ${isStale ? 'opacity-40' : ''}`}>
      <div className="flex items-center justify-between">
        <span className="font-medium text-gray-200">
          {inverter.id}
          {isStale && (
            <span className="text-xs text-amber-400 font-medium ml-2">STALE</span>
          )}
        </span>
        <span
          className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${STATUS_STYLES[inverter.status] ?? DEFAULT_STATUS_STYLE}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[inverter.status] ?? DEFAULT_STATUS_DOT}`} />
          {inverter.status}
        </span>
      </div>

      <div className="flex items-baseline gap-2">
        <div className="text-3xl font-semibold text-gray-50">
          {inverter.ac_power_kw.toFixed(1)} <span className="text-sm text-gray-400">kW AC</span>
        </div>
        {inverter.expected_kw != null && (
          <div className="text-xs text-gray-500">/ {inverter.expected_kw.toFixed(1)} expected</div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs text-gray-400">
        <div>
          <div className="text-gray-500">DC Power</div>
          <div className="text-gray-300">
            {inverter.dc_power_kw != null ? `${inverter.dc_power_kw.toFixed(1)} kW` : '—'}
          </div>
        </div>
        <div>
          <div className="text-gray-500">Temp</div>
          <div className="text-gray-300">
            {inverter.inverter_temp_c != null ? `${inverter.inverter_temp_c.toFixed(1)} °C` : '—'}
          </div>
        </div>
        <div>
          <div className="text-gray-500">PR</div>
          <div className="text-gray-300">
            {inverter.performance_ratio != null ? `${(inverter.performance_ratio * 100).toFixed(0)}%` : '—'}
          </div>
        </div>
      </div>
    </div>
  );
}
