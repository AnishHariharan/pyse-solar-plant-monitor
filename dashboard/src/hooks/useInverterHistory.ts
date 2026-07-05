import { useEffect, useRef, useState } from 'react';
import { fetchInverterHistory } from '../api/client';
import type { InverterHistoryPoint, InverterUpdate } from '../types';

const REFRESH_INTERVAL_MS = 60_000;

export function useInverterHistory(
  inverterIds: string[],
  liveUpdates: Record<string, InverterUpdate>,
  minutes = 60,
) {
  const [history, setHistory] = useState<Record<string, InverterHistoryPoint[]>>({});
  const [latestRest, setLatestRest] = useState<Record<string, InverterHistoryPoint>>({});
  const [loading, setLoading] = useState(true);
  const idsKey = inverterIds.join(',');
  const latestRestRef = useRef(latestRest);
  latestRestRef.current = latestRest;

  useEffect(() => {
    let cancelled = false;

    async function refresh() {
      const cutoff = Date.now() - minutes * 60_000;
      const entries = await Promise.all(
        inverterIds.map((id) =>
          fetchInverterHistory(id, minutes)
            .then((points) => [id, points.filter((p) => new Date(p.ts).getTime() >= cutoff)] as const)
            .catch(() => [id, []] as const),
        ),
      );
      if (cancelled) return;

      setHistory(Object.fromEntries(entries));
      setLatestRest((prev) => {
        const next = { ...prev };
        for (const [id, points] of entries) {
          const last = points[points.length - 1];
          if (last) next[id] = last;
        }
        return next;
      });
      setLoading(false);
    }

    refresh();
    const interval = setInterval(refresh, REFRESH_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [idsKey, minutes]);

  useEffect(() => {
    const cutoff = Date.now() - minutes * 60_000;

    setHistory((prev) => {
      let changed = false;
      const next = { ...prev };

      for (const update of Object.values(liveUpdates)) {
        const existing = next[update.inverter_id] ?? [];
        const lastPoint = existing[existing.length - 1];
        if (lastPoint?.ts === update.ts) continue;

        const knownReading = latestRestRef.current[update.inverter_id];
        changed = true;
        const appended = [
          ...existing,
          {
            ts: update.ts,
            ac_power_kw: update.ac_power_kw,
            dc_power_kw: update.dc_power_kw,
            inverter_temp_c: knownReading?.inverter_temp_c ?? Number.NaN,
            expected_kw: update.expected_kw,
          },
        ];
        next[update.inverter_id] = appended.filter((p) => new Date(p.ts).getTime() >= cutoff);
      }

      return changed ? next : prev;
    });
  }, [liveUpdates, minutes]);

  return { history, latestRest, loading };
}
