import { useEffect, useState } from 'react';
import { fetchEnvLatest } from './api/client';
import { DEFAULT_CHART_RANGE_MINUTES, INVERTER_IDS } from './config';
import { EnvCard } from './components/EnvCard';
import { InverterCard } from './components/InverterCard';
import { PowerChart } from './components/PowerChart';
import { RangeSelector } from './components/RangeSelector';
import { useInverterHistory } from './hooks/useInverterHistory';
import { useLiveData } from './hooks/useLiveData';
import type { EnvLatest, InverterView } from './types';

const CONNECTION_LABEL: Record<string, string> = {
  connecting: 'Connecting…',
  open: 'Live',
  closed: 'Disconnected',
};

const CONNECTION_DOT: Record<string, string> = {
  connecting: 'bg-amber-400',
  open: 'bg-emerald-400',
  closed: 'bg-red-400',
};

function App() {
  const { connectionState, inverterUpdates, env: liveEnv } = useLiveData();
  const [rangeMinutes, setRangeMinutes] = useState(DEFAULT_CHART_RANGE_MINUTES);
  const { history, latestRest } = useInverterHistory(INVERTER_IDS, inverterUpdates, rangeMinutes);
  const [initialEnv, setInitialEnv] = useState<EnvLatest | null>(null);

  useEffect(() => {
    fetchEnvLatest().then(setInitialEnv).catch(() => {});
  }, []);

  const env = liveEnv ?? initialEnv;

  const inverters: InverterView[] = INVERTER_IDS.map((id) => {
    const rest = latestRest[id];
    const live = inverterUpdates[id];

    return {
      id,
      ts: live?.ts ?? rest?.ts ?? '',
      status: live?.status ?? 'UNKNOWN',
      ac_power_kw: live?.ac_power_kw ?? rest?.ac_power_kw ?? 0,
      dc_power_kw: live?.dc_power_kw ?? rest?.dc_power_kw ?? null,
      inverter_temp_c: rest?.inverter_temp_c ?? null,
      expected_kw: live?.expected_kw ?? null,
      performance_ratio: live?.performance_ratio ?? null,
    };
  });

  const totalAcPowerKw = inverters.reduce((sum, inv) => sum + inv.ac_power_kw, 0);
  const healthyCount = inverters.filter((inv) => inv.status === 'HEALTHY').length;
  const ratios = inverters.map((inv) => inv.performance_ratio).filter((r): r is number => r != null);
  const avgPerformanceRatio = ratios.length > 0 ? ratios.reduce((a, b) => a + b, 0) / ratios.length : null;

  return (
    <div className="min-h-screen mx-auto max-w-6xl px-6 py-8 flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-50">Solar Plant Monitor</h1>
          <p className="text-sm text-gray-500">8-inverter real-time health dashboard</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-gray-400">
          <span className={`h-2 w-2 rounded-full ${CONNECTION_DOT[connectionState]}`} />
          {CONNECTION_LABEL[connectionState]}
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-white/5 p-4">
          <div className="text-sm text-gray-500">Total AC Power</div>
          <div className="text-2xl font-semibold text-gray-50">{totalAcPowerKw.toFixed(1)} kW</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 p-4">
          <div className="text-sm text-gray-500">Avg Performance Ratio</div>
          <div className="text-2xl font-semibold text-gray-50">
            {avgPerformanceRatio != null ? `${(avgPerformanceRatio * 100).toFixed(0)}%` : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 p-4">
          <div className="text-sm text-gray-500">Inverters Healthy</div>
          <div className="text-2xl font-semibold text-gray-50">
            {healthyCount} / {inverters.length}
          </div>
        </div>
      </section>

      {env != null && ('stuck' in env ? env.stuck : env.stuck_since != null) && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10
                        px-4 py-3 text-sm text-amber-300">
          ⚠ Irradiance sensor unresponsive — health classification is based on
          peer inverter comparison, not sunlight data.
        </div>
      )}

      <EnvCard env={env} />

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-gray-400">AC Power</h2>
        <RangeSelector minutes={rangeMinutes} onChange={setRangeMinutes} />
      </div>
      <PowerChart history={history} />

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {inverters.map((inverter) => (
          <InverterCard key={inverter.id} inverter={inverter} />
        ))}
      </section>
    </div>
  );
}

export default App;
