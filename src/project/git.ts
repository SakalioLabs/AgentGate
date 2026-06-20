import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import path from "node:path";

const execFileAsync = promisify(execFile);

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout.trimEnd();
}

export async function gitRoot(cwd: string): Promise<string> {
  return git(cwd, ["rev-parse", "--show-toplevel"]);
}

export async function gitHead(root: string): Promise<string | undefined> {
  try {
    return await git(root, ["rev-parse", "HEAD"]);
  } catch {
    return undefined;
  }
}

export async function gitBranch(root: string): Promise<string> {
  try {
    const branch = await git(root, ["branch", "--show-current"]);
    return branch || "(detached)";
  } catch {
    return "(unknown)";
  }
}

export async function gitRemoteOrigin(root: string): Promise<string> {
  try {
    return await git(root, ["remote", "get-url", "origin"]);
  } catch {
    return "";
  }
}

export async function gitStatusPorcelain(root: string): Promise<string> {
  try {
    return await git(root, ["status", "--porcelain=v1"]);
  } catch {
    return "";
  }
}

export async function gitDiff(root: string, staged = false): Promise<string> {
  try {
    return await git(root, staged ? ["diff", "--cached", "--binary"] : ["diff", "--binary"]);
  } catch {
    return "";
  }
}

export async function gitSnapshot(root: string): Promise<{ branch: string; head?: string | undefined; status: string; diffHash: string }> {
  const [branch, head, status, diff, staged] = await Promise.all([
    gitBranch(root),
    gitHead(root),
    gitStatusPorcelain(root),
    gitDiff(root),
    gitDiff(root, true),
  ]);
  const diffHash = createHash("sha256").update(status).update("\0").update(diff).update("\0").update(staged).digest("hex");
  return { branch, head, status, diffHash };
}

export async function computeProjectId(projectRoot: string): Promise<string> {
  const realRoot = await import("node:fs/promises").then((fs) => fs.realpath(projectRoot));
  const remote = await gitRemoteOrigin(realRoot);
  const root = await gitRoot(realRoot).catch(() => realRoot);
  return createHash("sha256")
    .update(path.normalize(realRoot))
    .update("\0")
    .update(remote)
    .update("\0")
    .update(root)
    .digest("hex")
    .slice(0, 16);
}
