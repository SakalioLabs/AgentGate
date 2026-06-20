import type { AgentGateRuntime } from "../runtime.js";
import { connectionInfo } from "./connection-info.js";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function setupPage(runtime: AgentGateRuntime, port: number): string {
  const info = connectionInfo(runtime, port);
  const chatgptUrl = runtime.config.mcp.publicUrl ? info.publicMcpUrl : info.localMcpUrl;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AgentGate Setup</title>
  <style>
    body { margin: 0; font-family: ui-sans-serif, system-ui, Segoe UI, sans-serif; background: #f7f7f4; color: #1d2430; }
    main { max-width: 920px; margin: 0 auto; padding: 32px 20px; }
    h1 { margin: 0 0 8px; font-size: 32px; }
    section { border-top: 1px solid #d8d8d2; padding: 20px 0; }
    code { background: #ecece6; padding: 3px 5px; border-radius: 4px; word-break: break-all; }
    .row { display: grid; grid-template-columns: 180px 1fr; gap: 12px; margin: 10px 0; }
    button { border: 1px solid #1d2430; background: #1d2430; color: #fff; padding: 8px 12px; border-radius: 6px; cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <h1>AgentGate</h1>
    <p>Project MCP server for ChatGPT-supervised OpenCode worker steps.</p>
    <section>
      <div class="row"><strong>Project ID</strong><code>${escapeHtml(info.projectId)}</code></div>
      <div class="row"><strong>Local MCP URL</strong><code>${escapeHtml(info.localMcpUrl)}</code></div>
      <div class="row"><strong>Public MCP URL</strong><code>${escapeHtml(info.publicMcpUrl ?? "not configured")}</code></div>
      <div class="row"><strong>Worker agent</strong><code>${escapeHtml(info.workerAgent)}</code></div>
      <div class="row"><strong>Auth</strong><span>Use <code>Authorization: Bearer &lt;project-token&gt;</code> or append <code>?agentgate_token=&lt;project-token&gt;</code>. URL tokens can leak through browser and proxy history.</span></div>
    </section>
    <section>
      <h2>ChatGPT Connection</h2>
      <ol>
        <li>Start OpenCode with the AgentGate plugin configured for this project.</li>
        <li>Open ChatGPT Developer Mode or MCP app settings.</li>
        <li>Create a server URL connection and use <code>${escapeHtml(chatgptUrl)}</code>.</li>
        <li>Provide the project token only in the local setup flow or an Authorization header. Do not commit it.</li>
      </ol>
      <button data-copy="${escapeHtml(chatgptUrl ?? "")}">Copy MCP URL</button>
    </section>
  </main>
  <script>
    document.querySelector("[data-copy]")?.addEventListener("click", async (event) => {
      await navigator.clipboard.writeText(event.currentTarget.getAttribute("data-copy"));
      event.currentTarget.textContent = "Copied";
    });
  </script>
</body>
</html>`;
}
