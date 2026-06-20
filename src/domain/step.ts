export const STEP_STATUSES = [
  "PENDING",
  "RUNNING",
  "NEEDS_INPUT",
  "READY_FOR_REVIEW",
  "REVISION_REQUESTED",
  "APPROVED",
  "REJECTED",
  "FAILED",
  "INTERRUPTED",
  "CANCELLED",
  "STALE",
] as const;

export type StepStatus = (typeof STEP_STATUSES)[number];

export type VerificationCommand = readonly [string, ...string[]];

export type StepDefinition = {
  id: string;
  title: string;
  goal: string;
  scope: string;
  allowedPaths: string[];
  forbiddenPaths: string[];
  acceptanceCriteria: string[];
  verificationCommands: VerificationCommand[];
  dependsOn: string[];
  maxAttempts: number;
};

export type StepRecord = StepDefinition & {
  status: StepStatus;
  attempts: number;
  workerSessionId?: string | undefined;
  messageId?: string | undefined;
  evidenceIds: string[];
  diffHash?: string | undefined;
  approvedDiffHash?: string | undefined;
  review?: {
    decision: "APPROVE" | "REVISE" | "REJECT";
    reviewerNote: string;
    issues?: string[] | undefined;
    reviewedAt: string;
  } | undefined;
  startedAt?: string | undefined;
  completedAt?: string | undefined;
  updatedAt: string;
};
