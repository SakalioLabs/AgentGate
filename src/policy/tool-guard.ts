import { AgentGateError } from "../domain/errors.js";
import { assertSafeCommand } from "./command-policy.js";
import { isSecretPath, pathAllowed } from "./path-policy.js";

export function assertWorkerPathAllowed(relPath: string, allowedPaths: readonly string[], forbiddenPaths: readonly string[]): void {
  if (isSecretPath(relPath)) {
    throw new AgentGateError("secret_path_blocked", `Worker attempted secret-like path: ${relPath}`);
  }
  if (!pathAllowed(relPath, allowedPaths, forbiddenPaths)) {
    throw new AgentGateError("path_not_allowed", `Worker path is outside step scope: ${relPath}`);
  }
}

export function assertWorkerCommandAllowed(argv: readonly string[]): void {
  assertSafeCommand(argv);
}
