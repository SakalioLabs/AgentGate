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
- Secret-like paths are blocked.
- Dangerous commands are rejected before execution.
- Verification commands are argv arrays and are spawned with `shell: false`.
- Approval requires an unchanged diff hash.

This is not a sandbox. External modifications are detected as drift, not prevented at the OS level.
