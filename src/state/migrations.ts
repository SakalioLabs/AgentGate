import type { AgentGateState } from "../domain/task.js";

export function migrateState(value: AgentGateState): AgentGateState {
  if (value.schemaVersion !== 1) {
    throw new Error(`Unsupported AgentGate state schema version ${String(value.schemaVersion)}`);
  }
  return value;
}
