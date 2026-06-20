# AgentGate Repository Instructions

AgentGate is a TypeScript ESM package built with Bun and Node 22. Keep runtime secrets out of the repository. Project configuration may live under `.agentgate/config.json`, but generated MCP tokens, tunnel secrets, GitHub tokens, provider keys, and task runtime state must be stored in the user's application data directory.

Use `bun run typecheck`, `bun test`, `bun run build`, and `bun run package:smoke` before delivery.
