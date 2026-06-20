import type { StepDefinition, StepRecord } from "./step.js";

export const TASK_STATUSES = [
  "PLANNED",
  "RUNNING",
  "WAITING_REVIEW",
  "NEEDS_INPUT",
  "INTERRUPTED",
  "STALE",
  "COMPLETED",
  "FAILED",
  "REJECTED",
  "CANCELLED",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export type TaskDefinition = {
  title: string;
  goal: string;
  context: string;
  architectureDecisions: string[];
  constraints: string[];
  acceptanceCriteria: string[];
  steps: StepDefinition[];
};

export type EvidenceRecord = {
  id: string;
  taskId: string;
  stepId: string;
  kind: "verification" | "diff" | "worker" | "review" | "system";
  createdAt: string;
  summary: string;
  data: Record<string, unknown>;
};

export type TaskRecord = Omit<TaskDefinition, "steps"> & {
  id: string;
  status: TaskStatus;
  baseCommit?: string | undefined;
  initialGitStatus: string;
  initialDiffHash: string;
  cumulativeDiffHash?: string | undefined;
  activeStep?: string | undefined;
  steps: StepRecord[];
  evidence: EvidenceRecord[];
  createdAt: string;
  updatedAt: string;
};

export type AgentGateState = {
  schemaVersion: 1;
  projectId: string;
  tasks: TaskRecord[];
  lastRuntime?: {
    startedAt: string;
    opencodeVersion?: string;
    agentgateVersion: string;
  };
};
