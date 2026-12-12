---
name: wiki-maintenance
description: >
  Update the ERD Designer user manual (the GitHub wiki, which is a separate git repository):
  find what recent releases added that the manual does not cover, rewrite the English and Japanese pages,
  retake screenshots with Playwright, restructure chapters, and verify links and images.
  Use this skill whenever the user asks to update, refresh, or review the wiki or manual,
  to retake or add screen captures, to sync the Japanese pages with the English ones,
  or to check whether the manual reflects the CHANGELOG.
---

# Wiki maintenance

The manual is the project's GitHub wiki, a separate git repository (`<repository>.wiki.git`).
Below, `<wiki-dir>` means your local clone of it; if the user did not say where it is, ask or look for a clone before starting.
All commands below run from the root of the application repository.
English pages (`EN‐N.-*.md`) are the source of truth; Japanese pages (`JP‐N.-*.md`) mirror them one to one.
The dash after `EN`/`JP` in every file name is U+2010 (`‐`), not ASCII `-`; always copy names from `ls`.

- Chapter list, page rules, naming and splitting criteria: [references/structure.md](references/structure.md)
- Screenshot workflow, environment limits, image-to-screen table: [references/screenshots.md](references/screenshots.md)
- Consistency check: `scripts/verify-wiki.py`
- Screenshot scripts: `scripts/capture/` (Playwright, own `package.json`, independent of the application's dependencies)

## Workflow

1. **Find the gap.** Take the date of the wiki's last commit (`git -C <wiki-dir> log -1 --format=%ad --date=short`)
   and read every `CHANGELOG.md` entry after it. For each entry decide: already documented, missing, or documented but now wrong.
   Search the wiki for stale wording (old button labels, renamed files, changed behaviour), not only for missing features.
2. **Decide the structure.** Add content to an existing chapter when it fits.
   Split a chapter when it would exceed about 300 lines or mixes topics that different readers look up separately.
   Renumbering changes page URLs and breaks external links, so state that cost before doing it.
3. **Rewrite the English pages.** Verify every claim against `CHANGELOG.md` and the source (`src/`); do not describe behaviour that was not confirmed.
   Reference the images the text needs by their final names, even before they are captured.
   When adding an item (a command, option, format, …), do not just append it to the end: find every list that
   names its siblings, put it in the order the product shows (for CLI commands, `erd-cli help`), and update the
   headings and lead sentences that describe the list. An order the surrounding text gives a reason for may stay.
4. **Sync the Japanese pages.** Make each JP page match its EN page section by section: same headings and section numbers, tables, notes, links and image references.
   Keep UI labels in English (the app UI is English).
5. **Retake screenshots.** See [references/screenshots.md](references/screenshots.md). Look at every generated PNG before accepting it.
6. **Verify.** `python3 .claude/skills/wiki-maintenance/scripts/verify-wiki.py <wiki-dir> [--stale <old text> ...]`
   must report `problems: 0`. Pass the strings you replaced as `--stale` so leftovers are caught.
7. **Commit only when the user allows it.** The wiki is its own repository; commit there in English. Never push without being asked.

Pages for different chapters are independent, so steps 3 and 4 can be split by chapter group and run in parallel.
Give each worker the pages it owns, the rules in `references/structure.md`, and the image names from `references/screenshots.md`.

## Setup (once)

Run `npm install` inside `.claude/skills/wiki-maintenance/` (installs Playwright only).
The browser is shared through Playwright's cache; run `npx playwright install chromium` there only if the browser version is missing.
