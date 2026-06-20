# Contributing

Use Bun and Node 22.

```bash
bun install
bun run typecheck
bun test
bun run build
bun run package:smoke
```

Keep changes scoped to the delivery gate model. Do not add ChatGPT-facing arbitrary shell or write tools without a separate security design.

When changing OpenCode integration code, verify the current `@opencode-ai/plugin` and `@opencode-ai/sdk` types instead of guessing API signatures.
