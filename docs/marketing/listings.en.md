# Listing entries

Check the contribution rules of each list before submitting. Lists that accept only OSI-approved
licenses are out of scope, because the Commons Clause does not qualify.

## One line

ERD Designer — Free, source-available ER diagram editor for VS Code, the browser, and Google Drive. Exports DDL and Excel specifications, and checks the design against a live database in CI.

## Agent plugin (`github/awesome-copilot`, Claude plugin lists)

- Name: `erd-designer`
- Repository: https://github.com/kajitiluna/erd-designer
- Description: Lets a coding agent create and edit ER diagrams (`.erd`) through a bundled CLI: add tables, columns, and relations, export DDL, and compare the design with another revision or a live database. No running app or MCP server is required.
- Requirement: Node.js 22 or later
- Status: experimental

Validate `agent-plugin/plugin.json` first, following `docs/guidelines/agent-plugin-manifest.md`.

## MCP server lists

- Description: MCP server built into the ERD Designer VS Code extension. AI assistants can read and edit the ER diagrams that are open in VS Code.
- Transport: HTTP, `http://localhost:53753/mcp`
- Setup: enable `erdDesigner.mcpServer.enabled` in the VS Code settings
- Status: experimental
