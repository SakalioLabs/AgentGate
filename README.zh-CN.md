# AgentGate

AgentGate 是一个由 ChatGPT 监督 OpenCode Worker 交付的闸门插件。

它运行在 OpenCode 进程内，为当前项目启动一个带认证的 Streamable HTTP MCP Server。ChatGPT 可以读取有限项目上下文、创建结构化任务、一次只启动一个 OpenCode Worker 步骤、读取真实 diff 和验证证据，并在批准、要求返工或拒绝之后再决定下一步。

AgentGate 不是新的 Coding Agent。ChatGPT 负责计划和审查，OpenCode 负责本地实现，AgentGate 负责中间闸门：任务状态、项目读取边界、真实 diff、验证、diff hash 和审查流转。

## v0.1 能力

- 包根导出是 OpenCode plugin module，运行时 SDK 从 `@sakaliolabs/agentgate/sdk` 导入。
- 默认绑定 `127.0.0.1` 的 Token 认证 MCP endpoint。
- 每个项目单独生成 MCP Token 和任务状态，保存到用户数据目录，不写入仓库。
- ChatGPT 只能读取项目上下文、搜索和读取文件，不能获得任意 shell/write/edit 工具。
- ChatGPT 可以创建任务、更新未来未执行步骤、启动单一步骤、读取证据、审查和取消任务。
- Worker 侧提供 `agentgate_setup`、`agentgate_status`、`agentgate_submit_step` 和 `agentgate_block_step`。
- `submit_step`/`block_step` 必须来自当前托管 OpenCode session，工具参数不是身份边界。
- AgentGate 使用真实 git status/diff 的 changed paths 做 scope 检查，worker 自报 `changedFiles` 只作为声明记录。
- 验证命令必须是 argv 数组，并使用 `shell: false` 执行。
- 审查必须带预期 diff hash；`REVISE` 会把返工问题发送回同一个 Worker session，不会新开 Worker。
- OpenCode 重启后，之前 `RUNNING` 的步骤恢复为 `INTERRUPTED`。

## 工作流

1. ChatGPT 读取项目上下文。
2. ChatGPT 创建结构化任务和小步骤。
3. AgentGate 创建一个托管 OpenCode session 并投递步骤 prompt。
4. Worker 修改代码，并从同一个 session 调用 `agentgate_submit_step`。
5. AgentGate 运行验证，记录真实 git diff/status 和 diff hash。
6. ChatGPT 审查证据，选择批准、返工或拒绝。
7. 只有依赖步骤已批准，后续步骤才可启动。

`agentgate_execute_step` 返回 `RUNNING` 只代表 prompt 已提交给 OpenCode。`waitMs` 只会等待真实的 `agentgate_submit_step`，不会把 prompt 接受当作完成。

## 安装与配置

开发阶段：

```bash
bun install
bun run build
```

OpenCode 示例配置见 `examples/opencode.jsonc`。模型 id 不要猜测，请运行：

```bash
opencode models
```

项目配置可以放在 `.agentgate/config.json`，但不要放入 MCP Token、Tunnel Secret、OAuth Token、GitHub Token 或任何 Provider API Key。

## 连接 ChatGPT

1. 在 OpenCode 项目中配置 AgentGate 插件。
2. 启动 OpenCode。
3. 使用 `agentgate_setup` 工具或 OpenCode 日志找到本地 setup 页面：`http://127.0.0.1:<port>/setup`。
4. 复制 MCP URL。
5. 在 ChatGPT Developer Mode / MCP App 设置中创建 Server URL 连接。
6. 优先使用 `Authorization: Bearer <project-token>`。为了兼容也支持 query token，但 URL 中的 token 更容易泄漏。

OpenCode 不运行时，ChatGPT 无法查询项目。AgentGate 不实现独立后台 daemon。

## 安全边界

AgentGate 是 OpenCode 应用层控制，不是操作系统沙箱。用户仍然可以从其他终端修改文件、禁用插件或绕过 AgentGate。AgentGate 会通过 diff hash 检测漂移，通过真实 changed paths 做 scope 检查，并在 OpenCode `tool.execute.before` 中阻止 `git push`、`git reset`、`git clean`、发布、部署和基础设施 apply 等危险 shell 命令。

## 开发验证

```bash
bun run lint
bun run typecheck
bun test
bun run build
bun run package:smoke
bun run secrets:scan
```

真实 ChatGPT MCP 连接和真实 OpenCode Worker smoke test 需要本机安装 OpenCode、配置模型凭据，并且 ChatGPT 当前界面支持 MCP 工具调用。
