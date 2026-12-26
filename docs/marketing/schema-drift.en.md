# Fail CI when your ER diagram lies

> Disclosure: I develop ERD Designer, the tool used in this post.

An ER diagram in the repository is useful until someone runs a manual `ALTER` on production.
After that it is still there, still looks right, and is wrong.

Here is how to make CI notice.

## Check the design against the database

Keep the diagram in Git as a `.erd` file, which is plain JSON, and run this against a database:

```sh
export ERD_DB_URL='postgres://readonly@db.internal:5432/shop'
npx @kajitiluna/erd-cli db-diff --file docs/schema.erd
```

It reports missing tables, type mismatches, index and foreign key differences, and more.
Only `SELECT` statements are issued, and the exit code tells the job whether anything drifted.
PostgreSQL, MySQL, and MariaDB are supported.

Run it on a schedule, not only on pull requests. A manual `ALTER` does not open a pull request.

## Make design changes reviewable

The JSON diff of a diagram is mostly coordinates and ids. This action comments the schema-level changes instead:

```yaml
on:
  pull_request:
    paths: ['docs/schema.erd']

permissions:
  contents: read
  pull-requests: write

jobs:
  schema-diff:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: kajitiluna/erd-designer@action-v1
        with:
          file: docs/schema.erd
```

The comment is updated on every push. Moving tables around does not create one.

## Close the gap

`migrate-ddl` drafts the `ALTER` and `CREATE TABLE` statements for the difference.
It never applies them. Treat the output as a draft to review, not as a migration tool.

## When this is the wrong tool

If your migration files are the source of truth, tools such as Atlas or Flyway check drift against those directly.
This approach is for teams whose source of truth is the diagram.

The editor runs in [VS Code](https://marketplace.visualstudio.com/items?itemName=kajitiluna.erd-designer)
or [the browser](https://kajitiluna.github.io/erd-designer), with no account needed.
It is free and source-available: Apache 2.0 with the Commons Clause, so commercial use is fine but selling the tool is not.
