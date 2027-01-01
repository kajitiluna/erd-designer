# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.20261228] - 2026-12-28

### Added

- **Japanese display**:

  The screens are now shown in Japanese when the environment is Japanese, and in English otherwise.
  The browser editions follow the browser language, and the VS Code extension follows the display language of VS Code.
  Adding `?lang=ja` or `?lang=en` to the URL overrides the browser language.
  Exported specifications (Excel / Google Sheets) and interactive HTML / SVG files use the same language as the screen.
  Button names on the canvas operation menu, import result details, VS Code notifications, the CLI
  and the MCP server remain in English.

### Fixed

- **VS Code extension**:

  Opening a broken `.erd` file now shows an error message instead of a loading indicator that never ends.

- **Index and unique key editing**:

  Long column names now wrap instead of overlapping the data type and the sort order.
  For PostgreSQL, the dialog is wider so that Sort Order and Nulls Order are no longer cut off.

### Added

- **Tutorial for shared columns**:

  The first time you open a column dialog in a diagram that already has columns to reuse, a short video explains
  how shared columns work. If you start typing right away, it waits until the next time you open the dialog.
  The `?` button in the dialog shows it again, and a link opens the manual.
  The tutorial is in Japanese when the browser or VSCode is set to Japanese, and in English otherwise.
  The video is loaded from the public site only when the tutorial opens; without a connection the text is still shown.

- **Confirmation when a new column matches an existing one**:

  When a new column has the same physical name and type as an existing column definition, the editor asks whether to
  use the shared definition or register the column separately.

- **Usage of a shared column**:

  The column dialog shows how many other tables use the shared definition, because changes to its name, type or description
  apply to all of them. Hover the count to see the table names.

### Changed

- **Clearer entry to column reuse**:

  The search icon in the column and struct dialogs is now a labeled button: "Reuse existing column"
  ("Reuse existing struct") for a new column, and "Change" for one that already uses a shared definition.
### Added

- **View-only dialogs in HTML / SVG exports**:

  Double-clicking a table or a relation line in an exported file opens a dialog with its full definition,
  and double-clicking a column in the table dialog opens the column's. Nothing can be edited.
  Close a dialog with Esc or the Close button.
  Exported files now always contain these definitions, including default values, check expressions,
  unique keys, indexes and other DDL options, so review them before sharing a file outside your team.

### Fixed

- **SVG export with control characters**:

  An exported SVG file can now be opened even when a name or description contains an invisible control character.
### Fixed

- **Window size of the Excel specification**:

  The exported Excel file now records an initial window size, so that it no longer relies on the default size of Excel,
  which could fill the whole display on macOS.
### Added

- **New Diagram command and walkthrough (VS Code)**:

  `ERD Designer: New Diagram` in the Command Palette asks where to save and opens a new `.erd` file,
  so an empty file no longer has to be created by hand. If the chosen file already exists, it is opened without being overwritten.
  The Welcome page now has a "Get Started with ERD Designer" walkthrough covering a first diagram, importing an existing schema,
  and exporting the Excel specification.

- **GitHub Action for schema changes in pull requests**:

  `uses: kajitiluna/erd-designer@github-action/schema-diff/v27.01.02` comments the table and column level changes of a `.erd` file on a pull request
  and keeps the same comment up to date. See the erd-cli README for the inputs.


## [0.20261226] - 2026-12-26

### Added

- **Edit Lock**:

  Preferences > Edit Lock protects a diagram from accidental changes. The setting is saved in the `.erd` file and is off
  by default. When it is on, the diagram opens locked, and a switch next to the title shows the state and unlocks it.
  Unlocking is temporary: reopening the diagram locks it again. While locked, tables, memos, relations and settings
  cannot be changed and dialogs are view-only, but selecting, searching and every export still work
  (the Export DDL options are not saved). Changes made by the CLI, AI agents or another window are applied regardless.
  If the lock is turned on elsewhere while you are editing, this window starts unlocked so that you can finish.

- **Column order on unique key and index markers**:

  The `+` (unique key) and `*` (index) markers on the canvas can now show each column's position in the key,
  such as `+1` and `*2`. Preferences > Display Style > UniqueKey / Index switches between the symbol only,
  the numbered marker, and no marker, and the choice is saved in the `.erd` file.
  New diagrams start with numbered markers; existing files keep the symbol only.
  The diagram in HTML / SVG exports follows the setting, and the table tooltip always shows the numbers,
  both on the canvas and in the exported files.
  AI agents can set it with `displayMarkerStyle` on the `update-document` tool.

### Fixed

- **Resizing multi-line text fields**:

  Multi-line fields such as Description, Check Expression and the DDL inputs can now be resized vertically,
  and the text area grows with them.

- **Canvas shortcuts after using a switch**:

  Canvas shortcuts such as Undo no longer stop working while a switch or checkbox on the canvas has the focus.


## [0.20261220] - 2026-12-20

### Added

- **Virtual relations**:

  A relation can now be marked as Virtual with the new switch next to Relation Name in the Edit Relation dialog.
  A virtual relation is drawn on the canvas as a dashed line, but is not output as a foreign key constraint in DDL
  and is ignored by schema comparison (`erd-cli` `erd-diff`, `db-diff` and `migrate-ddl`).
  ON UPDATE / ON DELETE are locked while it is virtual, and the relation summary card shows "Virtual (no FK constraint)".
  AI agents can set it with `relationType` on the `create-relation` / `update-relation` tools.

### Changed

- **Relation summary card**:

  The card now labels each side as PARENT / CHILD with its cardinality, and the arrow between the tables
  is labelled "references" and points from the child table to the parent table it references.
  The exported interactive HTML viewer matches.

### Fixed

- **Placeholder guide in the DDL template dialog**:

  The Placeholders guide in the DDL template edit dialog can now be selected and copied,
  so placeholders and examples can be pasted into the query.


## [0.20261212] - 2026-12-12

### Added

- **DDL templates**:

  Preferences > DDL Templates registers extra SQL that the DDL export emits for every matching table,
  such as an `updated_at` trigger, so new tables never miss it. Each template has an optional prologue emitted once,
  and a per-table query with `${table}`, `${simpleTable}`, `${schema}` and `${column}` placeholders.
  Tables are matched by full-match regexes on the table name and/or a column name; templates are emitted
  in list order between the foreign keys and the comments, and can be switched off with "Table templates"
  in the Export DDL dialog. AI agents can manage them with the `list` / `add` / `update` / `delete` / `move-ddl-template` tools.

- **`export-ddl` command in erd-cli**:

  `erd-cli export-ddl --file <path.erd>` writes the `CREATE` statements of the whole design to stdout,
  or to a file with `--out <path.sql>` — the same output as the editor's Export DDL dialog, without opening it.
  The DDL export settings saved in the `.erd` are used, and `--no-table` / `--no-index` / `--no-foreign-key` /
  `--no-comment` / `--no-schema` / `--no-template` narrow the output further.

- **DDL templates in erd-cli comparisons**:

  - `erd-diff` compares the expanded SQL of each template per table and reports added, removed, and changed
    queries and prologues as `template.*` differences.
  - `migrate-ddl --from` emits added template queries as executable SQL, and marks changed or removed ones
    as `-- unsupported:` with the before/after SQL.
  - `db-diff` and `migrate-ddl --dsn` cannot compare templates with a live database, so they show a warning
    (the exit code is unaffected). `migrate-ddl --dsn` still emits the queries for the tables it creates,
    with prologues commented out.
  - `--no-template` skips templates in every command.

### Changed

- **`migrate-ddl` generates `CREATE TABLE` for missing tables**:

  Tables missing from the target are now generated as `CREATE TABLE` with their indexes, foreign keys, and comments,
  plus `CREATE SCHEMA` for a missing non-default schema, instead of being marked `-- unsupported:`.
  `--no-index`, `--no-foreign-key`, and `--no-comment` apply to them. With `--dsn` and `--schema`,
  design tables in other schemas are left out instead of being treated as missing.

- **Selection mark in the DB Schema dialog**:

  The selected schema row now shows a check mark.

### Fixed

- **Leftover references after deleting tables, columns, or memos**:

  Deleting a table now also removes the relations in which it is the parent table, not only those in which it is the child.
  Removing a column takes it out of the table's unique keys and indexes, and updates the relations that use it:
  a relation loses the pairs whose parent column is gone, and is deleted when a child column is gone or no pair remains.
  Deleted tables and memos are also removed from perspectives.


## [0.20261205] - 2026-12-05

### Added

- **Theme switch in HTML / SVG exports**:

  Exported HTML and SVG files have a theme selector in their toolbar: Default, Light, or Dark.
  Default follows the viewer's OS setting. Table, memo, and relation colors are adjusted for dark backgrounds
  the same way as on the canvas. PNG and specification exports are still rendered in light.

- **Relation summary card and table tooltip in HTML / SVG exports**:

  Clicking a relation line in an exported file shows the same summary card as the canvas
  and highlights the paired columns. Clicking a table selects it, and its tooltip appears when zoomed out below 50%,
  or at any zoom while "Show Columns" hides some columns. Click an empty area or press Esc to clear the selection.
  Dragging still pans the diagram.

- **Descriptions in HTML / SVG exports**:

  Hovering a table header or a column in an exported file shows its description,
  and hovering a unique key / index marker shows the key name.

### Fixed

- **SVG export table and memo rendering**:

  Tables in SVG exports now show unique key (+) and index (*) markers, the schema-qualified table name,
  the PK-and-FK column color, "TZ" for "TIME ZONE", and options in the canvas notation such as "(UNN)".
  Memo text is drawn at the same size as on the canvas instead of smaller.


## [0.20261129] - 2026-11-29

### Added

- **Ctrl/Cmd+Enter in more dialogs**:

  Ctrl/Cmd+Enter now confirms the Column Group picker, Export DDL, Import from DDL (Check DDL, then Import),
  and the search dialogs. Nothing happens while the corresponding button is disabled.

- **Double-click hint in the column picker**:

  The index and unique key column picker now shows that double-clicking a column adds or removes it.

### Changed

- **Insertion line when reordering columns by drag**:

  Dragging a row in the table edit dialog's column list now shows a line between rows where it will be inserted,
  instead of highlighting the row under the pointer. Dropping on the upper or lower half of a row inserts above or below it.

### Fixed

- **Ctrl/Cmd+Enter while a button or row has focus**:

  Ctrl/Cmd+Enter did not confirm editing dialogs when focus was on a button, a list row, or a closed dropdown.
  It now confirms the dialog wherever the focus is, except in an open dropdown.

- **Delete/Backspace in the table edit dialog's column list**:

  Delete/Backspace did not remove the focused column. It now removes it,
  except for rows that the Remove button cannot remove (child columns of a relation).


## [0.20261123] - 2026-11-23

### Added

- **Table name in the tooltip when zoomed out**:

  When the canvas is zoomed out below 50%, selecting a table always shows its tooltip, regardless of the column display style.
  The tooltip starts with the table name in the table's header color, so the table can be identified
  even when its text is too small to read.


## [0.20261108] - 2026-11-08

### Added

- **Edit mode shortcuts**:

  On the canvas, G switches to Grab, T to Create table, R to Create relation, M to Create memo, and Esc back to Select.
  Presses with Ctrl/Cmd/Alt/Shift, auto-repeat, or during IME composition are ignored.

- **Keyboard shortcut help**:

  A panel listing the canvas shortcuts opens at the bottom left with "/" or the help button on the control panel,
  and closes with "/", Esc, or its close button.

- **Movable and compact control panel**:

  The control panel can be dragged by the handle at its top.
  Double-clicking the handle switches between the normal layout and a compact layout at the bottom left of the screen.
  The chosen layout is remembered for the next session.

- **Keyboard confirmation in the Column Group picker**:

  A Column Group can be chosen and confirmed with the keyboard.
  When changing a column's group, the current group is preselected, and OK stays disabled until a different group is chosen.

### Changed

- **License**:

  The license is now the Apache License 2.0 with the Commons Clause License Condition v1.0.
  Commercial use remains permitted, but selling the software or a product or service based on it is not.
  Releases published before this change remain under the Apache License 2.0 alone.

- **Return to Select mode after creation**:

  Confirming the dialog of a new table or relation now switches the edit mode back to Select.

- **Primary key for new child columns**:

  When a relation adds new columns to a child table that has no primary key,
  those columns become the child table's primary key (and NOT NULL), forming an identifying relationship.

### Fixed

- **PostgreSQL date/time default value candidates**:

  The default value candidates for PostgreSQL date and time types (`CURRENT_DATE`, `CURRENT_TIMESTAMP`, `LOCALTIMESTAMP`, etc.)
  were missing. They are restored, and files saved without them pick them up when opened.

- **Relation lines after window resize**:

  Relation lines no longer drift away from tables after the window is resized.


## [0.20261102] - 2026-11-02

### Added

- **Table duplication**:

  Selected tables can now be duplicated with Ctrl/Cmd+D on the canvas or the new Duplicate button on a table's control panel.
  The copies are placed slightly below and to the right of the originals and become the selection.
  Table, index, and unique key names get a `_copy` suffix (`_copy2`, `_copy3`, ... when the name is taken),
  while column names stay the same. Shared column definitions and Column Groups are referenced as-is,
  relations are not copied, and each copy joins every perspective that contains its original.
  A duplication is undone in one step.

- **Keyboard navigation on the canvas**:

  Tab moves focus from table to table and selects the focused table, panning the canvas when the table is out of view.
  From a selected table, Tab moves into its control panel and then on to the next table; Shift+Tab goes back the same way.

- **Keyboard operation of lists in dialogs**:

  The column list of the table edit dialog, the index and unique key column picker, grid views,
  the perspective and schema lists, and the search results can now be operated with the keyboard:
  - Arrow keys move between rows, Space selects, Enter edits or confirms, and Delete/Backspace removes a row.
  - Ctrl/Cmd+arrow reorders rows; in the index and unique key column picker it also moves a column between the two lists.
  - Each list is a single Tab stop. In the search dialog, ↓ moves from the search box to the results.

- **Keyboard confirmation in dialogs**:

  Ctrl/Cmd+Enter runs the OK action of editing dialogs. Plain Enter does the same in single-line fields,
  but not in multi-line text, open dropdowns, buttons, or during IME composition.
  Delete and unlink confirmations focus the confirming button, so Enter confirms them.
  The color picker opens with Enter or Space, and its swatches can be chosen with the arrow keys.

### Changed

- **Browser shortcuts no longer leave the diagram**:

  While the diagram is shown, the browser's back/forward shortcuts (Cmd/Ctrl+←/→, Cmd+[ / ], Alt+←/→)
  and the bookmark shortcut (Cmd/Ctrl+D) are ignored outside text inputs,
  so a stray key press no longer navigates away from the page.

### Fixed

- **Memo delete confirmation title**:

  The confirmation dialog for deleting a memo now reads "Delete memo?" instead of "Delete table?".


## [0.20261017] - 2026-10-17

### Added

- **Character set, collation, and DDL expressions in the specification export**:

  Excel and Google Sheets specifications now include the options that appear in the DDL:
  - The column list and each table sheet add Character Set, Collate, Check Expression,
    and Other Option Expression columns to the right of Description, only when at least one column uses them.
  - Each table sheet adds a "Table Options Specification" section with the table's character set, collation,
    check expression, other definition expression, and other table option expression, listing only the values that are set.
  - In a column's check expression, `${this}` is replaced with the column's physical name.
    In a table's check expression, `${<physical column name>}` is replaced when it matches a simple column of the table;
    any other placeholder is left as written.
    Unlike the DDL, the physical names are shown unescaped.

### Changed

- **Empty-field labels and placeholders are easier to tell apart from entered values**:

  Labels shown inside an empty input field and placeholder text are now displayed in a muted color and italic,
  so they are no longer mistaken for values that have been entered. Labels in an error state keep their red color.

- **More compact table rows**:

  Rows in the column list of the table edit dialog and in grid views are shorter,
  so more rows fit on screen without scrolling.


## [0.20261011] - 2026-10-11

### Added

- **Dark theme**:

  A new theme button on the canvas lets users choose Light, Dark, or Default,
  where Default follows the OS setting in the browser and the color theme in VS Code.
  Table, memo, and relation colors are adjusted automatically for dark backgrounds
  without changing the colors saved in the `.erd` file.
  The choice is remembered and shared across browser tabs and VS Code panels.
  Light remains the initial theme, and image, SVG, HTML, and specification exports are always rendered in light.

### Changed

- **MCP Server / Agent plugin: table size is always reported**:

  `view.size` returned by the table tools (e.g. `list-tables`) is now always present,
  with a `source` of `"drawn"` (measured on the rendered canvas)
  or `"estimated"` (approximated when the canvas is not rendered, such as in the agent CLI).
  The tool descriptions and the skill now guide agents to check existing table rectangles and keep a margin,
  so newly added or moved tables no longer overlap existing ones.


## [0.20261003] - 2026-10-03

### Added

- **Relation summary card**:

  Selecting a relation line now shows a card above its control panel summarising the relation:
  its name, the parent and child tables, the paired columns, the cardinality on each side,
  and the ON UPDATE / ON DELETE actions.

### Fixed

- **VS Code panel missing external file changes**:

  A `.erd` file changed outside the editor is now reflected in the open panel on Windows,
  when no folder is open, when the file is outside the workspace, when its folder path
  contains glob characters, and when the file is replaced (save via temporary file + rename, `git checkout`).

- **Duplicated edits after a VS Code panel reload**:

  After the webview reloaded, a single MCP edit could be applied to the same panel several times,
  adding extra saves and undo history entries. Each edit is now applied once.

- **Nested struct-column dialogs stacking on top of each other**:

  Opening a struct column inside another struct column no longer restores the child dialog
  at exactly the parent's position and size, which hid the parent and made it impossible to grab.

- **Local document saves lost or blocked across tabs**:

  Rapid consecutive edits to a browser-stored document no longer cause a false conflict that stopped all further saves,
  and an edit queued before another tab's update is no longer saved over that tab's newer content.
  A save is also reported as successful only after it has actually been committed.


## [0.20260922] - 2026-09-22

### Added

- **Draggable and resizable edit dialogs**:

  Table, column, struct-column, column-group, and search dialogs can now be repositioned by
  dragging their header and resized from any edge or corner. Some dialogs remember their last
  position and size for the session.

- **Keyboard-only navigation in edit dialogs**:

  Opening an edit dialog now focuses its first field automatically. In column lists, arrow keys
  move the row selection and Enter opens the edit dialog for the focused row.

### Changed

- **Physical display-name style hides logical-name fields**:

  When the document's display name style is set to Physical, the logical name field/column is
  now hidden in the table, column, struct-column, and column-group edit dialogs and in search results
  — matching the canvas, which already hid logical names under this style.

- **.erd documents stay in sync across multiple windows and tabs**:

  Editing a document in one browser tab, VS Code panel, or another synced window now reflects
  in the others without manual reload. This covers local documents (via BroadcastChannel),
  Google Drive documents (near-immediate on the same machine),
  and VS Code panels open on the same `.erd` file, including document rename.

### Fixed

- **Column type filter no longer commits the wrong type on Enter**:

  Typing a column type such as `int` and pressing Enter used to risk confirming an unrelated match (e.g. `tinyint`)
  because the filtered list wasn't ranked. Matches are now ranked exact, then prefix, then substring,
  and the top match is highlighted so Enter commits the expected type.

- **Escape no longer fails to close edit dialogs**:

  Pressing Escape inside a dialog's text field stopped closing the dialog once fields began auto-focusing on open.
  Only Enter now stops event propagation, so Escape reaches the dialog's close handler again.


## [0.20260910] - 2026-09-10

### Added

- **Schema verification from the command line**:

  A new CLI checks whether a `.erd` design still matches reality, from a terminal or a CI job.
  Install it with `npm install -g @kajitiluna/erd-cli`, or download `erd-cli.cjs` from the GitHub Release.

  - **`erd-diff`** — Summarize what changed between two `.erd` revisions, without diffing the raw JSON.
    Output as text, JSON, or markdown to post as a pull request comment
  - **`db-diff`** — Report where a live PostgreSQL, MySQL, or MariaDB database has drifted from the design.
    Read-only, and exits with a distinct code when drift is found so CI can gate on it
  - **`migrate-ddl`** — Draft the `ALTER` statements that close the gap.
    Nothing is applied automatically, and destructive statements stay commented out unless explicitly allowed

  See [packages/erd-cli/README.md](packages/erd-cli/README.md) for connection settings, all options,
  and a GitHub Actions example.

### Changed

- **Agent plugin: the bundled CLI is now `erd-agent.cjs`**:

  The script shipped with the skill moved from `scripts/erd-cli.cjs` to `scripts/erd-agent.cjs`,
  since `erd-cli` now names the separately installed verification tool. It also runs the three commands above,
  so an agent can answer "what changed" or "is this in sync with the database" directly.
  Update anything that refers to the old path.

- **CLI: unknown options are rejected instead of silently ignored**:

  `run` and `validate` no longer accept arbitrary trailing flags;
  an unrecognized `--xxx` now reports an error instead of being dropped without comment.

### Fixed

- **Editing a relation no longer rewrites NOT NULL on existing child columns**:

  Updating a relation — even to change only its name or a referential action — used to force the child
  columns' NOT NULL to follow the cardinality, silently changing columns the edit was not about.
  Cardinality now decides NOT NULL only for child columns the relation creates for the first time.

- **Shift + mouse wheel did not scroll the diagram horizontally on Windows and Linux**:

  Holding Shift while turning the mouse wheel left the canvas in place on Windows and Linux,
  while the same operation scrolled horizontally on macOS.
  Horizontal scrolling now behaves the same on every platform.
  (Contributed by @okugawa3210 - [#242](https://github.com/kajitiluna/erd-designer/pull/242))


## [0.20260824] - 2026-08-24

### Added

- **Import ERMaster (.erm) diagrams**:

  Diagrams created with ERMaster can now be opened directly and are converted into an ERD Designer diagram.
  Tables, columns, column groups, relations, indexes, unique keys, notes, categories (as perspectives)
  and colors are carried over.
  MySQL, PostgreSQL, SQLite and SQL Server files are supported; a file for any other database is reported as an error.

  - Web app: the start screen button is now "Import from .erd / .erm file", and the import dialog accepts both extensions.
  - Google Drive: opening a `.erm` file from Drive asks for confirmation, stating whether a new `<name>.erd`
    will be created in the same folder or an existing one overwritten, then opens the result for editing.
  - VS Code: opening a `.erm` file writes `<name>.erd` next to the original and opens it in the ERD editor.
    You are asked before an existing `.erd` is overwritten. The `.erm` file itself is never modified.


## [0.20260811] - 2026-08-11

### Added

- **MCP Server / Agent plugin: create a new .erd file**:

  A new `create-document` tool creates a brand-new `.erd` file, so an AI assistant can start a diagram
  from scratch instead of asking you to make an empty file in the app first.
  It takes the file path and the target database, plus an optional diagram name that defaults to the file name.
  The database type cannot be changed later, so it must be given explicitly. An existing file is never overwritten,
  and the parent directory must already exist. In VS Code the new file opens in the ERD editor right away.

- **VS Code extension on Open VSX**:

  The extension is now published to the Open VSX Registry alongside the Visual Studio Marketplace,
  so it can be installed directly from editors such as VSCodium, Cursor, and Windsurf.

### Changed

- **CLI accepts file URIs and reports a missing file clearly**:

  `erd-cli` now takes either an absolute OS path or a `file://` URI for `--file`.
  When a tool that edits an existing document is pointed at a path that does not exist,
  the CLI now reports the missing file instead of failing while reading it.


## [0.20260809] - 2026-08-09

### Added

- **Hidden columns shown on hover**:

  When "Show Columns" hides some of a table's columns, select the table and hover over it to see the full column list
  in a popup. It does not appear while you drag the table, or when "Show Columns" is set to "All Columns".

- **Open sample diagram**:

  A new "Open sample diagram" button on the start screen opens a ready-made EC site schema, so you can try out
  the editor without drawing a diagram first. An error message appears if the sample cannot be loaded.

### Changed

- **Google Drive app: re-authorization no longer needed every hour**:

  The access token is now renewed in the background. Once it is within ten minutes of expiring,
  your next click or key press in the editor triggers the renewal, and a short notice confirms it.
  The "Reauthorize" prompt still appears if the browser blocks the renewal popup,
  or if you were idle long enough for the token to lapse.

### Fixed

- **Google Drive app: edits are no longer lost when the session expires**:

  An expired access token used to close the editor, discarding unsaved changes and the undo history.
  The diagram now stays open and editable. Saving and remote sync pause until you re-authorize,
  then the pending edits are saved. If the file changed on Drive in the meantime, the usual conflict notice appears
  instead of overwriting it.


## [0.20260803] - 2026-08-03

### Added

- **Column display options**:

  The canvas can now hide columns per document. From the gear menu, open "Display Style" and pick
  "Show Columns": All Columns, Only PK Columns, PK or FK Columns, or No Columns (table name only).
  The choice applies to the canvas, SVG export, and the canvas search panel, and is saved with the file.

- **MCP Server / Agent plugin: column display style**:

  `update-document` accepts a new `displayColumnStyle` field (`all`, `pk`, `pk_fk`, `none`) to switch
  which columns the canvas shows. The document detail response now also reports the current
  `displayNameStyle` and `displayColumnStyle`, so agents can tell when columns exist in the document
  but are hidden on the canvas.

### Changed

- **Display Style menu reworked**:

  The "Display Style" submenu now shows dropdowns for "Name Style" and "Show Columns" together with
  the "Show Relation Names" switch. The submenu stays open while adjusting several settings in a row,
  and closes the whole menu once you dismiss it.

- **MCP Server / Agent plugin: `displayStyle` renamed to `displayNameStyle`**:

  The `update-document` field that selects physical / logical / both names is now `displayNameStyle`.
  Existing `.erd` files are unaffected.


## [0.20260801] - 2026-08-01

### Added

- **Auto-sync for the Google Drive app**:

  The Google Drive app can now detect and pull in changes made to the file outside the app
  (e.g. by another user, or by the agent plugin CLI). Enable "Sync Google Drive" from the
  gear menu to poll for remote updates and apply them to the canvas as an undoable edit.
  Off by default.

### Changed

- **Link previews for the web app**:

  Sharing a link to the app on social platforms, chat, or a blog now renders a title,
  description, and preview image instead of a bare URL.

### Fixed

- **Google Drive app: saving no longer gets stuck after a failed request**:

  A network error during save previously left the internal save queue in a broken state,
  silently blocking every subsequent save until the tab was reloaded.
  Failed save attempts are now handled without blocking later saves.


## [0.20260726] - 2026-07-26

### Added

- **MariaDB, SQLite, BigQuery, and Snowflake database support**:

  DDL export and import now support four additional database types, alongside the existing PostgreSQL, MySQL,
  and MS SQL Server support. Select a database type from the icon menu in the title panel.

  - **MariaDB** — MySQL-compatible DDL, UUID / INET4 / INET6 types, Auto Increment
  - **SQLite** — Type affinity based column types, rowid-based auto numbering (table-level PRIMARY KEY),
    comments as `--` lines, foreign keys emitted as guidance comments
  - **BigQuery** — Dataset (schema) support, `ARRAY<T>` / `STRUCT` types, `NOT ENFORCED` primary /
    foreign keys, `OPTIONS(description=...)` comments
  - **Snowflake** — Schema support, inline `COMMENT` syntax, AUTOINCREMENT, semi-structured types
    (VARIANT / OBJECT / ARRAY)

- **STRUCT columns for BigQuery**:

  Columns can now be defined as BigQuery `STRUCT` types with nested fields, edited through a new Struct Column dialog.
  Struct columns and their nested members are rendered on the canvas, included in DDL export/import
  and specification exports, and are searchable individually via the canvas search panel (Ctrl+F / Cmd+F).

- **MCP Server / Agent plugin: STRUCT column share tools**:

  New MCP tools allow AI agents to create, update, and manage BigQuery STRUCT column share models
  and their nested fields, matching the STRUCT column support above.

### Changed

- **Simplified column model search dialog**:

  The "Search column model" dialog — opened from the search icon next to "Associated with :" in the column edit dialog
  — now filters with a single keyword box that searches physical name, logical name, type, and description at once,
  instead of a separate filter field for each of them.
  Multiple space-separated keywords match any entry containing one of them. The same dialog appears
  as "Search struct column model" when associating a struct column.

- **Agent plugin: Google Drive app limitation documented**:

  The Google Drive app only reads a file when it is opened, so it does not detect changes made
  by the agent CLI while the app's tab stays open.
  Editing with the CLI while the tab is open can also cause the app's next save to fail with a conflict.
  Close the ERD Designer tab before running the CLI, and reopen the file afterwards to see the result.


## [0.20260711] - 2026-07-11

### Fixed

- **Keyboard shortcuts interfering with search panel input**:

  Typing in the search panel could trigger canvas keyboard shortcuts (e.g. Delete, arrow keys),
  making it difficult to edit search text. Canvas shortcuts are now suppressed while a text input field has focus.


## [0.20260707] - 2026-07-07

### Fixed

- **PNG export rendering in the VS Code extension**:

  Exporting a diagram to PNG from the VS Code extension could produce a broken or
  incomplete image. PNG export now renders correctly.


## [0.20260706] - 2026-07-06

### Added

- **Agent plugin (CLI + skill) for coding agents**:

  A new agent plugin enables coding agents like Claude Code to read and edit `.erd` files
  without requiring a running VSCode extension.
  The plugin bundles a standalone CLI (`erd-cli.cjs`) and a skill definition,
  so agents can create tables, columns, relations, and perspectives directly from the terminal.

### Changed

- **Google Drive app top page redesign**:

  The Google Drive app landing page now uses a unified visual style with the main web app,
  including a gradient background, a refreshed logo layout, and consistent button styling.


## [0.20260704] - 2026-07-04

### Added

- **Search panel on canvas**:

  Users can now search for tables, columns, relations, and memos on the canvas.
  Press Ctrl+F (or Cmd+F on macOS) to open the search panel, or click the search icon.
  Matching items are highlighted on the canvas, and arrow buttons (or Enter/Shift+Enter) navigate between results.
  Search targets can be filtered by category using checkboxes.

### Changed

- **Boundless canvas**:

  The canvas is no longer constrained to a fixed area. Users can pan freely in any direction using
  right-click or middle-click drag, and zoom with the mouse wheel.


## [0.20260614] - 2026-06-14

### Changed

- **MCP Server: Read operations now available as tools**:

  Document, table, column, perspective, and other lookup operations that were previously
  accessible only as MCP resources are now also exposed as tools.
  This allows AI agents that work primarily with tools to access ERD data without using resource URIs.

  In addition, some tool names were updated for consistency:
  `fetch_database` → `fetch-database`, `find-perspective-by-id` → `find-perspective`,
  `find-document-by-uri` → `find-document-by-filepath`.


## [0.20260530] - 2026-05-30

### Added

- **DDL import: CHECK constraint expression for columns**:

  When importing DDL, column-level `CHECK (...)` constraints are now recognized.
  The expression is populated into the CHECK field in the column edit dialog,
  and is reflected in subsequent DDL exports as a `CHECK (...)` clause.
  Previously, CHECK expressions were silently ignored during import.

- **MCP Server: CHECK constraint, CHARACTER SET/COLLATE, and expression options for tables and columns**:

  The MCP server tools for adding and updating tables and column-shares now support the fields
  introduced in versions 0.20260509 and 0.20260521:
  `checkExpression`, `characterSet`, `collate`, `optionExpression` (columns), and `definitionExpression` (tables).

- **MCP Server: Comment style options for DDL export**:

  The `export-ddl` tool now accepts `commentStyle` and `commentSeparator` in `exportDdlSetting`,
  as introduced in version 0.20260523.


## [0.20260523] - 2026-05-23

### Added

- **Comment style options for DDL export**:

  When exporting DDL, you can now choose how comments are generated for tables and columns.

  - **Logical Name** *(default)*: Uses only the logical name as a comment. This matches the previous behavior.
  - **Logical Name + Description**: Combines the logical name and description into a single comment,
    joined by a configurable separator string.

  The separator can be freely customized in the export dialog.
  The Comment Style selector and separator input are enabled only when the "Comments" option is checked.


## [0.20260521] - 2026-05-21

### Added

- **CHECK constraint expression for tables and columns**:

  You can now define CHECK constraint expressions for both tables and individual columns.

  - **Table edit dialog**:

    A new "Check" tab provides a text field for entering a table-level CHECK expression.
    Use `${column_name}` placeholders to reference column physical names.
    Placeholders are automatically resolved at DDL export time, and are updated in sync
    when a column's physical name is renamed.

  - **Column edit dialog**:

    A CHECK expression field is now available for individual columns.
    Use `${this}` as a placeholder to refer to the column itself (e.g., `${this} > 0`).

  These expressions are reflected in the DDL export as `CHECK (...)` constraints.


### Changed

- **Relation context menu**:

  Added a "Reset label" option to the relation context menu.
  You can now quickly restore a relation label to display its relation name.


## [0.20260509] - 2026-05-09

### Added

- **CHARACTER SET, COLLATE, and option expression for tables and columns**:

  You can now specify CHARACTER SET, COLLATE, and custom option expressions
  for tables and columns directly in their edit dialogs. The fields available vary by database type.

  - **Table edit dialog**:

    A new "Other Option" tab provides fields for CHARACTER SET, COLLATE, a definition expression,
    and a table option expression.

  - **Column edit dialog**:

    An expandable "Other option" section appears for text-type columns, with fields for CHARACTER SET, COLLATE,
    and a column option expression.

  These settings are reflected in DDL export and parsed when importing DDL files.


### Changed

- **Relation edit dialog**:

  Improved the layout of the cardinality input section.

- **Optimized ERD file output format**:

  The serialization of column type definitions in `.erd` files has been optimized to omit default values,
  reducing file size while maintaining full compatibility during import.


## [0.20260503] - 2026-05-03

### Added

- **HTML / SVG export**:

  Added the ability to export the ERD as a standalone interactive HTML or SVG file
  (`Export image as > interactive HTML` or `interactive SVG`).
  The exported HTML supports pan/zoom, perspective switching, and can be opened in any browser without dependencies.
  (contributed by @shlomi-dr —
    [#177](https://github.com/kajitiluna/erd-designer/pull/177),
    [#178](https://github.com/kajitiluna/erd-designer/pull/178))


### Changed

- **Export menu improvements**:

  The image export submenu now uses a hoverable submenu style for selecting the export format (PNG, SVG, HTML).
  Export options are disabled when a non-default perspective is active.

- **Rounded corners for relation lines**:

  Relation lines (both straight and orthogonal) are now rendered with rounded corners,
  improving the visual clarity of the ERD diagram.
  (contributed by @shlomi-dr — [#171](https://github.com/kajitiluna/erd-designer/pull/171))

- **Relation name clearing**:

  Clearing the relation name in the relation editor now correctly resets the displayed label.


### Fixed

- **Relation rendering fix during drag**:

  Fixed an issue where dragging a table or relation line would cause incorrect rendering of relation lines
  when a relation label was displayed.

- **PNG export clipping fix**:

  Fixed an issue where relation lines extending outside the bounds of tables or memos
  were clipped and not fully rendered in the exported PNG image.

- **Firefox: Unexpected drag ghost image when moving selected tables**:

  Fixed an issue in Firefox where dragging tables after a rubber-band selection caused
  the browser to display an unexpected ghost image roughly the size of the canvas.


## [0.20260426] - 2026-04-26

### Added

- **Pinch-to-zoom / mouse wheel zoom support**: 

  Users can now zoom the canvas smoothly using `Ctrl+Wheel` (or `⌘+Wheel` on macOS). 
  The scale panel reflects the live zoom level in real time.
  (Contributed by @shlomi-dr —
    [#162](https://github.com/kajitiluna/erd-designer/pull/162),
    [#164](https://github.com/kajitiluna/erd-designer/pull/164))

- **"Show relation names" setting**:

  A toggle switch has been added to the settings menu in the title panel. The setting is persisted in the `.erd` file.
  (Contributed by @shlomi-dr — [#159](https://github.com/kajitiluna/erd-designer/pull/159))

- **Relation label overlay**:

  Relation names are now rendered as draggable labels directly on the canvas when "Show relation names" is enabled.
  Label position, color, font size, bold, italic, and strikethrough can all be customized interactively.
  (Contributed by @shlomi-dr —
    [#159](https://github.com/kajitiluna/erd-designer/pull/159),
    [#160](https://github.com/kajitiluna/erd-designer/pull/160))

- **Batch export of all perspectives as images**:

  A new "Export as images > All perspectives" menu item exports each perspective sequentially as a PNG file.
  (Contributed by @shlomi-dr —
    [#160](https://github.com/kajitiluna/erd-designer/pull/160),
    [#166](https://github.com/kajitiluna/erd-designer/pull/166))

### Fixed

- Fixed an issue where table, memo, and relation toolbars were displayed at incorrect sizes
  when the canvas was zoomed in or out.
  Toolbars now always appear at a consistent size regardless of the current zoom level.
  (Contributed by @shlomi-dr — [#162](https://github.com/kajitiluna/erd-designer/pull/162))
