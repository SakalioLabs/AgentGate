# Troubleshooting

## ChatGPT Cannot Connect

Check that OpenCode is still running and the MCP URL points to `/mcp`. If using a public tunnel, verify that the tunnel forwards to the local AgentGate port.

## Unauthorized

Use the per-project token from the local setup flow. Prefer `Authorization: Bearer`. Query tokens are supported but easier to leak.

## Task Creation Fails Because Worktree Is Dirty

By default, AgentGate requires a clean worktree at task start. Commit or stash unrelated work, or explicitly change policy after considering the drift risk.

## Step Cannot Start

Dependencies must be `APPROVED`. Only one step per task may be running.

## Approval Fails

The diff hash changed after evidence was captured. Review the new diff and rerun or resubmit the step.

## OpenCode API Changes

AgentGate isolates SDK calls in `src/opencode/adapter.ts`. Update that file after checking current OpenCode source and package types.
