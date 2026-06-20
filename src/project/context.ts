import fs from "node:fs/promises";
import path from "node:path";
import type { AgentGateConfig } from "../config/schema.js";
import { gitSnapshot } from "./git.js";
import { projectTree } from "./tree.js";

export async function packageManifests(root: string): Promise<Record<string, unknown>> {
  const names = ["package.json", "bun.lock", "pnpm-lock.yaml", "Cargo.toml", "pyproject.toml", "go.mod"];
  const manifests: Record<string, unknown> = {};
  for (const name of names) {
    const file = path.join(root, name);
    try {
      const raw = await fs.readFile(file, "utf8");
      manifests[name] = name.endsWith(".json") ? JSON.parse(raw) : raw.slice(0, 4000);
    } catch {
      // Missing manifests are normal.
    }
  }
  return manifests;
}

export async function readInstructionFiles(root: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const name of ["AGENTS.md", "CLAUDE.md", "README.md"]) {
    try {
      result[name] = (await fs.readFile(path.join(root, name), "utf8")).slice(0, 12000);
    } catch {
      // Optional.
    }
  }
  return result;
}

export async function projectContext(root: string, projectId: string, config: AgentGateConfig, pendingReviewCount: number): Promise<Record<string, unknown>> {
  const [git, tree, manifests, instructions] = await Promise.all([
    gitSnapshot(root),
    projectTree(root, { maxDepth: 3, maxEntries: 160 }),
    packageManifests(root),
    readInstructionFiles(root),
  ]);
  return {
    projectId,
    name: path.basename(root),
    git,
    primaryLanguages: Object.keys(manifests),
    packageManifests: manifests,
    instructions,
    tree,
    workerConfigured: Boolean(config.worker.agent),
    agentGate: {
      status: "READY",
      pendingReviewCount,
    },
  };
}
