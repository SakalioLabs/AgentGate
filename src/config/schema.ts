import { z } from "zod";
import { DEFAULT_CONFIG } from "./defaults.js";

export const AgentGateConfigSchema = z.object({
  worker: z
    .object({
      agent: z.string().min(1).default(DEFAULT_CONFIG.worker.agent),
      model: z.string().min(1).nullable().default(DEFAULT_CONFIG.worker.model),
    })
    .default(DEFAULT_CONFIG.worker),
  mcp: z
    .object({
      host: z.string().default(DEFAULT_CONFIG.mcp.host),
      port: z.number().int().min(0).max(65535).default(DEFAULT_CONFIG.mcp.port),
      publicUrl: z.string().url().nullable().default(DEFAULT_CONFIG.mcp.publicUrl),
    })
    .default(DEFAULT_CONFIG.mcp),
  tunnel: z
    .object({
      mode: z.enum(["none", "cloudflare-quick"]).default(DEFAULT_CONFIG.tunnel.mode),
    })
    .default(DEFAULT_CONFIG.tunnel),
  policy: z
    .object({
      requireCleanWorktreeAtTaskStart: z.boolean().default(DEFAULT_CONFIG.policy.requireCleanWorktreeAtTaskStart),
      blockSecretFiles: z.boolean().default(DEFAULT_CONFIG.policy.blockSecretFiles),
      blockGitPush: z.boolean().default(DEFAULT_CONFIG.policy.blockGitPush),
      blockDeploy: z.boolean().default(DEFAULT_CONFIG.policy.blockDeploy),
      maxChangedFilesPerStep: z.number().int().min(1).max(200).default(DEFAULT_CONFIG.policy.maxChangedFilesPerStep),
      maxDiffBytes: z.number().int().min(1000).max(5000000).default(DEFAULT_CONFIG.policy.maxDiffBytes),
    })
    .default(DEFAULT_CONFIG.policy),
  verification: z
    .object({
      defaultTimeoutMs: z.number().int().min(1000).default(DEFAULT_CONFIG.verification.defaultTimeoutMs),
      maxTimeoutMs: z.number().int().min(1000).default(DEFAULT_CONFIG.verification.maxTimeoutMs),
      maxOutputBytes: z.number().int().min(1000).default(DEFAULT_CONFIG.verification.maxOutputBytes),
    })
    .default(DEFAULT_CONFIG.verification),
});

export type AgentGateConfig = z.infer<typeof AgentGateConfigSchema>;
