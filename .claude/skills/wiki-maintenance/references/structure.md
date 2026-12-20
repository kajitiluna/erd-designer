# Wiki structure and page rules

## Chapters

| # | Page slug | Content |
|---|---|---|
| 1 | Introduction | What it is, key features, editions, data location, supported databases, prerequisites, license |
| 2 | Quick-Start | Sample diagram, first ER diagram, edit modes, canvas basics, DDL, import |
| 3 | Screen-Guide | Start screen, panels, display style, search, scale, theme, control panel, dialogs |
| 4 | Keyboard-Shortcuts | Canvas keys, dialog keys, list keys, ignored browser shortcuts, help panel |
| 5 | Tables-and-Columns | Tables, duplication, columns, data types, STRUCT |
| 6 | Constraints-and-Indexes | Composite unique keys, indexes |
| 7 | Relationships | Creating, editing, types, summary card, name labels |
| 8 | Column-Share-and-Group | Column models, Column Groups |
| 9 | Schemas | Schema management |
| 10 | Organizing-Diagram | Memo, Perspective |
| 11 | Export | DDL, DDL templates, image, interactive HTML/SVG, specification, ERD file |
| 12 | Import | ERD file, ERMaster (.erm), DDL import |
| 13 | Editions | Browser, VS Code, Google Drive, sample file |
| 14 | AI-Agent-Integration | Agent plugin, MCP server |
| 15 | Schema-Verification-CLI | export-ddl, erd-diff, db-diff, migrate-ddl |
| 16 | FAQ | Troubleshooting |

`Home.md` (English home) and `JP‐0.-Home.md` (Japanese home) are not numbered chapters. `_Sidebar.md` lists both languages in chapter order.

## Rules

- File name: `EN‐<n>.-<Slug>.md` / `JP‐<n>.-<Slug>.md`, with U+2010 after `EN`/`JP`. EN and JP slugs are identical.
- First line: `# <n>. <Title>`. Sections: `## <n>.<m> <Title>`; level-3 headings under them are unnumbered.
  JP headings carry the same numbers as EN.
- Previous/Next navigation as a `>` block at the top and bottom of each page, written as `[[<n>. <Title>|EN‐<n>.-<Slug>]]`.
- Links to other pages use the wiki syntax `[[<label>|<page stem>]]`. `Home.md` and `JP‐0.-Home.md` use full URLs
  (`https://github.com/kajitiluna/erd-designer/wiki/EN%E2%80%90<n>.-<Slug>`), where `%E2%80%90` is U+2010.
- JP follows EN section by section: same headings, tables, notes (`> [!TIP]`, `> [!NOTE]`) and image references.
  Wording that is natural only in Japanese (for example an example value) may differ if it does not change the structure.
- UI labels (button, menu and field names) stay in English in both languages.
- Images are referenced as `![alt](images/<name>.png)` and are shared by EN and JP pages.
  Name: `<chapter>-<sequence>_<content>.png`, using the number of the chapter that first uses it (`3-07_dark-canvas.png`).
- Every chapter has exactly one EN and one JP page; `scripts/verify-wiki.py` enforces this.

## Renumbering and splitting

- Renumber with `git mv` in descending order of the old number so names never collide. Images follow the same rule.
- After a rename, update heading numbers, previous/next links, wiki links, the full URLs in both home pages, `_Sidebar.md`,
  and every image reference. Run `verify-wiki.py` afterwards.
- Split a page when it would exceed about 300 lines or mixes topics that readers look up for different purposes
  (for example, schema management was split out of the diagram-organizing chapter). Keep pages whole when they are always read together.
- Renumbering changes the page URLs and breaks external links; confirm with the user before doing it.
