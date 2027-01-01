# ERD Designer

ERD Designer is a free, source-available tool for visually designing database schemas within VSCode.
Design your tables and relationships, generate DDL scripts, and export specification documents
— all without leaving your editor.

Your coding agent can edit the diagram too — the extension ships an agent plugin (CLI + skill)
for Claude Code and GitHub Copilot CLI, plus a built-in [MCP](https://modelcontextprotocol.io/) server,
so AI assistants read and edit the very same diagram you have open.

Diagrams are saved as `.erd` files — plain JSON you can review in a pull request.
The same file also opens in the [browser app](https://kajitiluna.github.io/erd-designer)
and the [Google Drive app](https://workspace.google.com/marketplace/app/erd_designer/952307856491).

Inspired by [ERMaster](https://ermaster.sourceforge.net/index.html), built for the modern development workflow.
Existing ERMaster `.erm` files open directly and are converted to `.erd`.

## A good fit when you

- **Deliver table specifications** — export Excel definition documents from the same diagram you design in
- **Need the design to match the real database** — detect drift from PostgreSQL, MySQL, or MariaDB in CI
- **Model BigQuery** — `STRUCT` / `ARRAY<T>` columns and `NOT ENFORCED` keys
- **Are moving from ERMaster** — keep your `.erm` diagrams, without Eclipse

## Screenshots

| ![Canvas](images/01_canvas.png) |
|:--:|
| Main canvas view with tables and relationships |

| ![Edit Column](images/02_edit-column.png) | ![Add relation](images/03_add-relation.gif) |
|:--:|:--:|
| Editing table columns using shared models | Creating relationships between tables |

| ![Select color](images/04_color.png) | ![Perspective](images/05_canvas-perspective.gif) |
|:--:|:--:|
| Customizing table and memo colors | Organizing tables by perspectives |

## Features

### Visual Database Design
- **Drag-and-drop table design** — Create and arrange tables, define columns, and set constraints on an interactive canvas
- **Relationship management** — Define 1:1 and 1:N relationships visually with automatic foreign key synchronization
- **Perspectives** — Organize large schemas into multiple views (e.g., by module or feature) for better manageability
- **Memo notes** — Add foreground/background memo notes to annotate your design

### AI Agent Integration
- **Agent plugin (CLI + skill)** — A plugin with a bundled CLI (for Claude Code and GitHub Copilot CLI)
lets coding agents edit `.erd` files directly, with lower token overhead and no need to keep VS Code running.
See the [GitHub repository](https://github.com/kajitiluna/erd-designer#ai-agent-integration-agent-plugin)
- **MCP Server** — Alternatively, a built-in [Model Context Protocol](https://modelcontextprotocol.io/)
server enables AI assistants like Claude to read and modify your ER diagrams programmatically.

### Column Reuse & Sharing
- **Column Share Model** — Define a column once, reuse it across multiple tables. Type changes propagate automatically
- **Column Groups** — Bundle commonly used columns (e.g., `created_at`, `updated_at`) and apply them to tables in bulk

### Import & Export
- **DDL export** — Generate CREATE TABLE scripts for PostgreSQL, MySQL, MariaDB, MS SQL Server, SQLite, BigQuery, and Snowflake
- **DDL import** — Import existing DDL scripts to auto-generate ER diagrams
- **ERMaster import** — Open `.erm` files (MySQL, PostgreSQL, SQLite, SQL Server); the original file is never modified
- **Specification documents** — Export table definitions as Excel files
- **Image export** — Export as PNG, SVG, or interactive HTML with pan/zoom and perspective switching;
  SVG and HTML files also open view-only details of tables, columns and relations by double-click

### Schema Verification (CLI)
A standalone CLI answers what the editor can't: does the design still match reality?
Wire it into CI to catch drift and review schema changes mechanically.
- **`export-ddl`** — Write the `CREATE` statements of the whole design, same as the editor's DDL export
- **`erd-diff`** — Compare two `.erd` revisions and get a schema-level summary of what changed, without diffing the raw JSON.
No database connection needed. DDL templates are compared too (`--no-template` skips them)
- **`db-diff`** — Check that the design still matches a live PostgreSQL, MySQL, or MariaDB database.
Read-only (`SELECT` only), with CI-friendly exit codes
- **`migrate-ddl`** — Generate `ALTER` and `CREATE TABLE` statements that close the gap. Nothing is applied automatically.
DDL templates are not compared with a live database: only the queries for newly created tables are emitted (a warning is shown)

See the [CLI reference](https://github.com/kajitiluna/erd-designer/blob/main/packages/erd-cli/README.md)
for installation and all options.

## Supported Databases

- **PostgreSQL** — Schema support, array types, GIN/GiST/BRIN indexes
- **MySQL** — CHARACTER SET / COLLATE, FULLTEXT / SPATIAL indexes, Auto Increment
- **MariaDB** — MySQL-compatible DDL, UUID / INET4 / INET6 types, Auto Increment
- **MS SQL Server** — Schema support, clustered indexes, Identity columns
- **SQLite** — Type affinity based column types, rowid-based auto numbering (table-level PRIMARY KEY),
comments as `--` lines, foreign keys emitted as guidance comments
- **BigQuery** — Dataset (schema) support, `ARRAY<T>` / `STRUCT` types, `NOT ENFORCED` primary / foreign keys,
`OPTIONS(description=...)` comments
- **Snowflake** — Schema support, inline `COMMENT` syntax, AUTOINCREMENT, semi-structured types (VARIANT / OBJECT / ARRAY)

PostgreSQL/MySQL-compatible databases such as Amazon Aurora, CockroachDB, and TiDB can generally be modeled
using the corresponding dialect.

## Getting Started

1. Run **ERD Designer: New Diagram** from the Command Palette and choose where to save the `.erd` file
   (or create an empty file with the `.erd` extension yourself and open it)
2. The ERD Designer editor will automatically launch
3. Enter a diagram name and select your database
4. Start designing your database schema!

## How to Use

### Creating Tables
1. Select **Create Table** mode from the toolbar
2. Click on the canvas where you want to place a new table
3. Define columns with types, constraints, and comments
4. Use shared column models for consistency across tables

### Defining Relationships
1. Select **Create Relation** mode from the toolbar
2. Click on a source table, then click on a target table to create a relationship
3. Configure relationship types (1:1, 1:N)
4. Set foreign key constraints and naming conventions

### Organizing Your Diagram
- Use perspectives to create different views of your schema
- Group related tables by feature or module
- Apply colors to tables and memos for visual organization

### Use MCP Server (Experimental)

ERD Designer includes an experimental MCP (Model Context Protocol) Server
that allows AI assistants to interact with your ERD files.

#### Setup

1. **Enable MCP Server in VS Code Settings**
   - Open VS Code Settings (Cmd+, on macOS)
   - Search for "ERD Designer"
   - Check "Enable MCP Server"

2. **Configure MCP Server**
   - Create or edit `.vscode/mcp.json` in your workspace
   - Add the following configuration:
   ```json
   {
     "servers": {
       "erd-designer-mcp": {
         "type": "http",
         "url": "http://localhost:53753/mcp"
       }
     }
   }
   ```

3. **Start Using**
   - Once configured, AI assistants with MCP support can access and modify your ERD files
   - The server runs locally on port 53753 when enabled

#### Important Notes

- This feature is experimental and subject to change
- The MCP Server only runs when VS Code is active
- Only ERD files currently open in VS Code can be accessed and modified
- Ensure the port 53753 is not blocked by firewall settings
- If you use Claude Code or GitHub Copilot CLI,
consider the [agent plugin](https://github.com/kajitiluna/erd-designer#ai-agent-integration-agent-plugin) instead:
it edits `.erd` files directly through a bundled CLI and consumes far fewer context tokens than the MCP tool schemas

## Sample File

Try ERD Designer with a ready-made sample:
- [sample-ec_mysql.erd](https://github.com/kajitiluna/erd-designer/raw/main/samples/sample-ec_mysql.erd)
(Right-click and select "Save link as...", then open in VS Code)

## Documentation

For detailed documentation and advanced features,
please visit the [Wiki](https://github.com/kajitiluna/erd-designer/wiki).

Browser and Google Drive versions are also available
— see the [GitHub repository](https://github.com/kajitiluna/erd-designer).

## Requirements

- Visual Studio Code version 1.105.0 or higher

## Known Issues

Please report issues on [GitHub Issues](https://github.com/kajitiluna/erd-designer/issues).

## Contributing

Contributions are welcome!
See [CONTRIBUTING.md](https://github.com/kajitiluna/erd-designer/blob/main/CONTRIBUTING.md) for how to set up the project,
or open an [Issue](https://github.com/kajitiluna/erd-designer/issues/new/choose) with questions and ideas.

If ERD Designer is useful to you,
a [star on GitHub](https://github.com/kajitiluna/erd-designer) helps other developers find it.

## License

This extension is licensed under the Apache License 2.0 with the Commons Clause License Condition v1.0.
Commercial use is permitted, but selling the software or a product or service based on it is not.
See the [LICENSE](https://github.com/kajitiluna/erd-designer/blob/main/LICENSE) file for details.
