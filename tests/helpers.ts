import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { AgentGateToolContext } from "../src/runtime.js";

const execFileAsync = promisify(execFile);

export async function tempDir(prefix = "agentgate-test-"): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  return stdout.trim();
}

export async function createGitProject(): Promise<string> {
  const root = await tempDir();
  await mkdir(path.join(root, "src"), { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({ name: "fixture", scripts: { test: "node --version" } }, null, 2));
  await writeFile(path.join(root, "src", "index.ts"), "export const ok = true;\n");
  await git(root, ["init"]);
  await git(root, ["config", "user.email", "agentgate@example.test"]);
  await git(root, ["config", "user.name", "AgentGate Test"]);
  await git(root, ["add", "."]);
  await git(root, ["commit", "-m", "initial"]);
  return root;
}

export async function withDataDir<T>(fn: () => Promise<T>): Promise<T> {
  const previous = process.env.AGENTGATE_DATA_DIR;
  process.env.AGENTGATE_DATA_DIR = await tempDir("agentgate-data-");
  try {
    return await fn();
  } finally {
    if (previous === undefined) delete process.env.AGENTGATE_DATA_DIR;
    else process.env.AGENTGATE_DATA_DIR = previous;
  }
}

export function toolContext(root: string, sessionID: string): AgentGateToolContext {
  return {
    sessionID,
    messageID: "message-test",
    agent: "agentgate-worker",
    directory: root,
    worktree: root,
  };
}
