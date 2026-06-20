# Lifecycle

1. OpenCode loads the AgentGate plugin.
2. AgentGate computes a stable project id from realpath, git root, and origin remote.
3. AgentGate loads or creates a per-project MCP token in user data.
4. AgentGate recovers old `RUNNING` steps as `INTERRUPTED`.
5. AgentGate starts an authenticated MCP server.
6. ChatGPT creates a task and executes one step.
7. Worker submits or blocks the step.
8. AgentGate runs verification and stores evidence.
9. ChatGPT reviews the evidence and chooses approve, revise, or reject.
10. OpenCode dispose closes the MCP server and any tunnel child process.

AgentGate does not continue executing after OpenCode exits.
