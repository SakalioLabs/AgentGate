import type { AgentGateConfig } from "../config/schema.js";
import { collectDiff, type DiffEvidence } from "./diff.js";
import type { VerificationResult } from "../verification/runner.js";

export type StepEvidenceBundle = {
  diff: DiffEvidence;
  verification: VerificationResult[];
  workerSummary: string;
};

export async function collectStepEvidence(
  root: string,
  config: AgentGateConfig,
  verification: VerificationResult[],
  workerSummary: string,
): Promise<StepEvidenceBundle> {
  return {
    diff: await collectDiff(root, config.policy.maxDiffBytes),
    verification,
    workerSummary,
  };
}
