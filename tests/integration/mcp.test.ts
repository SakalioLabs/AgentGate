import { describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { AgentGateRuntime } from "../../src/runtime.js";
import { startMcpHttpServer } from "../../src/mcp/transport.js";
import { createGitProject, withDataDir } from "../helpers.js";

describe("MCP HTTP server", () => {
  test("requires auth and lists AgentGate tools", async () => {
    await withDataDir(async () => {
      const root = await createGitProject();
      const runtime = await AgentGateRuntime.create({ root });
      const server = await startMcpHttpServer(runtime);
      try {
        const unauthorized = await fetch(`http://127.0.0.1:${server.port}/healthz`);
        expect(unauthorized.status).toBe(401);
        const authorized = await fetch(`http://127.0.0.1:${server.port}/healthz`, {
          headers: { Authorization: `Bearer ${runtime.secret.mcpToken}` },
        });
        expect(authorized.status).toBe(200);

        const client = new Client({ name: "agentgate-test", version: "0.0.0" });
        const transport = new StreamableHTTPClientTransport(new URL(server.url), {
          requestInit: { headers: { Authorization: `Bearer ${runtime.secret.mcpToken}` } },
        });
        await client.connect(transport as any);
        const tools = await client.listTools();
        const names = tools.tools.map((tool) => tool.name);
        expect(names).toContain("agentgate_project_context");
        expect(names).toContain("agentgate_execute_step");
        const context = await client.callTool({ name: "agentgate_project_context", arguments: {} });
        expect(JSON.stringify(context)).toContain(runtime.projectId);
        await client.close();
      } finally {
        await server.close();
      }
    });
  });
});
