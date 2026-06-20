import type { Plugin, PluginModule } from "@opencode-ai/plugin";
import { tool } from "@opencode-ai/plugin";
import { AgentGateRuntime } from "./runtime.js";
import { OpenCodeSessionAdapter } from "./opencode/adapter.js";
import { startMcpHttpServer, type RunningMcpTransport } from "./mcp/transport.js";
import { assertWorkerCommandAllowed } from "./policy/tool-guard.js";

const runtimes = new Map<string, { runtime: AgentGateRuntime; transport: RunningMcpTransport }>();

export const server: Plugin = async (input) => {
  const key = input.worktree;
  let record = runtimes.get(key);
  if (!record) {
    const runtime = await AgentGateRuntime.create({
      root: input.worktree,
      adapter: new OpenCodeSessionAdapter(input),
    });
    const transport = await startMcpHttpServer(runtime);
    record = { runtime, transport };
    runtimes.set(key, record);
  }

  return {
    async dispose() {
      const existing = runtimes.get(key);
      if (existing) {
        await existing.transport.close();
        runtimes.delete(key);
      }
    },
    tool: {
      agentgate_submit_step: tool({
        description: "Submit the current AgentGate worker step with changed file evidence.",
        args: {
          taskId: tool.schema.string().min(1),
          stepId: tool.schema.string().min(1),
          summary: tool.schema.string().min(1),
          changedFiles: tool.schema.array(tool.schema.string()).default([]),
        },
        async execute(args) {
          const result = await record.runtime.submitStep(args);
          return {
            title: "AgentGate step submitted",
            output: JSON.stringify(result, null, 2),
            metadata: result,
          };
        },
      }),
      agentgate_block_step: tool({
        description: "Mark the current AgentGate worker step as blocked or interrupted.",
        args: {
          taskId: tool.schema.string().min(1),
          stepId: tool.schema.string().min(1),
          reason: tool.schema.string().min(1),
        },
        async execute(args) {
          const result = await record.runtime.blockStep(args);
          return {
            title: "AgentGate step blocked",
            output: JSON.stringify(result, null, 2),
            metadata: result,
          };
        },
      }),
    },
    async "command.execute.before"(command) {
      assertWorkerCommandAllowed([command.command, ...command.arguments.split(/\s+/).filter(Boolean)]);
    },
  };
};

export default { server } satisfies PluginModule;
