import { describe, expect, test } from "bun:test";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { tempDir } from "../helpers.js";
import { assertReadableProjectPath, isSecretPath, resolveInside } from "../../src/policy/path-policy.js";
import { assertSafeCommand } from "../../src/policy/command-policy.js";
import { assertWorkerToolCallAllowed } from "../../src/policy/tool-guard.js";

describe("security policy", () => {
  test("blocks secret-like paths", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, ".env"), "TOKEN=value");
    expect(isSecretPath(".env")).toBe(true);
    await expect(assertReadableProjectPath(root, ".env")).rejects.toThrow("Secret-like path");
  });

  test("blocks symlink escape", async () => {
    const root = await tempDir();
    const outside = await tempDir("agentgate-outside-");
    await writeFile(path.join(outside, "secret.txt"), "secret");
    await mkdir(path.join(root, "links"));
    try {
      await symlink(path.join(outside), path.join(root, "links", "outside"), process.platform === "win32" ? "junction" : "dir");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EPERM") return;
      throw error;
    }
    await expect(resolveInside(root, "links/outside/secret.txt")).rejects.toThrow("escapes project root");
  });

  test("blocks dangerous commands", () => {
    expect(() => assertSafeCommand(["git", "push"])).toThrow("Blocked dangerous command");
    expect(() => assertSafeCommand(["terraform", "apply"])).toThrow();
    expect(() => assertSafeCommand(["node", "--version"])).not.toThrow();
    expect(() => assertWorkerToolCallAllowed("bash", { command: "git push origin main" })).toThrow("Blocked dangerous command");
    expect(() => assertWorkerToolCallAllowed("bash", { command: "node --version" })).not.toThrow();
  });
});
