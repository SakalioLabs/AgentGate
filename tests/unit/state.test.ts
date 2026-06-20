import { describe, expect, test } from "bun:test";
import { TaskStore } from "../../src/state/store.js";
import { stateFile } from "../../src/state/paths.js";
import { assertNoDependencyCycles } from "../../src/domain/state-machine.js";
import { withDataDir } from "../helpers.js";

describe("state", () => {
  test("detects cyclic dependencies", () => {
    expect(() =>
      assertNoDependencyCycles([
        { id: "a", dependsOn: ["b"] },
        { id: "b", dependsOn: ["a"] },
      ]),
    ).toThrow("Dependency cycle");
  });

  test("recovers running steps as interrupted", async () => {
    await withDataDir(async () => {
      const store = new TaskStore(await stateFile("project"), "project");
      const task = await store.createTask(
        {
          title: "Task",
          goal: "Goal",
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
        },
        { status: "", diffHash: "base" },
      );
      await store.update((state) => {
        state.tasks[0]!.status = "RUNNING";
        state.tasks[0]!.activeStep = "step-1";
        state.tasks[0]!.steps[0]!.status = "RUNNING";
      });
      expect(await store.recoverInterrupted()).toBe(1);
      const recovered = await store.load();
      expect(recovered.tasks[0]!.status).toBe("INTERRUPTED");
      expect(recovered.tasks[0]!.steps[0]!.status).toBe("INTERRUPTED");
      expect(task.id).toBeTruthy();
    });
  });
});
