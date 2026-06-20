# AgentGate

AgentGate is a ChatGPT-supervised delivery gate for OpenCode workers.

It is an OpenCode plugin that starts a project-scoped Streamable HTTP MCP server. ChatGPT can inspect a bounded project context, create structured tasks, execute exactly one OpenCode worker step at a time, read persisted diff and verification evidence, and approve, revise, or reject the step before any dependent step can run.

AgentGate is not another coding agent. ChatGPT owns planning and review. OpenCode owns local implementation. AgentGate owns the gate between them: durable task state, project read boundaries, verification, diff hashes, and review transitions.

## Status

This repository contains the v0.1 implementation. It includes:

- OpenCode plugin entrypoint with `@opencode-ai/plugin@1.17.8` compatible exports.
- Package root export is the OpenCode plugin module; runtime APIs are exported from `@sakaliolabs/agentgate/sdk`.
- Token-protected Streamable HTTP MCP endpoint bound to `127.0.0.1` by default.
- Per-project token and task state stored in the user data directory, not the repository.
- Read-only project context, search, and file read tools for ChatGPT.
- Structured task planning, plan update, single-step execution, evidence retrieval, review, and cancellation tools.
- Worker-side `agentgate_submit_step` and `agentgate_block_step` tools authenticated against the real OpenCode session context.
- Real git diff/status evidence; worker-reported `changedFiles` is recorded only as a claim.
- Verification commands executed as argv arrays with `shell: false`.
- Diff hash approval gate, true revision prompts back into the existing worker session, and restart recovery from `RUNNING` to `INTERRUPTED`.
- Unit and integration tests, GitHub Actions CI, package smoke test, and documentation.

## Compared With CodexPro And DevSpace

CodexPro and DevSpace expose local workspace tools to ChatGPT. AgentGate is narrower. It does not provide general write, edit, shell, or workspace switching tools to ChatGPT. Instead, ChatGPT can only inspect, plan, schedule a bounded worker step, and review evidence. This keeps the remote tool surface small and makes each implementation step explicitly auditable.

## Why It Is Not A Coding Agent

AgentGate does not choose models, implement code directly, merge work, deploy, publish packages, or wake ChatGPT. It coordinates a loop:

1. ChatGPT reads project context.
2. ChatGPT creates a structured task with small steps.
3. AgentGate creates one managed OpenCode worker session and admits the step prompt.
4. The worker edits and calls `agentgate_submit_step` from that same session.
5. AgentGate runs verification and captures diff evidence.
6. ChatGPT reviews the real diff hash and verification result.
7. Only approved dependencies allow the next step to run.

## Install

During local development:

```bash
bun install
bun run build
```

In an OpenCode project checkout, reference the package from source or from the eventual npm release:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugin": ["@sakaliolabs/agentgate"],
  "agent": {
    "agentgate-worker": {
      "description": "Implements one bounded AgentGate step and submits evidence.",
      "mode": "subagent",
      "model": "provider/model-name"
    }
  }
}
```

Run `opencode models` to choose a real model id for your installed providers.

## Configure

Project configuration may live in `.agentgate/config.json`:

```json
{
  "worker": {
    "agent": "agentgate-worker",
    "model": null
  },
  "mcp": {
    "host": "127.0.0.1",
    "port": 0,
    "publicUrl": null
  },
  "tunnel": {
    "mode": "none"
  }
}
```

Do not store MCP tokens, GitHub tokens, provider API keys, tunnel secrets, or OAuth tokens in this file. AgentGate generates its MCP token per project and stores it in the user's application data directory.

## Start And Connect

1. Configure the plugin in `opencode.jsonc`.
2. Start OpenCode in the project.
3. Use the `agentgate_setup` OpenCode tool or the OpenCode log entry to find the local setup page: `http://127.0.0.1:<port>/setup`.
4. Copy the MCP URL.
5. In ChatGPT Developer Mode or MCP app settings, create a Server URL connection.
6. Use `Authorization: Bearer <project-token>` when supported. Query token mode is supported for compatibility, but URLs containing tokens can leak through browser and proxy history.

OpenCode must be running for ChatGPT to query the project. AgentGate does not run as a standalone daemon after OpenCode exits.

## Tunnel Options

The core server is tunnel-agnostic. You can provide a `publicUrl` in config or expose the local endpoint with a tunnel you control:

- OpenAI Secure MCP Tunnel.
- Cloudflare Tunnel.
- ngrok.

AgentGate includes a minimal `cloudflare-quick` helper only when `cloudflared` is already installed. It does not download tunnel binaries.

## MCP Tools

ChatGPT-facing tools:

- `agentgate_project_context`
- `agentgate_search`
- `agentgate_read_file`
- `agentgate_create_task`
- `agentgate_get_task`
- `agentgate_update_plan`
- `agentgate_execute_step`
- `agentgate_get_evidence`
- `agentgate_review_step`
- `agentgate_cancel_task`

Worker-facing OpenCode tools:

- `agentgate_setup`
- `agentgate_status`
- `agentgate_submit_step`
- `agentgate_block_step`

`agentgate_execute_step` returns `RUNNING` after the OpenCode prompt is accepted. Its optional `waitMs` only waits for a real `agentgate_submit_step` call; it does not imply worker completion.

## Recovery

On startup, any persisted `RUNNING` step becomes `INTERRUPTED`. AgentGate does not pretend a previous worker session is still alive after OpenCode restarts. ChatGPT or the user must explicitly resume, revise, or cancel.

## Security Boundary

AgentGate is an application-layer control, not an OS sandbox. Users can still modify files from another terminal, disable the plugin, or bypass OpenCode. AgentGate detects drift with diff hashes, checks scope against actual git changes, and blocks known dangerous worker shell commands such as `git push`, `git reset`, `git clean`, publish, deploy, and infrastructure apply commands through OpenCode `tool.execute.before`.

ChatGPT does not receive arbitrary write or shell tools from AgentGate.

## Uninstall

Remove `@sakaliolabs/agentgate` from `opencode.jsonc`, stop OpenCode, then delete the project data directory shown on the setup page if you want to remove persisted tasks and generated MCP tokens.

## Development

```bash
bun install
bun run lint
bun run typecheck
bun test
bun run build
bun run package:smoke
bun run secrets:scan
```

Real ChatGPT MCP and real OpenCode worker smoke tests require a local OpenCode installation, configured provider credentials, and a ChatGPT surface that can connect to MCP tools.
