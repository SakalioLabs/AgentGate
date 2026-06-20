import { AgentGateError } from "../domain/errors.js";
import { gitSnapshot } from "../project/git.js";

export async function assertDiffHashUnchanged(root: string, expected: string | undefined): Promise<string> {
  const snapshot = await gitSnapshot(root);
  if (expected && snapshot.diffHash !== expected) {
    throw new AgentGateError("diff_drift", "Workspace diff hash changed since the last approved checkpoint.", {
      expected,
      actual: snapshot.diffHash,
    });
  }
  return snapshot.diffHash;
}
