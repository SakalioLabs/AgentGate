# Implementation Notes

Reference repositories were inspected outside this repository:

- CodexPro: Streamable HTTP MCP transport, setup page, bearer/query token compatibility, and small tool surfaces.
- DevSpace: project root containment, safe read/search behavior, and setup guidance.
- OpenCode: current plugin package and hook types.

The current stable OpenCode plugin package is `@opencode-ai/plugin@1.17.8`. The source package expects npm server plugins to default-export an object with `server()`. Custom tools are built with `tool()` and zod schemas.

Dangerous worker shell interception uses `tool.execute.before`, not `command.execute.before`, because command hooks cover slash command prompt construction and do not guard ordinary tool calls.

OpenCode SDK responses are normalized only inside `src/opencode/adapter.ts`; the runtime does not cast the client to a dynamic API bag.

AgentGate uses clean-room implementations and does not copy non-trivial source code from reference repositories.
