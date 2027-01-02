# @kajitiluna/erd-cli

Schema verification for [ERD Designer](https://github.com/kajitiluna/erd-designer)
`.erd` files — compare a design against a live database or another revision, and export its
DDL, from the command line or CI.

## What is ERD Designer?

**ERD Designer** is a free, source-available tool for visually designing database schemas.
You lay out tables and relationships on a canvas and generate DDL for PostgreSQL, MySQL,
MariaDB, MS SQL Server, SQLite, BigQuery, and Snowflake. It runs in three places, all
reading and writing the same file format:

- **Browser** — [kajitiluna.github.io/erd-designer](https://kajitiluna.github.io/erd-designer)
  (no installation, no account)
- **VSCode extension** — [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kajitiluna.erd-designer)
- **Google Drive app** — [Google Workspace Marketplace](https://workspace.google.com/marketplace/app/erd_designer/952307856491)

The design is saved as a `.erd` file — plain JSON, so it lives in Git alongside the code
it describes and shows up as a readable diff in a pull request.

## Why this CLI?

A diagram checked into Git is only useful while it still describes reality. Two things
break that, and neither is visible from inside the editor:

- **The design drifts from production.** A manual `ALTER`, or a migration tool running its
  own scripts, changes the database without touching the `.erd` file.
- **A schema change lands unreviewed.** `.erd` is JSON, so a pull request diff shows moved
  coordinates and internal ids next to the one column that actually matters.

This package closes both gaps by making the comparison mechanical, so it can run in CI:
`erd-diff` turns a `.erd` revision diff into a schema-level summary a reviewer can read;
`db-diff` connects to a live database and reports where it has drifted from the design,
with exit codes a CI job can act on; `migrate-ddl` drafts the `ALTER` statements that
close the gap; `export-ddl` writes the `CREATE` statements of the whole design. None of them
ever writes to a database — `db-diff` issues `SELECT` only, and `migrate-ddl` / `export-ddl`
print SQL for you to review before you run it.

This package ships the DDL export and schema-verification commands only (`export-ddl`,
`erd-diff`, `db-diff`, `migrate-ddl`). To edit `.erd` files or drive them through an AI agent, use the
[`erd-designer` agent plugin](https://github.com/kajitiluna/erd-designer#ai-agent-integration-agent-plugin)
instead.

## Installation

| Distribution | Command | Notes |
|---|---|---|
| npm (recommended for CI) | `npx @kajitiluna/erd-cli erd-diff --file docs/schema.erd --from /tmp/base.erd` | `pg` / `mysql2` install automatically as needed for `db-diff` |
| GitHub Release | `curl -sSL -o erd-cli.cjs https://github.com/kajitiluna/erd-designer/releases/latest/download/erd-cli.cjs && node erd-cli.cjs erd-diff ...` | Single file, no `npm install` |
| Agent plugin | `node <SKILL.md dir>/scripts/erd-agent.cjs erd-diff ...` | Same commands, bundled alongside the [agent plugin](https://github.com/kajitiluna/erd-designer#ai-agent-integration-agent-plugin) |

`db-diff` needs a database driver that isn't bundled. This npm package declares `pg` and `mysql2`
as optional dependencies and installs them automatically; the other two distributions require
installing the driver yourself in the working directory (`npm install pg` or `npm install mysql2`).

To pin the version rather than resolving it on every `npx` run:

```sh
npm install --save-dev @kajitiluna/erd-cli
npx erd-cli erd-diff --file docs/schema.erd --from /tmp/base.erd
```

## Commands

### `export-ddl`

Writes the `CREATE` statements (schemas, tables, indexes, foreign keys and comments) of the whole
design, plus the queries of its DDL templates — the same output as the editor's Export DDL dialog. No database connection is needed, and
every database type the editor supports is available.

```
erd-cli export-ddl --file <path.erd> [options]

  --out <path.sql>         Write output to a file. Defaults to stdout.
  --no-table               Do not generate CREATE TABLE statements.
  --no-index               Do not generate CREATE INDEX statements.
  --no-foreign-key         Do not generate foreign key constraints.
  --no-comment             Do not generate table/column comments.
  --no-schema              Do not generate CREATE SCHEMA statements. Tables keep their schema qualification.
  --no-template            Do not generate the queries of DDL templates.
```

A template that matches no table adds nothing to the output, not even its prologue.

```sh
npx @kajitiluna/erd-cli export-ddl --file docs/schema.erd --out schema.sql
```

Anything not given on the command line — including the comment style — follows the DDL export
settings saved in the `.erd`. The `--no-*` flags only narrow the output: an item turned off in the
saved settings stays off.

### `erd-diff`

Compares two `.erd` revisions and reports the schema-level differences (added/removed tables and
columns, type changes, index and foreign-key changes, and more) in a form a reviewer can read
without diffing the raw JSON. No database connection is required, and it works with every database
dialect ERD Designer supports.

```
erd-cli erd-diff --file <path.erd> --from <path.erd> [options]

  --ignore-table <regex>       Exclude tables by name pattern. Repeatable.
  --no-index                   Skip index comparison.
  --no-foreign-key             Skip foreign key comparison.
  --no-comment                 Skip table/column comment comparison.
  --no-schema                  Compare by table name only, ignoring schema qualification.
  --no-template                Skip DDL template comparison.
  --format text|json|markdown  Output format. Defaults to text.
```

DDL templates are compared on their expanded SQL, per template and table. Added or removed
expansions, changed queries and changed prologues are reported as `template.*` differences; a newly
added template is reported even if it matches no table. `--ignore-table` also applies to the expansions
(a table without an assigned schema counts as being in the default schema). A template with an invalid
pattern on either side is reported as a warning and left out of the comparison on both sides.

```sh
git show origin/main:docs/schema.erd > /tmp/base.erd
npx @kajitiluna/erd-cli erd-diff --file docs/schema.erd --from /tmp/base.erd --format markdown
```

Exit code is always `0`, whether or not differences were found (differences are meant to be
reviewed, not to fail a build). A read failure (missing file, invalid `.erd`) exits `2`.

### `db-diff`

Compares the `.erd` design against a live database and reports where they've drifted apart. Only
`SELECT` statements are issued; nothing is written to the database.

```
erd-cli db-diff --file <path.erd> [options]

  --dsn <url>                   Connection string. ERD_DB_URL takes precedence.
  --schema <name>                Target schema (PostgreSQL). Defaults to the schemas the .erd design uses.
  --ignore-table <regex>        Exclude tables by name pattern. Repeatable. Matches either the bare
                                 table name or the schema-qualified `schema.table` form.
  --no-index                    Skip index comparison.
  --no-foreign-key              Skip foreign key comparison.
  --no-comment                  Skip table/column comment comparison.
  --no-schema                   Compare by table name only, ignoring schema qualification.
  --no-template                 Do not warn that DDL templates are not compared with the database.
  --format text|json|markdown   Output format. Defaults to text.
```

DDL templates hold arbitrary SQL and are not compared with the database. If active templates generate
queries for any compared table, a `template.unverified` warning is shown; the exit code is not affected.

```sh
export ERD_DB_URL='postgres://readonly@db.internal:5432/shop'
npx @kajitiluna/erd-cli db-diff --file docs/schema.erd
```

Pass the connection string via `ERD_DB_URL` rather than `--dsn` where possible — command-line
arguments can end up in shell history, `ps` output, and CI logs. A read-only database user is
recommended. `pg` and `mysql2` are declared as `optionalDependencies` and are installed
automatically by `npm install` / `npx`.

On PostgreSQL, without `--schema`, only the schemas the `.erd` design actually uses are scanned —
system namespaces (`pg_*`, `information_schema`) are never included unless you name one explicitly
with `--schema`. Tables created by migration tools (Flyway, Liquibase, etc.) are not excluded by
default; add them with `--ignore-table`:

```sh
npx @kajitiluna/erd-cli db-diff --file docs/schema.erd \
  --ignore-table '^flyway_schema_history$' --ignore-table '^databasechangelog'
```

Supported dialects for this command: PostgreSQL, MySQL, MariaDB. `erd-diff` above supports every
dialect ERD Designer supports, since it never connects to a database.

| Exit code | Meaning |
|---|---|
| `0` | No differences found |
| `1` | Differences found |
| `2` | Execution error (connection failure, missing driver, invalid `.erd`, unsupported dialect) |

If a table has never had its comment set, `--no-comment` avoids a wall of noise on the first run.

### `migrate-ddl`

Generates `ALTER` and `CREATE TABLE` statements that bring a database — or another `.erd` revision — in line with the
design. Nothing is applied automatically; the output is a draft to review before running it.

```
erd-cli migrate-ddl --file <path.erd> [options]

  --dsn <url>              Target database. ERD_DB_URL takes precedence. Mutually exclusive with --from.
  --from <path.erd>        Compare against another .erd revision instead of a live database.
  --schema <name>          Target schema (PostgreSQL; database connections only). Design tables in
                           other schemas are left out.
  --out <path.sql>         Write output to a file. Defaults to stdout.
  --allow-destructive      Emit destructive operations (DROP ...) without commenting them out.
  --ignore-table <regex>   Exclude tables by name pattern. Repeatable.
  --no-template            Do not generate statements for DDL templates.
```

```sh
# From a live database
ERD_DB_URL='postgres://readonly@db.internal:5432/shop' \
  npx @kajitiluna/erd-cli migrate-ddl --file docs/schema.erd --out /tmp/migrate.sql

# From another .erd revision (no database connection needed)
git show origin/main:docs/schema.erd > /tmp/base.erd
npx @kajitiluna/erd-cli migrate-ddl --file docs/schema.erd --from /tmp/base.erd
```

Destructive operations (`DROP COLUMN` / `DROP TABLE` / `DROP INDEX` / dropping a constraint) are
commented out by default; pass `--allow-destructive` to emit them as executable SQL. Differences
that cannot be safely turned into SQL (e.g. adding a `NOT NULL` column with no `DEFAULT`, since
existing rows' values are unknown) are marked `-- unsupported:` rather than silently dropped.
Tables missing from the target are generated as `CREATE TABLE` (plus their indexes, foreign keys and
comments, and `CREATE SCHEMA` when a non-default schema is missing), using the same logic as `export-ddl`.
`--no-index`, `--no-foreign-key` and `--no-comment` apply to them as well.

DDL templates: with `--from`, added template expansions are emitted as executable SQL. Changed or
removed ones and changed prologues are marked `-- unsupported:` with the before/after SQL. Templates
also apply to tables that the same script creates. With `--dsn`, templates are not compared with the
database: only the queries for tables that the script creates are emitted, and their prologues are
commented out as `-- unsupported:` (apply them manually if not applied yet). A warning is shown (and
noted in the script header). `--no-template` suppresses the queries and the warning.

## CI integration

```yaml
name: ERD schema check

on:
  pull_request:
    paths:
      - 'docs/schema.erd'
  schedule:
    # Drift from production happens independently of PRs, so also run on a schedule.
    - cron: '0 0 * * *'

permissions:
  contents: read

jobs:
  erd-diff:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v6
      - uses: kajitiluna/erd-designer@github-action/schema-diff/v27.01.02
        with:
          file: docs/schema.erd

  db-diff:
    runs-on: ubuntu-latest
    environment: staging
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with:
          node-version: 22
      - name: Check schema drift
        env:
          ERD_DB_URL: ${{ secrets.ERD_DB_URL }}
        run: |
          npx @kajitiluna/erd-cli db-diff \
            --file docs/schema.erd --ignore-table '^flyway_schema_history$'
```

The `erd-diff` job uses the [schema diff action](https://github.com/kajitiluna/erd-designer/blob/main/action.yml) of this repository. It compares the `.erd` file
with the base branch and posts the changes as a pull request comment, updating the same comment on every push.
No comment is created while the schema is unchanged, for example when only the layout was edited.
Use `actions/checkout` without `ref`. If you check out the head commit, changes merged into the base branch after the pull request
was created also appear in the report.

| Input | Default | Description |
|---|---|---|
| `file` | (required) | Path of the `.erd` file, relative to the repository root. Add one step per file. |
| `cli-version` | `latest` | Version of `@kajitiluna/erd-cli` to run. Pin it for reproducible results. |
| `github-token` | the job token | Token used to write the comment. |

The `has-differences` output is `true` when the schema changed. The result is also written to the job summary;
for pull requests from a fork, whose token cannot write comments, the summary is the only place it appears.
The action needs Node.js 20 or later, which GitHub-hosted runners already have.

The `db-diff` job is scheduled independently of PRs because drift from a manual `ALTER` has nothing
to do with pull requests — only a recurring check catches it.

## License

Apache-2.0 with the Commons Clause License Condition v1.0. Commercial use is permitted, but selling the
software or a product or service based on it is not. See the LICENSE file for the full terms.
