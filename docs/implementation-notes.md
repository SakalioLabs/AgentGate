# Implementation Notes

Reference repositories were inspected outside this repository:

- CodexPro: Streamable HTTP MCP transport, setup page, bearer/query token compatibility, and small tool surfaces.
- DevSpace: project root containment, safe read/search behavior, and setup guidance.
- OpenCode: current plugin package and hook types.

The current stable OpenCode plugin package is `@opencode-ai/plugin@1.17.8`. The source package defines a `Plugin` as an async function returning hooks, with `tool`, `command.execute.before`, `tool.execute.before`, and related hook names. Custom tools are built with `tool()` and zod schemas.

AgentGate uses clean-room implementations and does not copy non-trivial source code from reference repositories.
