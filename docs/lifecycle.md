# Lifecycle

1. OpenCode loads the AgentGate plugin.
2. AgentGate computes a stable project id from realpath, git root, and origin remote.
3. AgentGate loads or creates a per-project MCP token in user data.
4. AgentGate recovers old `RUNNING` steps as `INTERRUPTED`.
5. AgentGate starts an authenticated MCP server.
6. ChatGPT creates a task and starts one executable step.
7. AgentGate creates one OpenCode session and sends the worker prompt.
8. `waitMs` may wait for a real worker submission, but prompt acceptance is never treated as completion.
9. The worker submits or blocks through AgentGate tools from the same OpenCode `sessionID`.
10. AgentGate verifies the actual git diff/status, not worker claims, then stores evidence.
11. ChatGPT reviews the evidence and chooses approve, revise, or reject.
12. `REVISE` sends a revision prompt back to the existing worker session; it does not start another worker.
13. OpenCode dispose closes the MCP server and any tunnel child process.

AgentGate does not continue executing after OpenCode exits.
