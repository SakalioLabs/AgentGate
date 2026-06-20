import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const IGNORE = new Set([".git", "node_modules", "dist", "coverage", "bun.lock"]);
const PATTERNS = [
  /gh[pousr]_[A-Za-z0-9_]{20,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /BEGIN (?:OPENSSH|RSA|EC|DSA) PRIVATE KEY/,
];

async function walk(dir: string, files: string[] = []): Promise<string[]> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (IGNORE.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, files);
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

const hits: string[] = [];
for (const file of await walk(ROOT)) {
  const info = await stat(file);
  if (info.size > 1_000_000) continue;
  const text = await readFile(file, "utf8").catch(() => "");
  if (PATTERNS.some((pattern) => pattern.test(text))) hits.push(path.relative(ROOT, file));
}

if (hits.length > 0) {
  console.error(`Potential secrets found:\n${hits.join("\n")}`);
  process.exit(1);
}

console.log("No high-confidence secrets found.");
