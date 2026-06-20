import { mkdtemp, cp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { $ } from "bun";

const root = process.cwd();
const temp = await mkdtemp(path.join(os.tmpdir(), "agentgate-pack-"));
await $`bun pm pack`.cwd(root);
const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as { name: string; version: string };
const tarball = path.join(root, `${packageJson.name.replace("@", "").replace("/", "-")}-${packageJson.version}.tgz`);
await cp(tarball, path.join(temp, path.basename(tarball)));
await $`bun init -y`.cwd(temp).quiet();
await $`bun add ${path.join(temp, path.basename(tarball))}`.cwd(temp);
await $`bun -e "import('@sakaliolabs/agentgate').then((m)=>{ if(!m.default?.server || !m.server) process.exit(1); })"`.cwd(temp);
await $`bun -e "import('@sakaliolabs/agentgate/sdk').then((m)=>{ if(!m.AgentGateRuntime || !m.FakeOpenCodeAdapter) process.exit(1); })"`.cwd(temp);
console.log("Package smoke test passed.");
