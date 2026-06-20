# OpenCode API Notes

Last checked: 2026-06-21

Sources checked:

- Installed `@opencode-ai/plugin@1.17.8`
- Installed `@opencode-ai/sdk@1.17.8`
- OpenCode source `SST/opencode` commit `009f3799cd6d28cad5a3e1b3902a80f60f93122e`

## Plugin Loader

OpenCode's current server plugin loader accepts a default export object with a `server()` function. The strict V1 reader rejects a package whose default export is not an object, whose `server` property is not a function, or whose server plugin is hidden behind a non-root export.

For npm package compatibility, AgentGate's package root must therefore import as a plugin module:

```ts
export default { server }
```

Runtime SDK exports belong on a separate subpath such as `@sakaliolabs/agentgate/sdk`.

## Plugin Input

`PluginInput` provides:

- `client: ReturnType<typeof createOpencodeClient>`
- `project`
- `directory`
- `worktree`
- `experimental_workspace`
- `serverUrl`
- `$`

AgentGate should use this typed client directly. Any SDK response normalization must be boxed at the SDK boundary with `unknown` plus explicit runtime guards.

## Tool Context

Custom plugin tools created with `tool()` receive a real `ToolContext`:

- `sessionID`
- `messageID`
- `agent`
- `directory`
- `worktree`
- `abort`
- `metadata()`
- `ask()`

AgentGate worker tools must require that `context.sessionID` matches the managed OpenCode session for the active step. Tool arguments alone are not an authorization boundary.

## Hooks

Dangerous command/tool interception must use `tool.execute.before` and `tool.execute.after`. OpenCode still has `command.execute.before`, but that hook is for slash command prompt construction and does not cover ordinary tool calls. AgentGate policy therefore applies to managed worker sessions inside `tool.execute.before`.

The hook input shape is:

```ts
{
  tool: string
  sessionID: string
  callID: string
}
```

The mutable output for `tool.execute.before` contains `args`.

## Session SDK

The installed V1 SDK exposes:

- `client.session.create({ body?, query? })`
- `client.session.promptAsync({ path: { id }, body, query? })`
- `client.session.prompt({ path: { id }, body, query? })`
- `client.session.status({ query? })`
- `client.session.diff({ path: { id }, query? })`
- `client.session.abort({ path: { id }, query? })`

`promptAsync` only admits a prompt and returns no completion signal. A successful call must not be treated as worker completion.

The installed V2 SDK also exposes `client.v2.session.create/prompt/wait`, but AgentGate uses the V1 methods above because they are present on the plugin input's typed client and match the current stable plugin package. If AgentGate adopts V2 later, it should do so as a separate compatibility layer with typed tests.
