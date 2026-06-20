export type WorkerSubmitPayload = {
  taskId: string;
  stepId: string;
  summary: string;
  changedFiles: string[];
};

export function normalizeSubmitPayload(value: WorkerSubmitPayload): WorkerSubmitPayload {
  return {
    taskId: value.taskId,
    stepId: value.stepId,
    summary: value.summary.trim(),
    changedFiles: value.changedFiles.map((file) => file.replace(/\\/g, "/")),
  };
}
