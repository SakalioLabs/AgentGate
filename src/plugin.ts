import type { Plugin, PluginModule } from "@opencode-ai/plugin";
import { tool } from "@opencode-ai/plugin";
import { AgentGateRuntime } from "./runtime.js";
import { OpenCodeSessionAdapter } from "./opencode/adapter.js";
import { startMcpHttpServer, type RunningMcpTransport } from "./mcp/transport.js";
import { assertWorkerToolCallAllowed } from "./policy/tool-guard.js";
import { connectionInfo } from "./setup/connection-info.js";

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
    await input.client.app
      .log({
        body: {
          service: "agentgate",
          level: "info",
          message: "AgentGate runtime started.",
          extra: {
            projectId: runtime.projectId,
            mcpUrl: transport.url,
          },
        },
        query: { directory: input.worktree },
      })
      .catch(() => undefined);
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
      agentgate_setup: tool({
        description: "Return AgentGate local setup and MCP connection information for this project.",
        args: {},
        async execute() {
          const info = connectionInfo(record.runtime, record.transport.port);
          return {
            title: "AgentGate setup",
            output: JSON.stringify(info, null, 2),
            metadata: info,
          };
        },
      }),
      agentgate_status: tool({
        description: "Return AgentGate runtime, task, worker, and MCP status for this project.",
        args: {},
        async execute() {
          const status = {
            ...(await record.runtime.statusSummary()),
            mcp: {
              localUrl: record.transport.url,
              setupUrl: connectionInfo(record.runtime, record.transport.port).setupUrl,
              publicUrl: record.runtime.config.mcp.publicUrl,
            },
          };
          return {
            title: "AgentGate status",
            output: JSON.stringify(status, null, 2),
            metadata: status,
          };
        },
      }),
      agentgate_submit_step: tool({
        description: "Submit the current AgentGate worker step from the active managed OpenCode session.",
        args: {
          taskId: tool.schema.string().min(1),
          stepId: tool.schema.string().min(1),
          summary: tool.schema.string().min(1),
          changedFiles: tool.schema.array(tool.schema.string()).default([]),
        },
        async execute(args, context) {
          const result = await record.runtime.submitStep(args, context);
          return {
            title: "AgentGate step submitted",
            output: JSON.stringify(result, null, 2),
            metadata: result,
          };
        },
      }),
      agentgate_block_step: tool({
        description: "Mark the current AgentGate worker step as needing supervisor input.",
        args: {
          taskId: tool.schema.string().min(1),
          stepId: tool.schema.string().min(1),
          reason: tool.schema.string().min(1),
        },
        async execute(args, context) {
          const result = await record.runtime.blockStep(args, context);
          return {
            title: "AgentGate step needs input",
            output: JSON.stringify(result, null, 2),
            metadata: result,
          };
        },
      }),
    },
    async "tool.execute.before"(hook, output) {
      if (await record.runtime.isManagedSession(hook.sessionID)) {
        assertWorkerToolCallAllowed(hook.tool, output.args);
      }
    },
    async "tool.execute.after"() {
      return;
    },
  };
};

export default { server } satisfies PluginModule;
