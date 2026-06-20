import { describe, expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { AgentGateRuntime } from "../../src/runtime.js";
import { FakeOpenCodeAdapter } from "../../src/opencode/adapter.js";
import { createGitProject, withDataDir } from "../helpers.js";

describe("AgentGate workflow", () => {
  test("executes one fake worker step, stores evidence, and approves by hash", async () => {
    await withDataDir(async () => {
      const root = await createGitProject();
      const runtime = await AgentGateRuntime.create({
        root,
        adapter: new FakeOpenCodeAdapter(async (input) => {
          await mkdir(path.join(root, "src"), { recursive: true });
          await writeFile(path.join(root, "src", "worker-output.txt"), `step=${input.stepId}\n`);
          return { sessionId: "fake-session", status: "completed", summary: "Wrote worker output." };
        }),
      });
      const task = await runtime.createTask({
        title: "Write output",
        goal: "Create a worker output file.",
        context: "",
        architectureDecisions: [],
        constraints: [],
        acceptanceCriteria: ["File exists"],
        steps: [
          {
            id: "step-1",
            title: "Write file",
            goal: "Write output file",
            scope: "src",
            allowedPaths: ["src"],
            forbiddenPaths: [],
            acceptanceCriteria: ["src/worker-output.txt exists"],
            verificationCommands: [["node", "--version"]],
            dependsOn: [],
            maxAttempts: 2,
          },
        ],
      });
      const executed = await runtime.executeStep(task.id, "step-1", 1000);
      expect(executed.status).toBe("READY_FOR_REVIEW");
      const full = await runtime.getTask(task.id, "full");
      const diffHash = (full as any).steps[0].diffHash;
      expect(diffHash).toHaveLength(64);
      const review = await runtime.reviewStep({ taskId: task.id, stepId: "step-1", decision: "APPROVE", diffHash });
      expect(review.status).toBe("APPROVED");
      const evidence = await runtime.getEvidence(task.id, { limit: 10 });
      expect(evidence.total).toBe(1);
    });
  });
});
