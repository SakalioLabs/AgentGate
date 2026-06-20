import type { StepRecord } from "../domain/step.js";
import type { TaskRecord } from "../domain/task.js";

export function buildWorkerPrompt(task: TaskRecord, step: StepRecord): string {
  return [
    `You are the OpenCode worker for AgentGate step ${step.id}.`,
    "",
    `Task: ${task.title}`,
    `Task goal: ${task.goal}`,
    `Step title: ${step.title}`,
    `Step goal: ${step.goal}`,
    `Scope: ${step.scope}`,
    "",
    "Allowed paths:",
    ...step.allowedPaths.map((item) => `- ${item}`),
    "",
    "Forbidden paths:",
    ...step.forbiddenPaths.map((item) => `- ${item}`),
    "",
    "Acceptance criteria:",
    ...step.acceptanceCriteria.map((item) => `- ${item}`),
    "",
    "When finished, call agentgate_submit_step from this same OpenCode session with a concise summary. changedFiles is only your claim; AgentGate will verify actual git diff paths. If blocked, call agentgate_block_step.",
  ].join("\n");
}
