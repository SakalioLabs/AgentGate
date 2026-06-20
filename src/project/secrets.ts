import fs from "node:fs/promises";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { secretFile } from "../state/paths.js";
import { readJsonFile, writeJsonFileAtomic } from "../state/atomic-json.js";

export type RuntimeSecret = {
  mcpToken: string;
  createdAt: string;
};

export async function loadOrCreateRuntimeSecret(projectId: string): Promise<RuntimeSecret> {
  const file = await secretFile(projectId);
  const existing = await readJsonFile<RuntimeSecret | null>(file, null);
  if (existing?.mcpToken) return existing;
  const secret = {
    mcpToken: randomBytes(32).toString("base64url"),
    createdAt: new Date().toISOString(),
  };
  await writeJsonFileAtomic(file, secret);
  try {
    await fs.chmod(file, 0o600);
  } catch {
    // Windows permissions are inherited; chmod is best effort.
  }
  return secret;
}

export function tokenMatches(expected: string, actual: string | undefined): boolean {
  if (!actual) return false;
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer);
}

export function redactSecrets(value: string): string {
  return value
    .replace(/gh[pousr]_[A-Za-z0-9_]{20,}/g, "<redacted-github-token>")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{20,}/gi, "Bearer <redacted>")
    .replace(/(?:api[_-]?key|token|secret)=([A-Za-z0-9._~+/=-]{12,})/gi, "$1=<redacted>");
}
