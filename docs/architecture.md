# Architecture

AgentGate runs inside the OpenCode process.

```mermaid
flowchart TD
  ChatGPT["ChatGPT MCP client"] --> MCP["AgentGate MCP Server"]
  MCP --> Runtime["Project Runtime"]
  Runtime --> Store["Task State Store"]
  Runtime --> Inspect["Project Read/Search"]
  Runtime --> Runner["OpenCode Session Adapter"]
  Runtime --> Evidence["Verification And Evidence"]
  Runner --> Worker["OpenCode Worker Session"]
  Worker --> Submit["agentgate_submit_step"]
  Submit --> Runtime
```

## Components

- Plugin lifecycle starts and stops the project MCP server with OpenCode.
- Runtime owns project id, config, token, store, adapter, evidence, and review transitions.
- Store persists task state outside the repository.
- Project tools enforce realpath containment, secret path blocking, binary blocking, and bounded output.
- Adapter isolates typed OpenCode SDK calls from domain logic: create session, prompt, status, diff, and abort.
- Plugin tools validate OpenCode `ToolContext.sessionID` before accepting worker submissions.
- Evidence collector records verification results, git status, actual changed paths, diff, and diff hash.
- Review gate prevents approval when the current diff hash differs from the reviewed hash.

## OpenCode API Notes

The implementation was checked against `@opencode-ai/plugin@1.17.8`. The plugin package loads a default export object with `server()`, so the package root exports only the OpenCode plugin module. Runtime APIs live under `@sakaliolabs/agentgate/sdk`.

Detailed checked notes are in `docs/opencode-api-notes.md`.
