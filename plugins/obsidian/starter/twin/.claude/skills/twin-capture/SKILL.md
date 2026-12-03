---
name: twin-capture
description: "Save knowledge from the current conversation, in any project, into this knowledge vault. Keeps the verbatim source in raw_inbox/manual/, writes a curated note under knowledge/ per GUIDE.md, updates indexes and registers, and folds new facts into matching topic pages."
argument-hint: "<what to save; empty = current subject of the conversation>"
---

# Capture into the twin

Save decisions, designs, research or discussion from the current session into this knowledge vault.
Paths below are relative to the vault's root folder.

The vault's rules (`AGENTS.md` and `knowledge/GUIDE.md`) apply:
- Tags come only from `knowledge/TAG_TAXONOMY.md`, type tag first. Ask before introducing a new tag.
- Existing files in `raw_inbox/` are never edited or deleted.
- Verbatim transcripts never go inline into `knowledge/` notes; the raw file holds exact words and the note links it in `raw:`.
- `knowledge/profile/DIGITAL_PROFILE.md` changes only with durable facts backed by the saved source.

## 1. Settle what to save

From the argument and the conversation, identify:
- the subject and target folder (`knowledge/GUIDE.md` → `Where a file goes`);
- the material: what was said, decided, researched or agreed, plus any text the user pasted;
- the date (`YYYY-MM-DD`).

If the subject is unclear, ask one short question. If the capture spans multiple distinct subjects, state in one line which notes you will write first.

## 2. Save the verbatim source in `raw_inbox/manual/`

Write the raw capture to `raw_inbox/manual/YYYY-MM-DD-<slug>.md` (never overwrite an existing file; append `-2` if needed):
- start with `<!-- captured on YYYY-MM-DD via /twin-capture -->`;
- keep pasted documents and excerpts verbatim;
- record conversation turns with explicit speaker labels (`Owner:`, `Claude:`);
- place any text composed by Claude (such as a synthesized summary or draft) under a heading marked `<!-- composed by Claude, not verbatim -->` so it is never misquoted later as the owner's spoken words.

## 3. Write the curated note in `knowledge/`

Read `knowledge/GUIDE.md`, `knowledge/TAG_TAXONOMY.md` and `knowledge/TERMS_TAXONOMY.md`. Write the note in the matching folder under `knowledge/` with:
- frontmatter: `title`, `date`, `summary` (one sentence, at most 220 characters), `tags` (type tag first), and `raw: [raw_inbox/manual/YYYY-MM-DD-<slug>.md]`;
- document-note sections (`## Summary`, `## Key Insights`, `## Key Decisions / Positions`, and optional `## Decisions` / `## Open Questions` bullets so registers pick them up; include `## Full Content` only when the artifact itself is the reusable text).

## 4. Update topic pages, indexes and registers

1. Check `knowledge/topics/` for any topic page whose `covers:` terms match the new note's tags, title, summary or headings. Fold the new note into each matching topic page following `.claude/skills/process-inbox/topic-compiler.md`.
2. Update `knowledge/INDEX.md`, the target `<folder>/INDEX.md` (and `knowledge/topics/INDEX.md` if a topic page changed), `knowledge/registers/DECISIONS.md` and `knowledge/registers/OPEN_QUESTIONS.md`, and append an `added` + `processed` entry to `knowledge/LOG.md`.
3. Verify frontmatter fields: `summary` is <= 220 characters, all tags exist in `knowledge/TAG_TAXONOMY.md`, and every path in `raw:` and links resolves cleanly.

## 5. Report — at most 5 lines

List the raw file path, the curated note path, any compiled topic pages updated, and whether indexes/registers were refreshed.
