---
name: kb-health
description: "Audit the health of this knowledge vault: compiled topic pages that fell behind newer notes, contradictions between sources, recurring terms ready for a dedicated topic page, unindexed or isolated files, and frontmatter contract checks. Reports findings first and applies only what the owner approves."
argument-hint: "[optional focus area or topic]"
---

# Knowledge vault health check

Audit the vault against `knowledge/GUIDE.md`, report findings clearly, and apply changes only after the owner approves.
Paths below are relative to the vault's root folder.

## 1. Contract & index scan

Inspect `knowledge/INDEX.md`, per-folder `INDEX.md` files, `knowledge/TAG_TAXONOMY.md`, `knowledge/TERMS_TAXONOMY.md` and pages under `knowledge/`:
- **Frontmatter & `raw:` pointers:** every content page has `title`, `date`, `summary` (at most 220 characters) and `tags` (from `knowledge/TAG_TAXONOMY.md`, type tag first); every path listed in `raw:` exists under `raw_inbox/`.
- **Index & link coverage:** every content page appears in its `<folder>/INDEX.md` (and `hub: true` pages appear under `## Start here` in `knowledge/INDEX.md`), with no broken relative links or isolated pages.

## 2. Behind topic pages: new facts & contradictions

For each compiled topic page under `knowledge/topics/` (and any `hub: true` page carrying `covers:` and `as_of:`):
1. Find in-scope pages dated after `as_of:` (matching any `covers:` term or `knowledge/TERMS_TAXONOMY.md` variant in tags, title, summary or headings) that are not yet linked under `## Sources`.
2. Read the topic page's `## Current definition` and `## Position`, then read the `## TL;DR`, `## Knowledge` and `## Decisions` sections of the uncited newer notes (up to the newest 8).
3. Classify each uncited note as:
   - **new fact** to fold in;
   - **contradiction** that shifts `## Current definition` or `## Position` (quote both statements with dates and file paths);
   - **passing mention** (nothing substantive, needs only a `## Sources` citation and `as_of:` bump).

## 3. Candidate topic pages

Scan `knowledge/TERMS_TAXONOMY.md` and domain tags across `knowledge/`: when a recurring concept or term appears across 5 or more pages and has no compiled page in `knowledge/topics/`, propose a new topic page (`title`, target `knowledge/topics/<slug>.md`, `covers:` terms, and why it helps).

## 4. Report, then wait for approval

```markdown
Health — YYYY-MM-DD
Contract: <errors / warnings> · Unlinked pages: <N>
Behind topic pages: <page> (<N> newer notes: <k> new facts, <c> contradictions); …
Contradictions:
  1. <page>: «<current>» (<source>, <date>) vs «<newer>» (<source>, <date>) — proposed update
New topic pages proposed:
  2. <title> → knowledge/topics/<slug>.md — covers [<terms>] — <why>
Reply with item numbers to apply, or "all".
```

## 5. Apply approved items

- **Behind topic page:** fold uncited sources in chronological order (oldest first so the newest bullet lands at the top of `## How it changed`) following `.claude/skills/process-inbox/topic-compiler.md`, incorporating the owner's ruling on any contradiction.
- **New topic page:** compile the page following `.claude/skills/kb-health/new-topic-page.md`.
- **Finish:** refresh `knowledge/INDEX.md`, affected `<folder>/INDEX.md` files, `knowledge/registers/DECISIONS.md`, `knowledge/registers/OPEN_QUESTIONS.md`, and `knowledge/LOG.md`.
