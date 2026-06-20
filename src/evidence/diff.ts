import { gitDiff, gitStatusPorcelain } from "../project/git.js";
import { sha256 } from "./hash.js";

export type DiffEvidence = {
  status: string;
  unstagedDiff: string;
  stagedDiff: string;
  diffHash: string;
  bytes: number;
};

export async function collectDiff(root: string, maxBytes: number): Promise<DiffEvidence> {
  const [status, unstagedDiff, stagedDiff] = await Promise.all([gitStatusPorcelain(root), gitDiff(root), gitDiff(root, true)]);
  const combined = `${status}\0${unstagedDiff}\0${stagedDiff}`;
  const bytes = Buffer.byteLength(combined);
  const clipped = bytes > maxBytes;
  return {
    status,
    unstagedDiff: clipped ? `${unstagedDiff.slice(0, maxBytes)}\n...[diff truncated]` : unstagedDiff,
    stagedDiff: clipped ? "" : stagedDiff,
    diffHash: sha256(combined),
    bytes,
  };
}
