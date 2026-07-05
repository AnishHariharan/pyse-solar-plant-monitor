import type { EnvLatest, EnvUpdate } from '../types';

export function EnvCard({ env }: { env: EnvLatest | EnvUpdate | null }) {
  const stuck = env != null && ('stuck' in env ? env.stuck : env.stuck_since != null);

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="font-medium text-gray-200">Environment</span>
        {stuck && (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-400 ring-1 ring-amber-500/30">
            sensor stuck
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <div className="text-sm text-gray-500">POA Irradiance</div>
          <div className="text-2xl font-semibold text-gray-50">
            {env ? env.poa_irradiance_w_m2.toFixed(0) : '—'}{' '}
            <span className="text-sm text-gray-400">W/m²</span>
          </div>
        </div>
        <div>
          <div className="text-sm text-gray-500">Module Temp</div>
          <div className="text-2xl font-semibold text-gray-50">
            {env ? env.module_temp_c.toFixed(1) : '—'} <span className="text-sm text-gray-400">°C</span>
          </div>
        </div>
      </div>
    </div>
  );
}
