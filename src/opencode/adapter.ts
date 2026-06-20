import type { FileDiff, Session, SessionStatus as OpenCodeSessionStatus } from "@opencode-ai/sdk";
import type { PluginInput } from "@opencode-ai/plugin";
import { AgentGateError } from "../domain/errors.js";

export type WorkerSession = {
  sessionId: string;
  attempt: number;
  createdAt: string;
};

export type WorkerPromptInput = {
  sessionId: string;
  taskId: string;
  stepId: string;
  prompt: string;
  agent: string;
  model: string | null;
};

export type WorkerPromptResult = {
  messageId?: string | undefined;
  acceptedAt: string;
};

export type WorkerSessionStatus = {
  status: "idle" | "busy" | "retry" | "unknown";
  detail?: OpenCodeSessionStatus | undefined;
};

export interface OpenCodeAdapter {
  createWorkerSession(input: { taskId: string; stepId: string; attempt: number }): Promise<WorkerSession>;
  sendWorkerPrompt(input: WorkerPromptInput): Promise<WorkerPromptResult>;
  sendRevisionPrompt(input: WorkerPromptInput & { issues: string[]; reviewerNote: string }): Promise<WorkerPromptResult>;
  getSessionStatus(sessionId: string): Promise<WorkerSessionStatus>;
  getSessionDiff(sessionId: string): Promise<FileDiff[]>;
  abortSession(sessionId: string): Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function sdkData(result: unknown, operation: string): unknown {
  if (!isRecord(result)) return result;
  if ("error" in result && result.error !== undefined) {
    throw new AgentGateError("opencode_sdk_error", `OpenCode ${operation} failed.`, { error: result.error });
  }
  return "data" in result ? result.data : result;
}

function requireSession(value: unknown, operation: string): Session {
  if (!isRecord(value) || typeof value.id !== "string" || value.id.trim() === "") {
    throw new AgentGateError("opencode_missing_session_id", `OpenCode ${operation} did not return a session id.`, { value });
  }
  return value as Session;
}

function requireFileDiffs(value: unknown): FileDiff[] {
  if (!Array.isArray(value)) {
    throw new AgentGateError("opencode_invalid_diff", "OpenCode session.diff returned a non-array value.", { value });
  }
  return value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.file !== "string" ||
      typeof item.before !== "string" ||
      typeof item.after !== "string" ||
      typeof item.additions !== "number" ||
      typeof item.deletions !== "number"
    ) {
      throw new AgentGateError("opencode_invalid_diff", "OpenCode session.diff returned an invalid FileDiff item.", { item });
    }
    return item as FileDiff;
  });
}

function parseModelRef(value: string | null): { providerID: string; modelID: string } | undefined {
  if (!value) return undefined;
  const slash = value.indexOf("/");
  if (slash <= 0 || slash === value.length - 1) {
    throw new AgentGateError("invalid_worker_model", "worker.model must use provider/model syntax for OpenCode SDK prompts.", {
      model: value,
    });
  }
  return { providerID: value.slice(0, slash), modelID: value.slice(slash + 1) };
}

export class OpenCodeSessionAdapter implements OpenCodeAdapter {
  constructor(private readonly pluginInput: PluginInput) {}

  async createWorkerSession(input: { taskId: string; stepId: string; attempt: number }): Promise<WorkerSession> {
    const result = await this.pluginInput.client.session.create({
      body: {
        title: `AgentGate ${input.taskId}/${input.stepId} #${input.attempt}`,
      },
      query: { directory: this.pluginInput.worktree },
    });
    const session = requireSession(sdkData(result, "session.create"), "session.create");
    return {
      sessionId: session.id,
      attempt: input.attempt,
      createdAt: new Date().toISOString(),
    };
  }

  async sendWorkerPrompt(input: WorkerPromptInput): Promise<WorkerPromptResult> {
    return this.sendPrompt(input, input.prompt);
  }

  async sendRevisionPrompt(input: WorkerPromptInput & { issues: string[]; reviewerNote: string }): Promise<WorkerPromptResult> {
    const issues = input.issues.length ? input.issues.map((issue, index) => `${index + 1}. ${issue}`).join("\n") : "No structured issues supplied.";
    const prompt = [
      "AgentGate review requested revisions for the current step.",
      "",
      `Task: ${input.taskId}`,
      `Step: ${input.stepId}`,
      "",
      "Reviewer note:",
      input.reviewerNote || "(none)",
      "",
      "Issues:",
      issues,
      "",
      "Continue in this same session. After fixing the issues, call agentgate_submit_step again.",
    ].join("\n");
    return this.sendPrompt(input, prompt);
  }

  async getSessionStatus(sessionId: string): Promise<WorkerSessionStatus> {
    const result = await this.pluginInput.client.session.status({
      query: { directory: this.pluginInput.worktree },
    });
    const data = sdkData(result, "session.status");
    if (!isRecord(data)) return { status: "unknown" };
    const detail = data[sessionId] as OpenCodeSessionStatus | undefined;
    if (!detail || !isRecord(detail) || typeof detail.type !== "string") return { status: "unknown" };
    if (detail.type === "idle" || detail.type === "busy" || detail.type === "retry") return { status: detail.type, detail };
    return { status: "unknown", detail };
  }

  async getSessionDiff(sessionId: string): Promise<FileDiff[]> {
    const result = await this.pluginInput.client.session.diff({
      path: { id: sessionId },
      query: { directory: this.pluginInput.worktree },
    });
    return requireFileDiffs(sdkData(result, "session.diff"));
  }

  async abortSession(sessionId: string): Promise<void> {
    const result = await this.pluginInput.client.session.abort({
      path: { id: sessionId },
      query: { directory: this.pluginInput.worktree },
    });
    sdkData(result, "session.abort");
  }

  private async sendPrompt(input: WorkerPromptInput, prompt: string): Promise<WorkerPromptResult> {
    const model = parseModelRef(input.model);
    const result = await this.pluginInput.client.session.promptAsync({
      path: { id: input.sessionId },
      body: {
        agent: input.agent,
        ...(model ? { model } : {}),
        parts: [{ type: "text", text: prompt }],
      },
      query: { directory: this.pluginInput.worktree },
    });
    sdkData(result, "session.promptAsync");
    return { acceptedAt: new Date().toISOString() };
  }
}

export class FakeOpenCodeAdapter implements OpenCodeAdapter {
  public created: Array<{ taskId: string; stepId: string; attempt: number }> = [];
  public prompts: WorkerPromptInput[] = [];
  public revisions: Array<WorkerPromptInput & { issues: string[]; reviewerNote: string }> = [];
  public aborted: string[] = [];
  public diffs: FileDiff[] = [];
  public status: WorkerSessionStatus = { status: "idle" };

  constructor(
    private readonly onPrompt: (input: WorkerPromptInput) => Promise<WorkerPromptResult | void> | WorkerPromptResult | void = () => undefined,
  ) {}

  async createWorkerSession(input: { taskId: string; stepId: string; attempt: number }): Promise<WorkerSession> {
    this.created.push(input);
    return {
      sessionId: `fake-${input.taskId}-${input.stepId}-${input.attempt}`,
      attempt: input.attempt,
      createdAt: new Date().toISOString(),
    };
  }

  async sendWorkerPrompt(input: WorkerPromptInput): Promise<WorkerPromptResult> {
    this.prompts.push(input);
    return (await this.onPrompt(input)) ?? { acceptedAt: new Date().toISOString() };
  }

  async sendRevisionPrompt(input: WorkerPromptInput & { issues: string[]; reviewerNote: string }): Promise<WorkerPromptResult> {
    this.revisions.push(input);
    return { acceptedAt: new Date().toISOString() };
  }

  async getSessionStatus(_sessionId: string): Promise<WorkerSessionStatus> {
    return this.status;
  }

  async getSessionDiff(_sessionId: string): Promise<FileDiff[]> {
    return this.diffs;
  }

  async abortSession(sessionId: string): Promise<void> {
    this.aborted.push(sessionId);
  }
}
