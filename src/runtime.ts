import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { ToolContext } from "@opencode-ai/plugin";
import type { AgentGateConfig } from "./config/schema.js";
import { loadConfig } from "./config/loader.js";
import type { TaskDefinition, TaskRecord } from "./domain/task.js";
import type { StepDefinition, StepRecord } from "./domain/step.js";
import { AgentGateError } from "./domain/errors.js";
import {
  assertNoDependencyCycles,
  assertPlanUpdateAllowed,
  assertStepExecutable,
  assertUniqueStepIds,
  deriveTaskStatus,
  findStep,
  findTask,
  stepDefinitionFromRecord,
} from "./domain/state-machine.js";
import { gitSnapshot, computeProjectId } from "./project/git.js";
import { projectContext } from "./project/context.js";
import { searchProject } from "./project/search.js";
import { readProjectFile } from "./project/read-file.js";
import { stateFile } from "./state/paths.js";
import { TaskStore } from "./state/store.js";
import { loadOrCreateRuntimeSecret, type RuntimeSecret } from "./project/secrets.js";
import type { OpenCodeAdapter, WorkerPromptResult, WorkerSession } from "./opencode/adapter.js";
import { FakeOpenCodeAdapter } from "./opencode/adapter.js";
import { collectStepEvidence } from "./evidence/collector.js";
import { collectDiff } from "./evidence/diff.js";
import { paginate } from "./evidence/pagination.js";
import { assertDiffHashUnchanged } from "./policy/drift-detector.js";
import { assertWorkerPathAllowed } from "./policy/tool-guard.js";
import { normalizeSubmitPayload, type WorkerSubmitPayload } from "./opencode/submit-tool.js";
import { normalizeBlockerPayload, type WorkerBlockerPayload } from "./opencode/blocker-tool.js";
import { buildWorkerPrompt } from "./opencode/worker-prompt.js";
import { runVerificationPlan, type VerificationResult } from "./verification/runner.js";

export type AgentGateRuntimeOptions = {
  root: string;
  config?: AgentGateConfig;
  adapter?: OpenCodeAdapter;
};

export type AgentGateToolContext = Pick<ToolContext, "sessionID" | "messageID" | "agent" | "directory" | "worktree">;

type WorkerStartResult = {
  status: "RUNNING";
  worker: WorkerSession & WorkerPromptResult;
};

type WorkerSubmitResult = {
  evidenceId: string;
  status: "READY_FOR_REVIEW" | "REVISION_REQUESTED";
  verification: VerificationResult[];
  diffHash: string;
  actualChangedFiles: string[];
  claimedChangedFiles: string[];
};

type SubmissionWaiter = {
  promise: Promise<WorkerSubmitResult>;
  resolve(value: WorkerSubmitResult): void;
};

export class AgentGateRuntime {
  readonly root: string;
  readonly projectId: string;
  readonly config: AgentGateConfig;
  readonly secret: RuntimeSecret;
  readonly store: TaskStore;
  private readonly adapter: OpenCodeAdapter;
  private readonly submissionWaiters = new Map<string, SubmissionWaiter>();

  private constructor(input: {
    root: string;
    projectId: string;
    config: AgentGateConfig;
    secret: RuntimeSecret;
    store: TaskStore;
    adapter: OpenCodeAdapter;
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
        workerSessionId: step.workerSessionId,
      })),
      evidenceCount: task.evidence.length,
      updatedAt: task.updatedAt,
    };
  }

  async updatePlan(taskId: string, steps: StepDefinition[]) {
    assertUniqueStepIds(steps);
    return this.store.update((state) => {
      const task = findTask(state, taskId);
      const merged = new Map(task.steps.map((step) => [step.id, stepDefinitionFromRecord(step)]));
      for (const step of steps) {
        const existing = task.steps.find((candidate) => candidate.id === step.id);
        if (existing) assertPlanUpdateAllowed(task, step.id);
        merged.set(step.id, step);
      }
      const candidatePlan = [...merged.values()];
      assertUniqueStepIds(candidatePlan);
      assertNoDependencyCycles(candidatePlan);

      const now = new Date().toISOString();
      for (const step of steps) {
        const existing = task.steps.find((candidate) => candidate.id === step.id);
        if (existing) {
          Object.assign(existing, step, { updatedAt: now });
        } else {
          task.steps.push({ ...step, status: "PENDING", attempts: 0, evidenceIds: [], updatedAt: now });
        }
      }
      task.status = deriveTaskStatus(task);
      task.updatedAt = now;
      return task;
    });
  }

  async executeStep(taskId: string, stepId: string, waitMs = 0): Promise<WorkerStartResult | WorkerSubmitResult> {
    const started = new Date().toISOString();
    let markedRunning = false;
    let attempt = 0;
    try {
      const runInput = await this.store.update((state) => {
        const task = findTask(state, taskId);
        const step = findStep(task, stepId);
        assertStepExecutable(task, step);
        step.status = "RUNNING";
        step.attempts += 1;
        step.startedAt = started;
        step.completedAt = undefined;
        step.diffHash = undefined;
        step.updatedAt = started;
        task.activeStep = step.id;
        task.status = deriveTaskStatus(task);
        task.updatedAt = started;
        attempt = step.attempts;
        markedRunning = true;
        return { task: structuredClone(task), step: structuredClone(step) };
      });

      const worker = await this.adapter.createWorkerSession({ taskId, stepId, attempt });
      const prompt = await this.adapter.sendWorkerPrompt({
        sessionId: worker.sessionId,
        taskId,
        stepId,
        prompt: buildWorkerPrompt(runInput.task, runInput.step),
        agent: this.config.worker.agent,
        model: this.config.worker.model,
      });

      await this.store.update((state) => {
        const task = findTask(state, taskId);
        const step = findStep(task, stepId);
        step.workerSessionId = worker.sessionId;
        step.messageId = prompt.messageId;
        step.updatedAt = new Date().toISOString();
        task.status = deriveTaskStatus(task);
        task.updatedAt = step.updatedAt;
      });

      const result: WorkerStartResult = { status: "RUNNING", worker: { ...worker, ...prompt } };
      if (waitMs <= 0) return result;
      const submitted = await Promise.race([this.waitForSubmission(taskId, stepId), delay(waitMs).then(() => undefined)]);
      return submitted ?? result;
    } catch (error) {
      if (markedRunning) await this.markStepFailed(taskId, stepId, error);
      throw error;
    }
  }

  async submitStep(payload: WorkerSubmitPayload, context: AgentGateToolContext): Promise<WorkerSubmitResult> {
    const input = normalizeSubmitPayload(payload);
    const { task, step } = await this.requireManagedStep(input.taskId, input.stepId, context, ["RUNNING", "REVISION_REQUESTED"]);
    const diff = await collectDiff(this.root, this.config.policy.maxDiffBytes);
    if (diff.changedFiles.length > this.config.policy.maxChangedFilesPerStep) {
      throw new AgentGateError("too_many_changed_files", `Step changed ${diff.changedFiles.length} files, above policy limit.`, {
        limit: this.config.policy.maxChangedFilesPerStep,
        changedFiles: diff.changedFiles,
      });
    }
    for (const changed of diff.changedFiles) {
      assertWorkerPathAllowed(changed, step.allowedPaths, step.forbiddenPaths);
    }
    const [verification, openCodeDiff] = await Promise.all([
      runVerificationPlan(this.root, step.verificationCommands, {
        timeoutMs: this.config.verification.defaultTimeoutMs,
        maxOutputBytes: this.config.verification.maxOutputBytes,
      }),
      this.adapter.getSessionDiff(context.sessionID).catch((error: unknown) => ({ error: error instanceof Error ? error.message : String(error) })),
    ]);
    const evidence = await collectStepEvidence(this.root, this.config, verification, input.summary);
    const allPassed = verification.every((result) => result.ok);
    const evidenceRecord = await this.store.addEvidence(task.id, {
      stepId: step.id,
      kind: allPassed ? "diff" : "verification",
      summary: allPassed ? input.summary : `Verification failed after worker submit: ${input.summary}`,
      data: {
        ...evidence,
        claimedChangedFiles: input.changedFiles,
        actualChangedFiles: diff.changedFiles,
        openCodeDiff,
      } as Record<string, unknown>,
    });

    const now = new Date().toISOString();
    await this.store.update((state) => {
      const nextTask = findTask(state, input.taskId);
      const nextStep = findStep(nextTask, input.stepId);
      nextStep.diffHash = evidence.diff.diffHash;
      nextStep.status = allPassed ? "READY_FOR_REVIEW" : "REVISION_REQUESTED";
      nextStep.completedAt = allPassed ? now : undefined;
      nextStep.updatedAt = now;
      nextTask.activeStep = allPassed ? undefined : nextStep.id;
      nextTask.cumulativeDiffHash = evidence.diff.diffHash;
      nextTask.status = deriveTaskStatus(nextTask);
      nextTask.updatedAt = now;
    });

    const result: WorkerSubmitResult = {
      evidenceId: evidenceRecord.id,
      status: allPassed ? "READY_FOR_REVIEW" : "REVISION_REQUESTED",
      verification,
      diffHash: evidence.diff.diffHash,
      actualChangedFiles: diff.changedFiles,
      claimedChangedFiles: input.changedFiles,
    };
    this.resolveSubmission(input.taskId, input.stepId, result);
    return result;
  }

  async blockStep(payload: WorkerBlockerPayload, context: AgentGateToolContext) {
    const input = normalizeBlockerPayload(payload);
    const { task, step } = await this.requireManagedStep(input.taskId, input.stepId, context, ["RUNNING", "REVISION_REQUESTED"]);
    const evidenceRecord = await this.store.addEvidence(task.id, {
      stepId: step.id,
      kind: "worker",
      summary: input.reason,
      data: { blocker: input.reason, sessionID: context.sessionID },
    });
    await this.store.update((state) => {
      const nextTask = findTask(state, input.taskId);
      const nextStep = findStep(nextTask, input.stepId);
      nextStep.status = "NEEDS_INPUT";
      nextStep.updatedAt = new Date().toISOString();
      nextTask.status = deriveTaskStatus(nextTask);
      nextTask.activeStep = undefined;
      nextTask.updatedAt = nextStep.updatedAt;
    });
    return { evidenceId: evidenceRecord.id, status: "NEEDS_INPUT" as const };
  }

  async reviewStep(input: {
    taskId: string;
    stepId: string;
    decision: "APPROVE" | "REVISE" | "REJECT";
    diffHash?: string;
    reviewerNote?: string;
    issues?: string[];
  }) {
    if (!input.diffHash) throw new AgentGateError("diff_hash_required", "Review decisions require the expected diffHash.");
    const currentHash = await assertDiffHashUnchanged(this.root, input.diffHash);
    if (input.decision === "REVISE") {
      const issues = input.issues?.map((issue) => issue.trim()).filter(Boolean) ?? [];
      if (issues.length === 0) throw new AgentGateError("revision_issues_required", "REVISE requires at least one structured issue.");
      const revision = await this.store.update((state) => {
        const task = findTask(state, input.taskId);
        const step = findStep(task, input.stepId);
        assertReviewableStep(step, currentHash);
        if (!step.workerSessionId) throw new AgentGateError("missing_worker_session", `Step ${step.id} has no worker session to revise.`);
        if (step.attempts >= step.maxAttempts) {
          throw new AgentGateError("max_attempts_reached", `Step ${step.id} reached maxAttempts=${step.maxAttempts}`);
        }
        const reviewedAt = new Date().toISOString();
        step.status = "REVISION_REQUESTED";
        step.review = {
          decision: "REVISE",
          reviewerNote: input.reviewerNote ?? "",
          issues,
          reviewedAt,
        };
        step.updatedAt = reviewedAt;
        task.status = deriveTaskStatus(task);
        task.updatedAt = reviewedAt;
        return { sessionId: step.workerSessionId, task: structuredClone(task), step: structuredClone(step) };
      });

      const prompt = await this.adapter.sendRevisionPrompt({
        sessionId: revision.sessionId,
        taskId: input.taskId,
        stepId: input.stepId,
        prompt: "",
        agent: this.config.worker.agent,
        model: this.config.worker.model,
        issues,
        reviewerNote: input.reviewerNote ?? "",
      });
      await this.store.update((state) => {
        const task = findTask(state, input.taskId);
        const step = findStep(task, input.stepId);
        step.status = "RUNNING";
        step.attempts += 1;
        step.messageId = prompt.messageId ?? step.messageId;
        step.completedAt = undefined;
        step.diffHash = undefined;
        step.updatedAt = new Date().toISOString();
        task.activeStep = step.id;
        task.status = deriveTaskStatus(task);
        task.updatedAt = step.updatedAt;
      });
      return { taskId: input.taskId, stepId: input.stepId, status: "RUNNING" as const, diffHash: currentHash };
    }

    return this.store.update((state) => {
      const task = findTask(state, input.taskId);
      const step = findStep(task, input.stepId);
      assertReviewableStep(step, currentHash);
      if (input.decision === "APPROVE") {
        step.status = "APPROVED";
        step.approvedDiffHash = currentHash;
      } else {
        step.status = "REJECTED";
      }
      step.review = {
        decision: input.decision,
        reviewerNote: input.reviewerNote ?? "",
        reviewedAt: new Date().toISOString(),
      };
      step.updatedAt = step.review.reviewedAt;
      task.activeStep = undefined;
      task.status = deriveTaskStatus(task);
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
      if (active?.workerSessionId) await this.adapter.abortSession(active.workerSessionId);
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

  async isManagedSession(sessionID: string): Promise<boolean> {
    const state = await this.store.load();
    return state.tasks.some((task) => task.steps.some((step) => step.workerSessionId === sessionID));
  }

  async statusSummary() {
    const state = await this.store.load();
    return {
      projectId: this.projectId,
      taskCount: state.tasks.length,
      activeTasks: state.tasks.filter((task) => task.activeStep).length,
      waitingReview: state.tasks.filter((task) => task.status === "WAITING_REVIEW").length,
      worker: {
        agent: this.config.worker.agent,
        model: this.config.worker.model,
      },
      policy: {
        maxChangedFilesPerStep: this.config.policy.maxChangedFilesPerStep,
        maxDiffBytes: this.config.policy.maxDiffBytes,
      },
    };
  }

  private async requireManagedStep(
    taskId: string,
    stepId: string,
    context: AgentGateToolContext,
    allowedStatuses: StepRecord["status"][],
  ): Promise<{ task: TaskRecord; step: StepRecord }> {
    await this.assertWorkspaceContext(context);
    const state = await this.store.load();
    const task = structuredClone(findTask(state, taskId));
    const step = findStep(task, stepId);
    if (!allowedStatuses.includes(step.status)) {
      throw new AgentGateError("step_not_accepting_worker_tool", `Step ${step.id} is ${step.status}.`);
    }
    if (task.activeStep !== step.id) {
      throw new AgentGateError("step_not_active", `Step ${step.id} is not the active AgentGate step.`);
    }
    if (!step.workerSessionId || step.workerSessionId !== context.sessionID) {
      throw new AgentGateError("worker_session_mismatch", "Worker tool call does not belong to the active AgentGate session.", {
        expected: step.workerSessionId,
        actual: context.sessionID,
      });
    }
    return { task, step };
  }

  private async assertWorkspaceContext(context: AgentGateToolContext): Promise<void> {
    if (!context.sessionID) throw new AgentGateError("missing_tool_session", "OpenCode tool context is missing sessionID.");
    const rootReal = await fs.realpath(this.root);
    const worktreeReal = await fs.realpath(context.worktree).catch(() => path.resolve(context.worktree));
    const rel = path.relative(rootReal, worktreeReal);
    if (rel !== "") {
      throw new AgentGateError("tool_context_worktree_mismatch", "OpenCode tool context worktree does not match this AgentGate runtime.", {
        expected: rootReal,
        actual: worktreeReal,
      });
    }
  }

  private waitForSubmission(taskId: string, stepId: string): Promise<WorkerSubmitResult> {
    const key = `${taskId}\0${stepId}`;
    let waiter = this.submissionWaiters.get(key);
    if (!waiter) {
      let resolve!: (value: WorkerSubmitResult) => void;
      const promise = new Promise<WorkerSubmitResult>((done) => {
        resolve = done;
      });
      waiter = { promise, resolve };
      this.submissionWaiters.set(key, waiter);
    }
    return waiter.promise;
  }

  private resolveSubmission(taskId: string, stepId: string, result: WorkerSubmitResult): void {
    const key = `${taskId}\0${stepId}`;
    const waiter = this.submissionWaiters.get(key);
    if (waiter) {
      waiter.resolve(result);
      this.submissionWaiters.delete(key);
    }
  }

  private async markStepFailed(taskId: string, stepId: string, error: unknown): Promise<void> {
    await this.store.update((state) => {
      const task = findTask(state, taskId);
      const step = findStep(task, stepId);
      const now = new Date().toISOString();
      step.status = "FAILED";
      step.updatedAt = now;
      task.activeStep = undefined;
      task.status = deriveTaskStatus(task);
      task.updatedAt = now;
      task.evidence.push({
        id: crypto.randomUUID(),
        taskId,
        stepId,
        kind: "system",
        createdAt: now,
        summary: "Worker start failed.",
        data: { error: error instanceof Error ? error.message : String(error) },
      });
    });
  }
}

function assertReviewableStep(step: StepRecord, currentHash: string): void {
  if (step.status !== "READY_FOR_REVIEW") {
    throw new AgentGateError("step_not_ready", `Step ${step.id} is ${step.status}, not READY_FOR_REVIEW.`);
  }
  if (!step.diffHash) {
    throw new AgentGateError("missing_step_diff_hash", `Step ${step.id} has no stored diff hash.`);
  }
  if (step.diffHash !== currentHash) {
    throw new AgentGateError("approval_hash_mismatch", "Step diff hash no longer matches current workspace diff.");
  }
}
