import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { AgentGateRuntime } from "../runtime.js";
import { textResult, errorResult } from "./result.js";
import { VerificationCommandsSchema } from "../verification/command-schema.js";
import type { TaskDefinition } from "../domain/task.js";
import type { StepDefinition } from "../domain/step.js";

const StepDefinitionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  goal: z.string().min(1),
  scope: z.string().min(1),
  allowedPaths: z.array(z.string()).default(["."]),
  forbiddenPaths: z.array(z.string()).default([]),
  acceptanceCriteria: z.array(z.string()).default([]),
  verificationCommands: VerificationCommandsSchema.default([]),
  dependsOn: z.array(z.string()).default([]),
  maxAttempts: z.number().int().min(1).max(20).default(3),
});

const TaskDefinitionSchema = z.object({
  title: z.string().min(1),
  goal: z.string().min(1),
  context: z.string().default(""),
  architectureDecisions: z.array(z.string()).default([]),
  constraints: z.array(z.string()).default([]),
  acceptanceCriteria: z.array(z.string()).default([]),
  steps: z.array(StepDefinitionSchema).min(1),
});

function registerTool(server: McpServer, name: string, options: Record<string, unknown>, handler: (args: any) => Promise<unknown>) {
  const wrapped = async (args: any) => {
    try {
      return await handler(args ?? {});
    } catch (error) {
      return errorResult(error);
    }
  };
  const mcp = server as any;
  if (typeof mcp.registerTool === "function") {
    mcp.registerTool(name, options, wrapped);
  } else if (typeof mcp.tool === "function") {
    mcp.tool(name, options.description ?? name, options.inputSchema ?? {}, wrapped);
  } else {
    throw new Error("Unsupported MCP SDK: no tool registration API available.");
  }
}

export function createAgentGateMcpServer(runtime: AgentGateRuntime): McpServer {
  const server = new McpServer(
    {
      name: "agentgate",
      version: "0.1.0",
    },
    {
      instructions:
        "AgentGate lets ChatGPT inspect one project, create bounded tasks, execute one OpenCode worker step at a time, then review real diff and verification evidence before the next step.",
    },
  );

  registerTool(
    server,
    "agentgate_project_context",
    {
      title: "Project Context",
      description: "Read bounded project context, git state, package manifests, instructions, tree, and AgentGate status.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const context = await runtime.projectContext();
      return textResult(JSON.stringify(context, null, 2), context);
    },
  );

  registerTool(
    server,
    "agentgate_search",
    {
      title: "Search",
      description: "Search project text with ripgrep when available and a bounded JavaScript fallback.",
      inputSchema: {
        query: z.string().min(1),
        glob: z.string().optional(),
        maxResults: z.number().int().min(1).max(200).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const matches = await runtime.search(String(args.query), { glob: args.glob, maxResults: args.maxResults });
      return textResult(matches.map((match) => `${match.path}:${match.line}: ${match.text}`).join("\n") || "No matches.", { matches });
    },
  );

  registerTool(
    server,
    "agentgate_read_file",
    {
      title: "Read File",
      description: "Read a bounded line range from a project file after realpath containment and secret-path checks.",
      inputSchema: {
        path: z.string().min(1),
        startLine: z.number().int().min(1).optional(),
        endLine: z.number().int().min(1).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const result = await runtime.readFile({ path: args.path, startLine: args.startLine, endLine: args.endLine });
      return textResult(result.content, result as unknown as Record<string, unknown>);
    },
  );

  registerTool(
    server,
    "agentgate_create_task",
    {
      title: "Create Task",
      description: "Create a structured AgentGate task planned by ChatGPT. The worktree must be clean by default.",
      inputSchema: TaskDefinitionSchema.shape,
    },
    async (args) => {
      const definition = TaskDefinitionSchema.parse(args) as TaskDefinition;
      const task = await runtime.createTask(definition);
      return textResult(`Created task ${task.id}: ${task.title}`, { task });
    },
  );

  registerTool(
    server,
    "agentgate_get_task",
    {
      title: "Get Task",
      description: "Read AgentGate task status, step status, active step, and evidence references.",
      inputSchema: {
        taskId: z.string().min(1),
        detail: z.enum(["summary", "full"]).optional(),
        includeMetrics: z.boolean().optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const task = await runtime.getTask(args.taskId, args.detail ?? "summary");
      return textResult(JSON.stringify(task, null, 2), { task });
    },
  );

  registerTool(
    server,
    "agentgate_update_plan",
    {
      title: "Update Plan",
      description: "Add or update future, unexecuted steps. Any executed, running, ready-for-review, or approved step is locked.",
      inputSchema: {
        taskId: z.string().min(1),
        steps: z.array(StepDefinitionSchema),
      },
    },
    async (args) => {
      const task = await runtime.updatePlan(args.taskId, StepDefinitionSchema.array().parse(args.steps) as StepDefinition[]);
      return textResult(`Updated task ${task.id}.`, { task });
    },
  );

  registerTool(
    server,
    "agentgate_execute_step",
    {
      title: "Execute Step",
      description: "Start exactly one executable OpenCode worker step after dependency and drift checks.",
      inputSchema: {
        taskId: z.string().min(1),
        stepId: z.string().min(1),
        waitMs: z.number().int().min(0).max(300000).optional(),
      },
    },
    async (args) => {
      const result = await runtime.executeStep(args.taskId, args.stepId, args.waitMs ?? 0);
      return textResult(JSON.stringify(result, null, 2), result as Record<string, unknown>);
    },
  );

  registerTool(
    server,
    "agentgate_get_evidence",
    {
      title: "Get Evidence",
      description: "Read paginated persisted diff, verification, worker, review, and system evidence.",
      inputSchema: {
        taskId: z.string().min(1),
        stepId: z.string().optional(),
        cursor: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const result = await runtime.getEvidence(args.taskId, { stepId: args.stepId, cursor: args.cursor, limit: args.limit });
      return textResult(JSON.stringify(result, null, 2), result as unknown as Record<string, unknown>);
    },
  );

  registerTool(
    server,
    "agentgate_review_step",
    {
      title: "Review Step",
      description: "Approve, request revision, or reject a ready step. Every decision verifies the expected current diff hash; revisions require structured issues.",
      inputSchema: {
        taskId: z.string().min(1),
        stepId: z.string().min(1),
        decision: z.enum(["APPROVE", "REVISE", "REJECT"]),
        diffHash: z.string().optional(),
        reviewerNote: z.string().optional(),
        issues: z.array(z.string().min(1)).optional(),
      },
    },
    async (args) => {
      const result = await runtime.reviewStep({
        taskId: args.taskId,
        stepId: args.stepId,
        decision: args.decision,
        diffHash: args.diffHash,
        reviewerNote: args.reviewerNote,
        issues: args.issues,
      });
      return textResult(JSON.stringify(result, null, 2), result);
    },
  );

  registerTool(
    server,
    "agentgate_cancel_task",
    {
      title: "Cancel Task",
      description: "Cancel a task and abort the active worker session if one exists.",
      inputSchema: {
        taskId: z.string().min(1),
        reason: z.string().optional(),
      },
    },
    async (args) => {
      const result = await runtime.cancelTask(args.taskId, args.reason);
      return textResult(JSON.stringify(result, null, 2), result);
    },
  );

  return server;
}
