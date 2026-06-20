import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";

export function shortHash(value: string, length = 16): string {
  return createHash("sha256").update(value).digest("hex").slice(0, length);
}

export async function userDataRoot(appName = "AgentGate"): Promise<string> {
  if (process.env.AGENTGATE_DATA_DIR) return process.env.AGENTGATE_DATA_DIR;
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), appName);
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", appName);
  }
  return path.join(process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share"), appName.toLowerCase());
}

export async function projectDataDir(projectId: string): Promise<string> {
  const root = await userDataRoot();
  const dir = path.join(root, projectId);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export async function stateFile(projectId: string): Promise<string> {
  return path.join(await projectDataDir(projectId), "state.json");
}

export async function secretFile(projectId: string): Promise<string> {
  return path.join(await projectDataDir(projectId), "runtime-secret.json");
}
