import { randomUUID } from "node:crypto";
import http from "node:http";
import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { AgentGateRuntime } from "../runtime.js";
import { createAgentGateMcpServer } from "./server.js";
import { authMiddleware } from "./auth.js";
import { setupPage } from "../setup/local-setup-page.js";

export type RunningMcpTransport = {
  port: number;
  url: string;
  close(): Promise<void>;
};

export async function startMcpHttpServer(runtime: AgentGateRuntime): Promise<RunningMcpTransport> {
  const app = express();
  app.use("/mcp", authMiddleware(runtime.secret.mcpToken));
  app.use("/healthz", authMiddleware(runtime.secret.mcpToken));

  const transports = new Map<string, StreamableHTTPServerTransport>();

  app.get("/setup", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const remote = req.socket.remoteAddress ?? "";
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote)) {
      res.status(403).send("Setup is local-only.");
      return;
    }
    res.type("html").send(setupPage(runtime, port));
  });

  app.get("/healthz", (_req, res) => {
    res.json({
      ok: true,
      name: "AgentGate",
      projectId: runtime.projectId,
      authEnabled: true,
    });
  });

  app.post("/mcp", express.json({ limit: "20mb" }), async (req, res) => {
    try {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;
      let transport = sessionId ? transports.get(sessionId) : undefined;
      if (!transport && !sessionId && isInitializeRequest(req.body)) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (newSessionId) => {
            transports.set(newSessionId, transport!);
          },
        });
        (transport as any).onclose = () => {
          const closed = (transport as any).sessionId;
          if (closed) transports.delete(closed);
        };
        await createAgentGateMcpServer(runtime).connect(transport as any);
      }
      if (!transport) {
        res.status(400).json({ jsonrpc: "2.0", error: { code: -32000, message: "Invalid or missing MCP session id" }, id: null });
        return;
      }
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
          id: null,
        });
      }
    }
  });

  const handleSession = async (req: express.Request, res: express.Response) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    const transport = sessionId ? transports.get(sessionId) : undefined;
    if (!transport) {
      res.status(400).send("Invalid or missing MCP session id");
      return;
    }
    await transport.handleRequest(req, res);
  };
  app.get("/mcp", handleSession);
  app.delete("/mcp", handleSession);

  let port = runtime.config.mcp.port;
  const server = await new Promise<http.Server>((resolve, reject) => {
    const candidate = app.listen(port, runtime.config.mcp.host, () => resolve(candidate));
    candidate.on("error", reject);
  });
  const address = server.address();
  port = typeof address === "object" && address ? address.port : port;

  return {
    port,
    url: `http://${runtime.config.mcp.host}:${port}/mcp`,
    close: async () => {
      await Promise.all([...transports.values()].map((transport) => transport.close?.()));
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}
