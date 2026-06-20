import { spawn, type ChildProcess } from "node:child_process";

export type TunnelProcess = {
  process: ChildProcess;
  url?: string | undefined;
};

export async function startCloudflareQuickTunnel(localUrl: string): Promise<TunnelProcess> {
  const child = spawn("cloudflared", ["tunnel", "--url", localUrl], {
    shell: false,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let url: string | undefined;
  const pattern = /https:\/\/[a-z0-9.-]+\.trycloudflare\.com/i;
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk) => {
    url ??= pattern.exec(String(chunk))?.[0];
  });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return { process: child, url };
}
