import fs from "node:fs/promises";
import path from "node:path";
import { AgentGateError } from "../domain/errors.js";

const SECRET_PATTERNS = [
  /^\.env(?:\.|$)/i,
  /(^|[\\/])\.ssh([\\/]|$)/i,
  /(^|[\\/])\.aws([\\/]|$)/i,
  /(^|[\\/])\.config[\\/]gh([\\/]|$)/i,
  /(^|[\\/])id_rsa$/i,
  /(^|[\\/])id_ed25519$/i,
  /token/i,
  /secret/i,
  /credential/i,
];

export function isSecretPath(value: string): boolean {
  const normalized = value.split(path.sep).join("/");
  return SECRET_PATTERNS.some((pattern) => pattern.test(normalized));
}

export async function resolveInside(root: string, inputPath: string): Promise<{ absPath: string; relPath: string }> {
  if (path.isAbsolute(inputPath)) {
    throw new AgentGateError("absolute_path_forbidden", "Use project-relative paths.");
  }
  const rootReal = await fs.realpath(root);
  const candidate = path.resolve(rootReal, inputPath);
  const existingTarget = await fs.realpath(candidate).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return path.resolve(rootReal, inputPath);
  });
  const rel = path.relative(rootReal, existingTarget);
  if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
    return { absPath: existingTarget, relPath: rel || "." };
  }
  throw new AgentGateError("path_escape", `Path escapes project root: ${inputPath}`);
}

export async function assertReadableProjectPath(root: string, inputPath: string, blockSecrets = true): Promise<{ absPath: string; relPath: string }> {
  const resolved = await resolveInside(root, inputPath);
  if (blockSecrets && isSecretPath(resolved.relPath)) {
    throw new AgentGateError("secret_path_blocked", `Secret-like path is blocked: ${resolved.relPath}`);
  }
  return resolved;
}

export function pathAllowed(relPath: string, allowed: readonly string[], forbidden: readonly string[]): boolean {
  const normalized = relPath.split(path.sep).join("/");
  const matches = (patterns: readonly string[]) =>
    patterns.length === 0 ||
    patterns.some((pattern) => {
      const clean = pattern.replace(/\\/g, "/").replace(/\/\*\*$/, "");
      return clean === "." || normalized === clean || normalized.startsWith(`${clean}/`);
    });
  if (!matches(allowed)) return false;
  return !forbidden.some((pattern) => {
    const clean = pattern.replace(/\\/g, "/").replace(/\/\*\*$/, "");
    return normalized === clean || normalized.startsWith(`${clean}/`);
  });
}
