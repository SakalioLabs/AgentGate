# Security

AgentGate exposes one local project to an MCP client through an OpenCode plugin. Treat it as a local developer tool with access to source files and verification commands.

## Secrets

Do not commit:

- MCP tokens.
- GitHub tokens.
- Provider API keys.
- Tunnel secrets.
- OAuth tokens.
- SSH keys.

AgentGate stores generated MCP tokens in the user's application data directory. Project config may live in `.agentgate/config.json`, but secret values must not.

## MCP Auth

The HTTP MCP endpoint requires a per-project token. `Authorization: Bearer` is preferred. Query token compatibility exists for clients that need it, but URL tokens may leak through browser history, proxy logs, or screenshots.

## Tool Boundary

ChatGPT-facing tools are intentionally narrow and do not include arbitrary shell, write, or edit access. Worker-side command hooks block obvious dangerous operations, including `git push`, `git reset`, `git clean`, publish, deploy, and infrastructure apply commands.

## Not An OS Sandbox

AgentGate is an application-layer control. It cannot prevent a user or another program from modifying the worktree outside OpenCode. Diff hash checks detect drift before approval and before dependent steps continue.

## Reporting

Open a GitHub security advisory or contact the maintainers privately before publishing a vulnerability report.
