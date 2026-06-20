import type { AgentGateState } from "../domain/task.js";

export function migrateState(value: AgentGateState): AgentGateState {
  if (value.schemaVersion !== 1) {
    throw new Error(`Unsupported AgentGate state schema version ${String(value.schemaVersion)}`);
  }
  for (const task of value.tasks) {
    const taskStatus = task.status as string;
    if (taskStatus === "CREATED") task.status = "PLANNED";
    if (taskStatus === "READY_FOR_REVIEW") task.status = "WAITING_REVIEW";
    for (const step of task.steps) {
      if ((step.status as string) === "CHANGES_REQUESTED") step.status = "REVISION_REQUESTED";
    }
  }
  return value;
}
