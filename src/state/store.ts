import { randomUUID } from "node:crypto";
import type { AgentGateState, EvidenceRecord, TaskDefinition, TaskRecord } from "../domain/task.js";
import { assertNoDependencyCycles, assertUniqueStepIds, recoverInterruptedTasks } from "../domain/state-machine.js";
import { readJsonFile, writeJsonFileAtomic } from "./atomic-json.js";
import { migrateState } from "./migrations.js";

export class TaskStore {
  constructor(
    private readonly file: string,
    private readonly projectId: string,
  ) {}

  async load(): Promise<AgentGateState> {
    const state = await readJsonFile<AgentGateState>(this.file, {
      schemaVersion: 1,
      projectId: this.projectId,
      tasks: [],
    });
    return migrateState(state);
  }

  async save(state: AgentGateState): Promise<void> {
    await writeJsonFileAtomic(this.file, state);
  }

  async update<T>(fn: (state: AgentGateState) => T | Promise<T>): Promise<T> {
    const state = await this.load();
    const result = await fn(state);
    await this.save(state);
    return result;
  }

  async recoverInterrupted(): Promise<number> {
    return this.update((state) => recoverInterruptedTasks(state));
  }

  async createTask(definition: TaskDefinition, git: { baseCommit?: string; status: string; diffHash: string }): Promise<TaskRecord> {
    assertUniqueStepIds(definition.steps);
    assertNoDependencyCycles(definition.steps);
    const now = new Date().toISOString();
    const task: TaskRecord = {
      ...definition,
      id: randomUUID(),
      status: "CREATED",
      initialGitStatus: git.status,
      initialDiffHash: git.diffHash,
      cumulativeDiffHash: git.diffHash,
      steps: definition.steps.map((step) => ({
        ...step,
        status: "PENDING",
        attempts: 0,
        evidenceIds: [],
        updatedAt: now,
      })),
      evidence: [],
      createdAt: now,
      updatedAt: now,
    };
    if (git.baseCommit) task.baseCommit = git.baseCommit;
    await this.update((state) => {
      state.tasks.push(task);
    });
    return task;
  }

  async addEvidence(taskId: string, evidence: Omit<EvidenceRecord, "id" | "taskId" | "createdAt">): Promise<EvidenceRecord> {
    const record: EvidenceRecord = {
      ...evidence,
      id: randomUUID(),
      taskId,
      createdAt: new Date().toISOString(),
    };
    await this.update((state) => {
      const task = state.tasks.find((candidate) => candidate.id === taskId);
      if (!task) throw new Error(`Task not found: ${taskId}`);
      task.evidence.push(record);
      const step = task.steps.find((candidate) => candidate.id === evidence.stepId);
      if (step) step.evidenceIds.push(record.id);
      task.updatedAt = record.createdAt;
    });
    return record;
  }
}
