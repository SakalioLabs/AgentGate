import { gitDiff, gitStatusPorcelain } from "../project/git.js";
import { sha256 } from "./hash.js";

export type DiffEvidence = {
  status: string;
  unstagedDiff: string;
  stagedDiff: string;
  changedFiles: string[];
  diffHash: string;
  bytes: number;
};

export function parseChangedFilesFromPorcelain(status: string): string[] {
  const files = new Set<string>();
  for (const line of status.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const payload = line.slice(3).trim();
    if (!payload) continue;
    const rename = payload.split(" -> ");
    for (const item of rename.length > 1 ? rename : [payload]) {
      const clean = item.replace(/^"|"$/g, "").replace(/\\/g, "/");
      if (clean) files.add(clean);
    }
  }
  return [...files].sort();
}

export async function collectDiff(root: string, maxBytes: number): Promise<DiffEvidence> {
  const [status, unstagedDiff, stagedDiff] = await Promise.all([gitStatusPorcelain(root), gitDiff(root), gitDiff(root, true)]);
  const combined = `${status}\0${unstagedDiff}\0${stagedDiff}`;
  const bytes = Buffer.byteLength(combined);
  const clipped = bytes > maxBytes;
  return {
    status,
    unstagedDiff: clipped ? `${unstagedDiff.slice(0, maxBytes)}\n...[diff truncated]` : unstagedDiff,
    stagedDiff: clipped ? "" : stagedDiff,
    changedFiles: parseChangedFilesFromPorcelain(status),
    diffHash: sha256(combined),
    bytes,
  };
}
