# Security Model

AgentGate minimizes ChatGPT's authority:

- Read project context.
- Search text.
- Read bounded file ranges.
- Create and update structured tasks.
- Start one worker step.
- Read evidence.
- Review or cancel.

ChatGPT cannot use AgentGate to run arbitrary commands or write arbitrary files.

Worker safeguards:

- Step scopes define allowed and forbidden paths.
- Scope enforcement uses actual git status/diff changed paths, not worker-reported paths.
- Secret-like paths are blocked.
- Dangerous worker shell commands are rejected in OpenCode `tool.execute.before`.
- Worker submit/block tools require the real OpenCode `sessionID` for the active step.
- Verification commands are argv arrays and are spawned with `shell: false`.
- Review decisions require the expected unchanged diff hash.

This is not a sandbox. External modifications are detected as drift, not prevented at the OS level.
