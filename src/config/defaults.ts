export const DEFAULT_CONFIG = {
  worker: {
    agent: "agentgate-worker",
    model: null as string | null,
  },
  mcp: {
    host: "127.0.0.1",
    port: 0,
    publicUrl: null as string | null,
  },
  tunnel: {
    mode: "none" as "none" | "cloudflare-quick",
  },
  policy: {
    requireCleanWorktreeAtTaskStart: true,
    blockSecretFiles: true,
    blockGitPush: true,
    blockDeploy: true,
    maxChangedFilesPerStep: 8,
    maxDiffBytes: 200000,
  },
  verification: {
    defaultTimeoutMs: 120000,
    maxTimeoutMs: 300000,
    maxOutputBytes: 100000,
  },
} as const;
