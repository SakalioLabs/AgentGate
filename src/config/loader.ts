import fs from "node:fs/promises";
import path from "node:path";
import { AgentGateConfigSchema, type AgentGateConfig } from "./schema.js";

export async function loadConfig(projectRoot: string): Promise<AgentGateConfig> {
  const configPath = path.join(projectRoot, ".agentgate", "config.json");
  try {
    const raw = await fs.readFile(configPath, "utf8");
    return AgentGateConfigSchema.parse(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return AgentGateConfigSchema.parse({});
    }
    throw error;
  }
}
