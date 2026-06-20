export type WorkerBlockerPayload = {
  taskId: string;
  stepId: string;
  reason: string;
};

export function normalizeBlockerPayload(value: WorkerBlockerPayload): WorkerBlockerPayload {
  return {
    taskId: value.taskId,
    stepId: value.stepId,
    reason: value.reason.trim(),
  };
}
