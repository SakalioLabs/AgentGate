import { AgentGateError } from "./errors.js";
import type { StepRecord } from "./step.js";
import type { TaskRecord } from "./task.js";

export function assertUniqueStepIds(steps: readonly { id: string }[]): void {
  const seen = new Set<string>();
  for (const step of steps) {
    if (seen.has(step.id)) {
      throw new AgentGateError("duplicate_step_id", `Duplicate step id: ${step.id}`);
    }
    seen.add(step.id);
  }
}

export function assertNoDependencyCycles(steps: readonly { id: string; dependsOn: string[] }[]): void {
  const ids = new Set(steps.map((step) => step.id));
  for (const step of steps) {
    for (const dep of step.dependsOn) {
      if (!ids.has(dep)) {
        throw new AgentGateError("unknown_dependency", `Step ${step.id} depends on unknown step ${dep}`);
      }
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const byId = new Map(steps.map((step) => [step.id, step]));

  const visit = (id: string): void => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      throw new AgentGateError("dependency_cycle", `Dependency cycle includes ${id}`);
    }
    visiting.add(id);
    for (const dep of byId.get(id)?.dependsOn ?? []) visit(dep);
    visiting.delete(id);
    visited.add(id);
  };

  for (const step of steps) visit(step.id);
}

export function findTask(state: { tasks: TaskRecord[] }, taskId: string): TaskRecord {
  const task = state.tasks.find((candidate) => candidate.id === taskId);
  if (!task) throw new AgentGateError("task_not_found", `Task not found: ${taskId}`);
  return task;
}

export function findStep(task: TaskRecord, stepId: string): StepRecord {
  const step = task.steps.find((candidate) => candidate.id === stepId);
  if (!step) throw new AgentGateError("step_not_found", `Step not found: ${stepId}`);
  return step;
}

export function assertStepExecutable(task: TaskRecord, step: StepRecord): void {
  if (task.activeStep && task.activeStep !== step.id) {
    throw new AgentGateError("task_has_running_step", `Task already has active step ${task.activeStep}`);
  }
  if (!["PENDING", "CHANGES_REQUESTED", "INTERRUPTED"].includes(step.status)) {
    throw new AgentGateError("step_not_executable", `Step ${step.id} is ${step.status}`);
  }
  for (const dep of step.dependsOn) {
    const dependency = findStep(task, dep);
    if (dependency.status !== "APPROVED") {
      throw new AgentGateError("dependency_not_approved", `Step ${step.id} requires approved dependency ${dep}`);
    }
  }
}

export function assertPlanUpdateAllowed(task: TaskRecord, stepId: string): void {
  const step = findStep(task, stepId);
  if (["RUNNING", "READY_FOR_REVIEW", "APPROVED"].includes(step.status)) {
    throw new AgentGateError("step_locked", `Step ${stepId} cannot be modified while ${step.status}`);
  }
}

export function recoverInterruptedTasks(state: { tasks: TaskRecord[] }): number {
  let changed = 0;
  const now = new Date().toISOString();
  for (const task of state.tasks) {
    for (const step of task.steps) {
      if (step.status === "RUNNING") {
        step.status = "INTERRUPTED";
        step.updatedAt = now;
        changed += 1;
      }
    }
    if (task.activeStep) {
      task.status = "INTERRUPTED";
      task.activeStep = undefined;
      task.updatedAt = now;
    }
  }
  return changed;
}
