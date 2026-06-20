import type { AgentGateConfig } from "../config/schema.js";
import type { StepRecord } from "../domain/step.js";
import type { TaskRecord } from "../domain/task.js";
import { runVerificationPlan } from "../verification/runner.js";
import type { WorkerAdapter } from "./adapter.js";
import { buildWorkerPrompt } from "./worker-prompt.js";

export async function runWorkerStep(
  root: string,
  config: AgentGateConfig,
  adapter: WorkerAdapter,
  task: TaskRecord,
  step: StepRecord,
  waitMs: number,
) {
  const worker = await adapter.runStep({
    taskId: task.id,
    stepId: step.id,
    prompt: buildWorkerPrompt(task, step),
    agent: config.worker.agent,
    model: config.worker.model,
    waitMs,
  });
  const verification = worker.status === "completed"
    ? await runVerificationPlan(root, step.verificationCommands, {
        timeoutMs: config.verification.defaultTimeoutMs,
        maxOutputBytes: config.verification.maxOutputBytes,
      })
    : [];
  return { worker, verification };
}
