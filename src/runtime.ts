import type { AgentGateConfig } from "./config/schema.js";
import { loadConfig } from "./config/loader.js";
import type { TaskDefinition, TaskRecord } from "./domain/task.js";
import type { StepDefinition } from "./domain/step.js";
import { AgentGateError } from "./domain/errors.js";
import {
  assertNoDependencyCycles,
  assertPlanUpdateAllowed,
  assertStepExecutable,
  assertUniqueStepIds,
  findStep,
  findTask,
} from "./domain/state-machine.js";
import { gitSnapshot, computeProjectId } from "./project/git.js";
import { projectContext } from "./project/context.js";
import { searchProject } from "./project/search.js";
import { readProjectFile } from "./project/read-file.js";
import { stateFile } from "./state/paths.js";
import { TaskStore } from "./state/store.js";
import { loadOrCreateRuntimeSecret, type RuntimeSecret } from "./project/secrets.js";
import { runWorkerStep } from "./opencode/session-runner.js";
import type { WorkerAdapter } from "./opencode/adapter.js";
import { FakeOpenCodeAdapter } from "./opencode/adapter.js";
import { collectStepEvidence } from "./evidence/collector.js";
import { collectDiff } from "./evidence/diff.js";
import { paginate } from "./evidence/pagination.js";
import { assertDiffHashUnchanged } from "./policy/drift-detector.js";
import { assertWorkerPathAllowed } from "./policy/tool-guard.js";
import { normalizeSubmitPayload, type WorkerSubmitPayload } from "./opencode/submit-tool.js";
import { normalizeBlockerPayload, type WorkerBlockerPayload } from "./opencode/blocker-tool.js";

export type AgentGateRuntimeOptions = {
  root: string;
  config?: AgentGateConfig;
  adapter?: WorkerAdapter;
};

export class AgentGateRuntime {
  readonly root: string;
  readonly projectId: string;
  readonly config: AgentGateConfig;
  readonly secret: RuntimeSecret;
  readonly store: TaskStore;
  private readonly adapter: WorkerAdapter;

  private constructor(input: {
    root: string;
    projectId: string;
    config: AgentGateConfig;
    secret: RuntimeSecret;
    store: TaskStore;
    adapter: WorkerAdapter;
  }) {
    this.root = input.root;
    this.projectId = input.projectId;
    this.config = input.config;
    this.secret = input.secret;
    this.store = input.store;
    this.adapter = input.adapter;
  }

  static async create(options: AgentGateRuntimeOptions): Promise<AgentGateRuntime> {
    const config = options.config ?? (await loadConfig(options.root));
    const projectId = await computeProjectId(options.root);
    const secret = await loadOrCreateRuntimeSecret(projectId);
    const store = new TaskStore(await stateFile(projectId), projectId);
    await store.recoverInterrupted();
    return new AgentGateRuntime({
      root: options.root,
      projectId,
      config,
      secret,
      store,
      adapter: options.adapter ?? new FakeOpenCodeAdapter(),
    });
  }

  async projectContext(): Promise<Record<string, unknown>> {
    const state = await this.store.load();
    const pendingReviewCount = state.tasks.flatMap((task) => task.steps).filter((step) => step.status === "READY_FOR_REVIEW").length;
    return projectContext(this.root, this.projectId, this.config, pendingReviewCount);
  }

  async search(query: string, options: { glob?: string; maxResults?: number }) {
    return searchProject(this.root, query, options);
  }

  async readFile(input: { path: string; startLine?: number; endLine?: number }) {
    return readProjectFile(this.root, input.path, {
      startLine: input.startLine,
      endLine: input.endLine,
      maxLines: 400,
      maxBytes: 200000,
      blockSecrets: this.config.policy.blockSecretFiles,
    });
  }

  async createTask(definition: TaskDefinition): Promise<TaskRecord> {
    const snapshot = await gitSnapshot(this.root);
    if (this.config.policy.requireCleanWorktreeAtTaskStart && snapshot.status.trim()) {
      throw new AgentGateError("dirty_worktree", "Worktree must be clean before creating an AgentGate task.", {
        status: snapshot.status,
      });
    }
    return this.store.createTask(definition, {
      ...(snapshot.head ? { baseCommit: snapshot.head } : {}),
      status: snapshot.status,
      diffHash: snapshot.diffHash,
    });
  }

  async getTask(taskId: string, detail: "summary" | "full" = "summary") {
    const state = await this.store.load();
    const task = findTask(state, taskId);
    if (detail === "full") return task;
    return {
      id: task.id,
      title: task.title,
      status: task.status,
      activeStep: task.activeStep,
      steps: task.steps.map((step) => ({
        id: step.id,
        title: step.title,
        status: step.status,
        attempts: step.attempts,
        evidenceIds: step.evidenceIds,
        diffHash: step.diffHash,
      })),
      evidenceCount: task.evidence.length,
      updatedAt: task.updatedAt,
    };
  }

  async updatePlan(taskId: string, steps: StepDefinition[]) {
    assertUniqueStepIds(steps);
    assertNoDependencyCycles(steps);
    return this.store.update((state) => {
      const task = findTask(state, taskId);
      for (const step of steps) {
        const existing = task.steps.find((candidate) => candidate.id === step.id);
        if (existing) assertPlanUpdateAllowed(task, step.id);
      }
      const now = new Date().toISOString();
      for (const step of steps) {
        const existing = task.steps.find((candidate) => candidate.id === step.id);
        if (existing) {
          Object.assign(existing, step, { updatedAt: now });
        } else {
          task.steps.push({ ...step, status: "PENDING", attempts: 0, evidenceIds: [], updatedAt: now });
        }
      }
      task.updatedAt = now;
      return task;
    });
  }

  async executeStep(taskId: string, stepId: string, waitMs = 0) {
    const started = new Date().toISOString();
    const runInput = await this.store.update((state) => {
      const task = findTask(state, taskId);
      const step = findStep(task, stepId);
      assertStepExecutable(task, step);
      step.status = "RUNNING";
      step.attempts += 1;
      step.startedAt = started;
      step.updatedAt = started;
      task.status = "RUNNING";
      task.activeStep = step.id;
      task.updatedAt = started;
      return { task: structuredClone(task), step: structuredClone(step) };
    });

    const { worker, verification } = await runWorkerStep(this.root, this.config, this.adapter, runInput.task, runInput.step, waitMs);

    if (worker.status === "running") {
      await this.store.update((state) => {
        const task = findTask(state, taskId);
        const step = findStep(task, stepId);
        step.workerSessionId = worker.sessionId;
        step.messageId = worker.messageId;
        step.updatedAt = new Date().toISOString();
      });
      return { status: "RUNNING", worker };
    }

    const evidence = await collectStepEvidence(this.root, this.config, verification, worker.summary);
    const allPassed = verification.every((result) => result.ok);
    const evidenceRecord = await this.store.addEvidence(taskId, {
      stepId,
      kind: allPassed ? "diff" : "verification",
      summary: allPassed ? "Worker completed and verification passed." : "Worker completed but verification failed.",
      data: evidence as unknown as Record<string, unknown>,
    });
    await this.store.update((state) => {
      const task = findTask(state, taskId);
      const step = findStep(task, stepId);
      step.workerSessionId = worker.sessionId;
      step.messageId = worker.messageId;
      step.diffHash = evidence.diff.diffHash;
      step.status = allPassed ? "READY_FOR_REVIEW" : "CHANGES_REQUESTED";
      step.completedAt = new Date().toISOString();
      step.updatedAt = step.completedAt;
      task.status = allPassed ? "READY_FOR_REVIEW" : "RUNNING";
      task.activeStep = undefined;
      task.cumulativeDiffHash = evidence.diff.diffHash;
      task.updatedAt = step.completedAt;
    });
    return { status: allPassed ? "READY_FOR_REVIEW" : "CHANGES_REQUESTED", worker, verification, evidenceId: evidenceRecord.id };
  }

  async submitStep(payload: WorkerSubmitPayload) {
    const input = normalizeSubmitPayload(payload);
    const state = await this.store.load();
    const task = findTask(state, input.taskId);
    const step = findStep(task, input.stepId);
    for (const changed of input.changedFiles) {
      assertWorkerPathAllowed(changed, step.allowedPaths, step.forbiddenPaths);
    }
    const verification = await runWorkerStep(this.root, this.config, this.adapter, task, step, 1).then((result) => result.verification);
    const evidence = await collectStepEvidence(this.root, this.config, verification, input.summary);
    const allPassed = verification.every((result) => result.ok);
    const evidenceRecord = await this.store.addEvidence(task.id, {
      stepId: step.id,
      kind: "worker",
      summary: input.summary,
      data: evidence as unknown as Record<string, unknown>,
    });
    await this.store.update((nextState) => {
      const nextTask = findTask(nextState, input.taskId);
      const nextStep = findStep(nextTask, input.stepId);
      nextStep.diffHash = evidence.diff.diffHash;
      nextStep.status = allPassed ? "READY_FOR_REVIEW" : "CHANGES_REQUESTED";
      nextStep.completedAt = new Date().toISOString();
      nextStep.updatedAt = nextStep.completedAt;
      nextTask.status = allPassed ? "READY_FOR_REVIEW" : "RUNNING";
      nextTask.activeStep = undefined;
      nextTask.cumulativeDiffHash = evidence.diff.diffHash;
      nextTask.updatedAt = nextStep.completedAt;
    });
    return { evidenceId: evidenceRecord.id, status: allPassed ? "READY_FOR_REVIEW" : "CHANGES_REQUESTED" };
  }

  async blockStep(payload: WorkerBlockerPayload) {
    const input = normalizeBlockerPayload(payload);
    const evidenceRecord = await this.store.addEvidence(input.taskId, {
      stepId: input.stepId,
      kind: "worker",
      summary: input.reason,
      data: { blocker: input.reason },
    });
    await this.store.update((state) => {
      const task = findTask(state, input.taskId);
      const step = findStep(task, input.stepId);
      step.status = "INTERRUPTED";
      step.updatedAt = new Date().toISOString();
      task.status = "INTERRUPTED";
      task.activeStep = undefined;
      task.updatedAt = step.updatedAt;
    });
    return { evidenceId: evidenceRecord.id, status: "INTERRUPTED" };
  }

  async reviewStep(input: { taskId: string; stepId: string; decision: "APPROVE" | "REVISE" | "REJECT"; diffHash?: string; reviewerNote?: string }) {
    const currentHash = await assertDiffHashUnchanged(this.root, input.diffHash);
    return this.store.update((state) => {
      const task = findTask(state, input.taskId);
      const step = findStep(task, input.stepId);
      if (step.status !== "READY_FOR_REVIEW") {
        throw new AgentGateError("step_not_ready", `Step ${step.id} is ${step.status}, not READY_FOR_REVIEW.`);
      }
      if (input.decision === "APPROVE") {
        if (step.diffHash && step.diffHash !== currentHash) {
          throw new AgentGateError("approval_hash_mismatch", "Step diff hash no longer matches current workspace diff.");
        }
        step.status = "APPROVED";
        step.approvedDiffHash = currentHash;
      } else if (input.decision === "REVISE") {
        step.status = "CHANGES_REQUESTED";
      } else {
        step.status = "REJECTED";
      }
      step.review = {
        decision: input.decision,
        reviewerNote: input.reviewerNote ?? "",
        reviewedAt: new Date().toISOString(),
      };
      step.updatedAt = step.review.reviewedAt;
      task.status = task.steps.every((candidate) => candidate.status === "APPROVED") ? "COMPLETED" : "RUNNING";
      task.cumulativeDiffHash = currentHash;
      task.updatedAt = step.updatedAt;
      return { taskId: task.id, stepId: step.id, status: step.status, diffHash: currentHash };
    });
  }

  async getEvidence(taskId: string, options: { stepId?: string; cursor?: number; limit?: number }) {
    const state = await this.store.load();
    const task = findTask(state, taskId);
    const filtered = options.stepId ? task.evidence.filter((item) => item.stepId === options.stepId) : task.evidence;
    return paginate(filtered, options);
  }

  async cancelTask(taskId: string, reason = "") {
    return this.store.update(async (state) => {
      const task = findTask(state, taskId);
      const active = task.activeStep ? findStep(task, task.activeStep) : undefined;
      if (active?.workerSessionId) await this.adapter.abort(active.workerSessionId);
      const now = new Date().toISOString();
      task.status = "CANCELLED";
      task.activeStep = undefined;
      task.updatedAt = now;
      if (active) {
        active.status = "CANCELLED";
        active.updatedAt = now;
      }
      task.evidence.push({
        id: crypto.randomUUID(),
        taskId,
        stepId: active?.id ?? "task",
        kind: "system",
        createdAt: now,
        summary: reason || "Task cancelled.",
        data: { reason },
      });
      return { taskId, status: task.status };
    });
  }

  async currentDiff() {
    return collectDiff(this.root, this.config.policy.maxDiffBytes);
  }
}
