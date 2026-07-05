import type { Express } from "express";
import {
  getAllInverterLatest,
  getEnvLatest,
  getInverterLatest,
  getInverterHistoryWithExpected,
} from "../db/repo";
import { classify } from "../health/classify";

const DEFAULT_HISTORY_MINUTES = 60;

const PLANT_METADATA = {
  plant_id: "PLANT-001",
  name: "Bingham Solar Farm",
  nameplate_capacity_kw: 4000,
  inverter_nameplate_kw: 500,
  inverters: 8,
};

export function attachRoutes(app: Express): void {
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  app.get("/api/plants/:plantId", (_req, res) => {
    res.json(PLANT_METADATA);
  });

  app.get("/api/plants/:plantId/overview", (req, res) => {
    const { plantId } = req.params;
    const inverters = getAllInverterLatest(plantId);
    const envLatest = getEnvLatest(plantId);

    let totalAcKw = 0;
    let totalExpectedKw = 0;

    const inverterSummaries = inverters.map((inverter) => {
      const health = classify(inverter.inverter_id, plantId);
      totalAcKw += inverter.ac_power_kw;
      totalExpectedKw += health.expected_kw;
      return {
        inverter_id: inverter.inverter_id,
        ac_power_kw: inverter.ac_power_kw,
        status: health.status,
        performance_ratio: health.performance_ratio,
        last_seen: inverter.received_at,
      };
    });

    res.json({
      total_ac_kw: totalAcKw,
      total_expected_kw: totalExpectedKw,
      plant_performance_ratio: totalExpectedKw > 0 ? totalAcKw / totalExpectedKw : null,
      env: {
        poa_irradiance: envLatest?.poa_irradiance_w_m2 ?? null,
        module_temp: envLatest?.module_temp_c ?? null,
        stuck: envLatest !== null && envLatest.stuck_since !== null,
      },
      inverters: inverterSummaries,
    });
  });

  app.get("/api/inverters/:inverterId", (req, res) => {
    const { inverterId } = req.params;
    const row = getInverterLatest(inverterId);

    if (row === null) {
      res.status(404).json({ error: "inverter_not_found" });
      return;
    }

    const health = classify(inverterId, "PLANT-001");
    res.json({ ...row, ...health });
  });

  app.get("/api/inverters/:inverterId/history", (req, res) => {
    const { inverterId } = req.params;
    const minutesParam = Number(req.query.minutes);
    const minutes = Number.isFinite(minutesParam) && minutesParam > 0 ? minutesParam : DEFAULT_HISTORY_MINUTES;

    const history = getInverterHistoryWithExpected(inverterId, minutes);
    res.json(
      history.map((reading) => ({
        ts: reading.ts,
        ac_power_kw: reading.ac_power_kw,
        dc_power_kw: reading.dc_power_kw,
        inverter_temp_c: reading.inverter_temp_c,
        expected_kw: reading.expected_kw,
      })),
    );
  });

  app.get("/api/env/latest", (_req, res) => {
    const row = getEnvLatest("PLANT-001");

    if (row === null) {
      res.status(404).json({ error: "env_not_found" });
      return;
    }

    res.json(row);
  });

  app.get("/healthz", (_req, res) => {
    res.json({ ok: true });
  });
}
