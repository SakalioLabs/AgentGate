import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { projectTree } from "./tree.js";
import { readProjectFile } from "./read-file.js";

export type SearchMatch = {
  path: string;
  line: number;
  text: string;
};

async function runRg(root: string, query: string, glob?: string, maxResults = 50): Promise<SearchMatch[] | undefined> {
  const args = ["--line-number", "--no-heading", "--color", "never", "--glob", "!{.git,node_modules,dist,build,coverage,.agentgate}/**"];
  if (glob) args.push("--glob", glob);
  args.push(query);
  return new Promise((resolve) => {
    const child = spawn("rg", args, { cwd: root, shell: false, windowsHide: true });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
      if (stdout.length > 200000) child.kill();
    });
    child.on("error", () => resolve(undefined));
    child.on("close", (code) => {
      if (code !== 0 && code !== 1) {
        resolve(undefined);
        return;
      }
      const matches = stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(0, maxResults)
        .map((line) => {
          const [file = "", lineNumber = "0", ...rest] = line.split(":");
          return { path: file, line: Number(lineNumber), text: rest.join(":").slice(0, 1000) };
        });
      resolve(matches);
    });
  });
}

export async function searchProject(root: string, query: string, options: { glob?: string; maxResults?: number } = {}): Promise<SearchMatch[]> {
  const maxResults = Math.min(options.maxResults ?? 50, 200);
  const rg = await runRg(root, query, options.glob, maxResults);
  if (rg) return rg;
  const files = (await projectTree(root, { maxDepth: 8, maxEntries: 2000 })).filter((entry) => entry.type === "file");
  const matches: SearchMatch[] = [];
  for (const file of files) {
    if (options.glob && !file.path.includes(options.glob.replaceAll("*", ""))) continue;
    try {
      const text = await readProjectFile(root, file.path, { maxBytes: 100000, maxLines: 20000, blockSecrets: true });
      for (const line of text.content.split("\n")) {
        if (line.toLowerCase().includes(query.toLowerCase())) {
          const [lineNumber = "0", ...rest] = line.split(": ");
          matches.push({ path: file.path, line: Number(lineNumber), text: rest.join(": ").slice(0, 1000) });
          if (matches.length >= maxResults) return matches;
        }
      }
    } catch {
      await fs.stat(path.join(root, file.path)).catch(() => undefined);
    }
  }
  return matches;
}
