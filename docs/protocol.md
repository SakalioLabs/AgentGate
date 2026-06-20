# Protocol

## HTTP

- `GET /setup`: local-only setup page.
- `GET /healthz`: authenticated health check.
- `POST /mcp`: Streamable HTTP MCP requests.
- `GET /mcp`: Streamable HTTP session requests.
- `DELETE /mcp`: Streamable HTTP session close.

## Authentication

Use `Authorization: Bearer <token>`. `agentgate_token` and `token` query parameters are accepted for MCP client compatibility.

## Tool Result Shape

Tools return text content plus structured content. Large evidence is paginated through `agentgate_get_evidence`.

## MCP Tools

See README for the complete list. Tool names are stable for v0.1.
