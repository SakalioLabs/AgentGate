import fs from "node:fs/promises";
import path from "node:path";

const IGNORED = new Set([".git", "node_modules", "dist", "build", "coverage", ".agentgate"]);

export type TreeEntry = {
  path: string;
  type: "file" | "dir";
  size?: number | undefined;
};

export async function projectTree(root: string, options: { maxDepth?: number; maxEntries?: number } = {}): Promise<TreeEntry[]> {
  const maxDepth = options.maxDepth ?? 3;
  const maxEntries = options.maxEntries ?? 200;
  const entries: TreeEntry[] = [];

  async function walk(abs: string, depth: number): Promise<void> {
    if (entries.length >= maxEntries || depth > maxDepth) return;
    const dirents = await fs.readdir(abs, { withFileTypes: true }).catch(() => []);
    for (const dirent of dirents.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entries.length >= maxEntries) break;
      if (IGNORED.has(dirent.name)) continue;
      const child = path.join(abs, dirent.name);
      const rel = path.relative(root, child).split(path.sep).join("/");
      if (dirent.isDirectory()) {
        entries.push({ path: rel, type: "dir" });
        await walk(child, depth + 1);
      } else if (dirent.isFile()) {
        const stat = await fs.stat(child).catch(() => undefined);
        entries.push({ path: rel, type: "file", size: stat?.size });
      }
    }
  }

  await walk(root, 1);
  return entries;
}
