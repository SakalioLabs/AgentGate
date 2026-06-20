import { AgentGateError } from "./errors.js";
import type { StepDefinition, StepRecord } from "./step.js";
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
  if (!["PENDING", "REVISION_REQUESTED", "INTERRUPTED", "STALE", "FAILED"].includes(step.status)) {
    throw new AgentGateError("step_not_executable", `Step ${step.id} is ${step.status}`);
  }
  if (step.attempts >= step.maxAttempts) {
    throw new AgentGateError("max_attempts_reached", `Step ${step.id} reached maxAttempts=${step.maxAttempts}`);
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
  if (step.status !== "PENDING" || step.attempts > 0 || step.evidenceIds.length > 0 || step.review) {
    throw new AgentGateError("step_locked", `Step ${stepId} cannot be modified while ${step.status}`);
  }
}

export function stepDefinitionFromRecord(step: StepRecord): StepDefinition {
  return {
    id: step.id,
    title: step.title,
    goal: step.goal,
    scope: step.scope,
    allowedPaths: step.allowedPaths,
    forbiddenPaths: step.forbiddenPaths,
    acceptanceCriteria: step.acceptanceCriteria,
    verificationCommands: step.verificationCommands,
    dependsOn: step.dependsOn,
    maxAttempts: step.maxAttempts,
  };
}

export function deriveTaskStatus(task: TaskRecord): TaskRecord["status"] {
  if (task.status === "CANCELLED") return "CANCELLED";
  if (task.steps.every((step) => step.status === "APPROVED")) return "COMPLETED";
  if (task.steps.some((step) => step.status === "REJECTED")) return "REJECTED";
  if (task.steps.some((step) => step.status === "FAILED")) return "FAILED";
  if (task.steps.some((step) => step.status === "NEEDS_INPUT")) return "NEEDS_INPUT";
  if (task.steps.some((step) => step.status === "RUNNING" || step.status === "REVISION_REQUESTED")) return "RUNNING";
  if (task.steps.some((step) => step.status === "READY_FOR_REVIEW")) return "WAITING_REVIEW";
  if (task.steps.some((step) => step.status === "STALE")) return "STALE";
  if (task.steps.some((step) => step.status === "INTERRUPTED")) return "INTERRUPTED";
  return "PLANNED";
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
    } else {
      task.status = deriveTaskStatus(task);
    }
  }
  return changed;
}
