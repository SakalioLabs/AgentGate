import { describe, expect, test } from "bun:test";
import { truncateOutput } from "../../src/verification/output-limit.js";
import { runVerificationCommand } from "../../src/verification/runner.js";
import { collectDiff } from "../../src/evidence/diff.js";
import { createGitProject } from "../helpers.js";
import { writeFile } from "node:fs/promises";
import path from "node:path";

describe("verification and evidence", () => {
  test("truncates bounded output", () => {
    const result = truncateOutput("abcdef", 3);
    expect(result.truncated).toBe(true);
    expect(result.text).toContain("truncated");
  });

  test("runs argv verification without shell", async () => {
    const result = await runVerificationCommand(process.cwd(), ["node", "--version"], { timeoutMs: 30000, maxOutputBytes: 2000 });
    expect(result.ok).toBe(true);
    expect(result.stdout).toContain("v");
  });

  test("collects diff hash", async () => {
    const root = await createGitProject();
    await writeFile(path.join(root, "src", "index.ts"), "export const ok = false;\n");
    const diff = await collectDiff(root, 100000);
    expect(diff.status).toContain("M");
    expect(diff.diffHash).toHaveLength(64);
    expect(diff.changedFiles).toEqual(["src/index.ts"]);
  });
});
