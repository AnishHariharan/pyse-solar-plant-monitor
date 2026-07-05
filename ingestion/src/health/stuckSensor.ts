import db from "../db/database";

const BUFFER_SIZE = 6;
const buffers = new Map<string, number[]>();

const setStuckSinceStmt = db.prepare(`
  UPDATE env_latest SET stuck_since = ? WHERE plant_id = ? AND stuck_since IS NULL
`);

const clearStuckSinceStmt = db.prepare(`
  UPDATE env_latest SET stuck_since = NULL WHERE plant_id = ?
`);

export function checkStuck(plantId: string, irradiance: number): boolean {
  const buffer = buffers.get(plantId) ?? [];
  buffer.push(irradiance);
  if (buffer.length > BUFFER_SIZE) {
    buffer.shift();
  }
  buffers.set(plantId, buffer);

  if (buffer.length < BUFFER_SIZE) {
    return false;
  }

  const allEqual = buffer.every((value) => value === buffer[0]);

  if (allEqual) {
    setStuckSinceStmt.run(new Date().toISOString(), plantId);
    return true;
  }

  clearStuckSinceStmt.run(plantId);
  return false;
}
