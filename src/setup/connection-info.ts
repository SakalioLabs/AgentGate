import type { AgentGateRuntime } from "../runtime.js";

export type ConnectionInfo = {
  projectId: string;
  localMcpUrl: string;
  publicMcpUrl?: string | undefined;
  setupUrl: string;
  workerAgent: string;
  tokenHint: string;
};

export function connectionInfo(runtime: AgentGateRuntime, port: number): ConnectionInfo {
  const localBase = `http://${runtime.config.mcp.host}:${port}`;
  const publicBase = runtime.config.mcp.publicUrl?.replace(/\/+$/, "");
  return {
    projectId: runtime.projectId,
    localMcpUrl: `${localBase}/mcp`,
    publicMcpUrl: publicBase ? `${publicBase}/mcp` : undefined,
    setupUrl: `${localBase}/setup`,
    workerAgent: runtime.config.worker.agent,
    tokenHint: "Token is generated per project and stored in the user data directory, not in the repository.",
  };
}
