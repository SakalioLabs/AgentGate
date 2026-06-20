import { describe, expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../../src/config/loader.js";
import { AgentGateConfigSchema } from "../../src/config/schema.js";
import { tempDir } from "../helpers.js";

describe("config", () => {
  test("loads defaults when no project config exists", async () => {
    const config = await loadConfig(await tempDir());
    expect(config.mcp.host).toBe("127.0.0.1");
    expect(config.policy.blockSecretFiles).toBe(true);
  });

  test("validates .agentgate/config.json with zod", async () => {
    const root = await tempDir();
    await mkdir(path.join(root, ".agentgate"));
    await writeFile(path.join(root, ".agentgate", "config.json"), JSON.stringify({ worker: { agent: "worker-a", model: "provider/model" } }));
    const config = await loadConfig(root);
    expect(config.worker.agent).toBe("worker-a");
    expect(config.worker.model).toBe("provider/model");
  });

  test("rejects invalid port", () => {
    expect(() => AgentGateConfigSchema.parse({ mcp: { port: 70000 } })).toThrow();
  });
});
