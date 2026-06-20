import type { PluginInput } from "@opencode-ai/plugin";

export type WorkerRunInput = {
  taskId: string;
  stepId: string;
  prompt: string;
  agent: string;
  model: string | null;
  waitMs: number;
};

export type WorkerRunResult = {
  sessionId: string;
  messageId?: string;
  status: "running" | "completed" | "blocked" | "failed";
  summary: string;
};

export interface WorkerAdapter {
  runStep(input: WorkerRunInput): Promise<WorkerRunResult>;
  abort(sessionId: string): Promise<void>;
}

export class OpenCodeSessionAdapter implements WorkerAdapter {
  constructor(private readonly pluginInput: PluginInput) {}

  async runStep(input: WorkerRunInput): Promise<WorkerRunResult> {
    const client = this.pluginInput.client as Record<string, any>;
    const created =
      client.v2?.session?.create
        ? await client.v2.session.create({ body: { title: `AgentGate ${input.stepId}`, workspace: this.pluginInput.worktree } })
        : client.session?.create
          ? await client.session.create({ directory: this.pluginInput.worktree, title: `AgentGate ${input.stepId}` })
          : { id: `agentgate-${input.stepId}` };
    const sessionId = String(created?.id ?? created?.data?.id ?? created?.sessionID ?? `agentgate-${input.stepId}`);
    const promptBody: Record<string, unknown> = {
      sessionID: sessionId,
      message: input.prompt,
      agent: input.agent,
    };
    if (input.model) promptBody.model = input.model;
    if (client.v2?.session?.prompt) {
      await client.v2.session.prompt({ sessionID: sessionId, body: promptBody });
    } else if (client.session?.promptAsync) {
      await client.session.promptAsync(promptBody);
    } else if (client.session?.prompt) {
      await client.session.prompt(promptBody);
    }
    return {
      sessionId,
      status: input.waitMs > 0 ? "completed" : "running",
      summary: input.waitMs > 0 ? "OpenCode prompt accepted; completion should be confirmed through submit tool evidence." : "OpenCode worker started.",
    };
  }

  async abort(sessionId: string): Promise<void> {
    const client = this.pluginInput.client as Record<string, any>;
    if (client.v2?.session?.abort) await client.v2.session.abort({ sessionID: sessionId });
    else if (client.session?.abort) await client.session.abort({ sessionID: sessionId });
  }
}

export class FakeOpenCodeAdapter implements WorkerAdapter {
  public runs: WorkerRunInput[] = [];

  constructor(private readonly handler: (input: WorkerRunInput) => Promise<WorkerRunResult> | WorkerRunResult = (input) => ({
    sessionId: `fake-${input.stepId}`,
    status: "completed",
    summary: "Fake worker completed.",
  })) {}

  async runStep(input: WorkerRunInput): Promise<WorkerRunResult> {
    this.runs.push(input);
    return this.handler(input);
  }

  async abort(_sessionId: string): Promise<void> {}
}
