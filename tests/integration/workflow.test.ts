import { describe, expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { AgentGateRuntime } from "../../src/runtime.js";
import { FakeOpenCodeAdapter } from "../../src/opencode/adapter.js";
import { createGitProject, toolContext, withDataDir } from "../helpers.js";

describe("AgentGate workflow", () => {
  test("starts one fake worker session, accepts submit evidence, and approves by hash", async () => {
    await withDataDir(async () => {
      const root = await createGitProject();
      const adapter = new FakeOpenCodeAdapter(async (input) => {
        await mkdir(path.join(root, "src"), { recursive: true });
        await writeFile(path.join(root, "src", "worker-output.txt"), `step=${input.stepId}\n`);
        return { messageId: "fake-message", acceptedAt: new Date().toISOString() };
      });
      const runtime = await AgentGateRuntime.create({
        root,
        adapter,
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
      expect(executed.status).toBe("RUNNING");
      if (executed.status !== "RUNNING") throw new Error("expected running worker");
      expect(adapter.created).toHaveLength(1);
      expect(adapter.prompts).toHaveLength(1);
      const sessionId = executed.worker.sessionId;
      const submitted = await runtime.submitStep(
        {
          taskId: task.id,
          stepId: "step-1",
          summary: "Wrote worker output.",
          changedFiles: ["worker-claimed-file.txt"],
        },
        toolContext(root, sessionId),
      );
      expect(submitted.status).toBe("READY_FOR_REVIEW");
      expect(submitted.actualChangedFiles).toEqual(["src/worker-output.txt"]);
      expect(adapter.created).toHaveLength(1);
      const full = await runtime.getTask(task.id, "full");
      const diffHash = (full as any).steps[0].diffHash;
      expect(diffHash).toHaveLength(64);
      const review = await runtime.reviewStep({ taskId: task.id, stepId: "step-1", decision: "APPROVE", diffHash });
      expect(review.status).toBe("APPROVED");
      const evidence = await runtime.getEvidence(task.id, { limit: 10 });
      expect(evidence.total).toBe(1);
    });
  });

  test("rejects submit_step from a different OpenCode session", async () => {
    await withDataDir(async () => {
      const root = await createGitProject();
      const runtime = await AgentGateRuntime.create({ root, adapter: new FakeOpenCodeAdapter() });
      const task = await runtime.createTask({
        title: "Session identity",
        goal: "Validate submit session.",
        context: "",
        architectureDecisions: [],
        constraints: [],
        acceptanceCriteria: [],
        steps: [
          {
            id: "step-1",
            title: "Step",
            goal: "Goal",
            scope: ".",
            allowedPaths: ["."],
            forbiddenPaths: [],
            acceptanceCriteria: [],
            verificationCommands: [["node", "--version"]],
            dependsOn: [],
            maxAttempts: 2,
          },
        ],
      });
      await runtime.executeStep(task.id, "step-1");
      await expect(
        runtime.submitStep(
          { taskId: task.id, stepId: "step-1", summary: "Wrong session.", changedFiles: [] },
          toolContext(root, "not-the-worker-session"),
        ),
      ).rejects.toThrow("Worker tool call does not belong");
    });
  });

  test("uses real git diff paths instead of worker-reported changedFiles", async () => {
    await withDataDir(async () => {
      const root = await createGitProject();
      const adapter = new FakeOpenCodeAdapter(async () => {
        await writeFile(path.join(root, "outside.txt"), "outside scope\n");
      });
      const runtime = await AgentGateRuntime.create({ root, adapter });
      const task = await runtime.createTask({
        title: "Scope",
        goal: "Reject out-of-scope changes.",
        context: "",
        architectureDecisions: [],
        constraints: [],
        acceptanceCriteria: [],
        steps: [
          {
            id: "step-1",
            title: "Step",
            goal: "Goal",
            scope: "src",
            allowedPaths: ["src"],
            forbiddenPaths: [],
            acceptanceCriteria: [],
            verificationCommands: [["node", "--version"]],
            dependsOn: [],
            maxAttempts: 2,
          },
        ],
      });
      const executed = await runtime.executeStep(task.id, "step-1");
      if (executed.status !== "RUNNING") throw new Error("expected running worker");
      await expect(
        runtime.submitStep(
          { taskId: task.id, stepId: "step-1", summary: "Claimed only src changed.", changedFiles: ["src/fake.ts"] },
          toolContext(root, executed.worker.sessionId),
        ),
      ).rejects.toThrow("outside step scope");
    });
  });

  test("sends revisions to the existing worker session without creating a new worker", async () => {
    await withDataDir(async () => {
      const root = await createGitProject();
      const adapter = new FakeOpenCodeAdapter(async () => {
        await writeFile(path.join(root, "src", "index.ts"), "export const ok = 'ready';\n");
      });
      const runtime = await AgentGateRuntime.create({ root, adapter });
      const task = await runtime.createTask({
        title: "Revise",
        goal: "Request revision.",
        context: "",
        architectureDecisions: [],
        constraints: [],
        acceptanceCriteria: [],
        steps: [
          {
            id: "step-1",
            title: "Step",
            goal: "Goal",
            scope: "src",
            allowedPaths: ["src"],
            forbiddenPaths: [],
            acceptanceCriteria: [],
            verificationCommands: [["node", "--version"]],
            dependsOn: [],
            maxAttempts: 3,
          },
        ],
      });
      const executed = await runtime.executeStep(task.id, "step-1");
      if (executed.status !== "RUNNING") throw new Error("expected running worker");
      const submitted = await runtime.submitStep(
        { taskId: task.id, stepId: "step-1", summary: "Ready for review.", changedFiles: [] },
        toolContext(root, executed.worker.sessionId),
      );
      const review = await runtime.reviewStep({
        taskId: task.id,
        stepId: "step-1",
        decision: "REVISE",
        diffHash: submitted.diffHash,
        reviewerNote: "Tighten the output.",
        issues: ["Use a boolean export instead of a string."],
      });
      expect(review.status).toBe("RUNNING");
      expect(adapter.created).toHaveLength(1);
      expect(adapter.revisions).toHaveLength(1);
      const full = await runtime.getTask(task.id, "full");
      expect((full as any).steps[0].attempts).toBe(2);
      expect((full as any).steps[0].workerSessionId).toBe(executed.worker.sessionId);
    });
  });

  test("validates updatePlan against the merged full step graph", async () => {
    await withDataDir(async () => {
      const root = await createGitProject();
      const runtime = await AgentGateRuntime.create({ root });
      const task = await runtime.createTask({
        title: "Plan",
        goal: "Validate merged graph.",
        context: "",
        architectureDecisions: [],
        constraints: [],
        acceptanceCriteria: [],
        steps: [
          {
            id: "a",
            title: "A",
            goal: "A",
            scope: ".",
            allowedPaths: ["."],
            forbiddenPaths: [],
            acceptanceCriteria: [],
            verificationCommands: [["node", "--version"]],
            dependsOn: [],
            maxAttempts: 2,
          },
          {
            id: "b",
            title: "B",
            goal: "B",
            scope: ".",
            allowedPaths: ["."],
            forbiddenPaths: [],
            acceptanceCriteria: [],
            verificationCommands: [["node", "--version"]],
            dependsOn: ["a"],
            maxAttempts: 2,
          },
        ],
      });
      await expect(
        runtime.updatePlan(task.id, [
          {
            id: "a",
            title: "A",
            goal: "A",
            scope: ".",
            allowedPaths: ["."],
            forbiddenPaths: [],
            acceptanceCriteria: [],
            verificationCommands: [["node", "--version"]],
            dependsOn: ["b"],
            maxAttempts: 2,
          },
        ]),
      ).rejects.toThrow("Dependency cycle");
    });
  });
});
