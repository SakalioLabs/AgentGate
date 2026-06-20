# AgentGate

AgentGate 是一个由 ChatGPT 监督 OpenCode Worker 交付的闸门插件。

它是纯 OpenCode 插件，会在项目级别启动一个 Streamable HTTP MCP Server。ChatGPT 可以读取有限项目上下文、创建结构化任务、一次只启动一个 OpenCode Worker 步骤、读取持久化的 diff 和验证证据，并在批准、返工或拒绝之后再决定是否进入下一步。

AgentGate 不是新的 Coding Agent。ChatGPT 负责计划和审查，OpenCode 负责本地实现，AgentGate 负责中间的交付闸门：任务状态、项目读取边界、验证、diff hash 和状态流转。

## v0.1 能力

- 兼容 `@opencode-ai/plugin@1.17.8` 的 OpenCode 插件入口。
- 默认绑定 `127.0.0.1` 的 Token 认证 Streamable HTTP MCP endpoint。
- 每个项目单独生成 MCP Token 和任务状态，保存到用户数据目录，不写入仓库。
- ChatGPT 只能读取项目上下文、搜索和读取文件。
- ChatGPT 可以创建任务、更新未来步骤、执行单个步骤、读取证据、审查和取消任务。
- Worker 侧提供 `agentgate_submit_step` 和 `agentgate_block_step`。
- 验证命令必须是 argv 数组，使用 `shell: false` 执行。
- 审批时校验 diff hash，防止未经审查的变化混入。
- OpenCode 重启后，之前 `RUNNING` 的步骤恢复为 `INTERRUPTED`。
- 包含单元测试、集成测试、CI、打包 smoke test 和文档。

## 与 CodexPro / DevSpace 的区别

CodexPro 和 DevSpace 更像是把本地工作区工具暴露给 ChatGPT。AgentGate 更窄：ChatGPT 没有通用写文件、编辑、shell 或切换工作区工具。它只能检查、规划、调度一个受限 Worker 步骤，并审查证据。

## 为什么不是另一个 Coding Agent

AgentGate 不选择模型、不直接写代码、不自动合并、不部署、不发布 npm 包，也不会主动唤醒 ChatGPT。它只维护闭环：

1. ChatGPT 读取项目上下文。
2. ChatGPT 创建结构化任务和小步骤。
3. AgentGate 启动一个 OpenCode Worker 步骤。
4. Worker 修改代码并提交证据。
5. AgentGate 运行验证并记录真实 diff。
6. ChatGPT 审查 diff hash 和验证结果。
7. 只有已批准的依赖步骤才能允许下一步执行。

## 安装与配置

开发阶段：

```bash
bun install
bun run build
```

OpenCode 示例配置见 `examples/opencode.jsonc`。模型 id 不要硬编码猜测，请运行：

```bash
opencode models
```

项目配置可以放在 `.agentgate/config.json`，但不要放入 MCP Token、Tunnel Secret、OAuth Token、GitHub Token 或任何 Provider API Key。

## 连接 ChatGPT

1. 在 OpenCode 项目中配置 AgentGate 插件。
2. 启动 OpenCode。
3. 打开插件输出的本地 setup 页面：`http://127.0.0.1:<port>/setup`。
4. 复制 MCP URL。
5. 在 ChatGPT Developer Mode / MCP App 设置中创建 Server URL 连接。
6. 优先使用 `Authorization: Bearer <project-token>`。为了兼容，也支持 query token，但 URL 中的 token 可能被浏览器历史或代理日志记录。

OpenCode 不运行时，ChatGPT 无法查询项目。AgentGate 不实现独立后台 daemon。

## 安全边界

AgentGate 是 OpenCode 应用层控制，不是操作系统沙箱。用户仍然可以从其他终端修改文件、禁用插件或绕过 AgentGate。AgentGate 通过 diff hash 检测漂移，并阻止 `git push`、`git reset`、`git clean`、发布、部署和基础设施 apply 等危险命令。

ChatGPT 不会获得任意 shell 或任意写文件工具。

## 开发验证

```bash
bun run lint
bun run typecheck
bun test
bun run build
bun run package:smoke
bun run secrets:scan
```

真实 ChatGPT MCP 连接和真实 OpenCode Worker smoke test 需要本机安装 OpenCode，并且 ChatGPT 当前界面支持 MCP 工具调用。
