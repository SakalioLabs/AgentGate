import { AgentGateError } from "../domain/errors.js";
import { assertSafeCommand, assertSafeCommandText } from "./command-policy.js";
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

export function assertWorkerToolCallAllowed(tool: string, args: unknown): void {
  if (tool !== "bash") return;
  if (typeof args !== "object" || args === null || !("command" in args)) {
    throw new AgentGateError("invalid_shell_tool_args", "bash tool args must include command.");
  }
  const command = (args as { command?: unknown }).command;
  if (typeof command !== "string") {
    throw new AgentGateError("invalid_shell_tool_args", "bash tool command must be a string.");
  }
  assertSafeCommandText(command);
}
