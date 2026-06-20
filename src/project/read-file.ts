import fs from "node:fs/promises";
import { AgentGateError } from "../domain/errors.js";
import { assertReadableProjectPath } from "../policy/path-policy.js";

export type ReadFileResult = {
  path: string;
  startLine: number;
  endLine: number;
  totalLines: number;
  content: string;
  truncated: boolean;
};

function looksBinary(buffer: Buffer): boolean {
  if (buffer.includes(0)) return true;
  const sample = buffer.subarray(0, Math.min(buffer.length, 1024));
  let suspicious = 0;
  for (const byte of sample) {
    if (byte < 7 || (byte > 14 && byte < 32)) suspicious += 1;
  }
  return sample.length > 0 && suspicious / sample.length > 0.25;
}

export async function readProjectFile(
  root: string,
  inputPath: string,
  options: {
    startLine?: number | undefined;
    endLine?: number | undefined;
    maxLines?: number | undefined;
    maxBytes?: number | undefined;
    blockSecrets?: boolean | undefined;
  } = {},
): Promise<ReadFileResult> {
  const resolved = await assertReadableProjectPath(root, inputPath, options.blockSecrets ?? true);
  const stat = await fs.stat(resolved.absPath);
  if (!stat.isFile()) throw new AgentGateError("not_a_file", `${resolved.relPath} is not a file`);
  const maxBytes = options.maxBytes ?? 200000;
  if (stat.size > maxBytes) throw new AgentGateError("file_too_large", `${resolved.relPath} exceeds ${maxBytes} bytes`);
  const buffer = await fs.readFile(resolved.absPath);
  if (looksBinary(buffer)) throw new AgentGateError("binary_file_blocked", `${resolved.relPath} appears to be binary`);
  const lines = buffer.toString("utf8").replace(/\r\n/g, "\n").split("\n");
  const start = Math.max(1, options.startLine ?? 1);
  const maxLines = options.maxLines ?? 400;
  const requestedEnd = options.endLine ?? Math.min(lines.length, start + maxLines - 1);
  const end = Math.min(lines.length, requestedEnd, start + maxLines - 1);
  const selected = lines.slice(start - 1, end).map((line, index) => `${start + index}: ${line}`);
  return {
    path: resolved.relPath,
    startLine: start,
    endLine: end,
    totalLines: lines.length,
    content: selected.join("\n"),
    truncated: requestedEnd > end || end < lines.length,
  };
}
