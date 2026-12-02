# Knowledge Guide

How a file in `knowledge/` is written, where it goes, and how the indexes and registers are kept.

## Where a file goes

| Content | Folder and name |
|---|---|
| Meeting, call, workshop, brainstorm | `notes/YYYY-MM-DD-<slug>.md` |
| Article, interview, podcast comment, talk, publication | `media/<outlet-or-event>-<date-or-slug>.md` |
| Who {{vault.owner}} is, voice and style guides | `profile/` |
| Ongoing project, initiative or workstream | `activities/<slug>.md` (or `activities/<initiative>/` with a `hub: true` overview) |
| Topic page: one recurring concept compiled from many sources | `topics/<slug>.md` |
| Research, framework or domain deep dive | `topics/<area>/<slug>.md` |
| One client or partner organisation | `clients/<Client Name>.md` |
| One person (Echo manages `origin: echo` properties) | `people/<Full Name>.md` |

Slugs are kebab-case and name the real subject, not the raw file name.

## Frontmatter

```yaml
---
title: <human title>
date: YYYY-MM-DD          # date of the event or source; living documents: last substantial update
summary: <one sentence, at most 220 characters; it is the file's line in INDEX.md>
tags: [<type>, <domain>…] # TAG_TAXONOMY.md only, type tag first
status: current           # optional: current (default) | superseded | draft
raw: [raw_inbox/…]        # every verbatim source file; each must exist
related: [notes/…]        # optional; other knowledge files this one builds on
hub: true                 # optional; listed under "Start here" in INDEX.md
participants: …           # meetings
---
```

- `summary` names the subject and the main point in one sentence (at most 220 characters). Avoid "this document" or filler.
- Mark a file `superseded` when a newer page replaces its position or framing; keep the file and link the newer one.
- Names and terms follow [TERMS_TAXONOMY.md](TERMS_TAXONOMY.md). Only tags from [TAG_TAXONOMY.md](TAG_TAXONOMY.md) are allowed; ask {{vault.owner}} before adding a new tag.

## Raw sources

A note derived from a transcript or document lists its source in `raw:`. Verbatim transcripts never go inline into a `knowledge/` note: the note holds curated knowledge, while the raw file holds exact words. Text raw files (`.vtt`, `.txt`, `.md`, `.json`) are versioned in git; heavy binaries stay local.

| Channel | Raw file location | Written by |
|---|---|---|
| Meeting transcript | `raw_inbox/teams/` | Meeting export or sync |
| Echo call | `raw_inbox/echo/` | Echo meeting save / Ingest |
| Pasted transcript or session capture | `raw_inbox/manual/YYYY-MM-DD-<slug>.md` | `/process-inbox` or `/twin-capture` |
| Web page | `raw_inbox/web/` | Echo Ingest web reader |
| Document (PDF, slides, Markdown) | `raw_inbox/` | Dropped by {{vault.owner}} |

Existing files in `raw_inbox/` are never edited or deleted. In `/twin-capture`, any passage composed by Claude rather than spoken or pasted verbatim is marked `<!-- composed by Claude, not verbatim -->`.

## Note shapes

- **Meeting notes** (`templates/meeting-note.md` and `.claude/skills/process-inbox/meeting-note-writer.md`):
  `## TL;DR`, `## Context`, `## Knowledge` (grouped by topic as standalone statements), then `## Decisions`, `## Plan`, `## Action Items`, `## Open Questions` when present. Attribute positions by name (`**{{vault.owner}}:**`).
- **Document notes** (`templates/page.md`):
  `## Summary`, `## Key Insights`, `## Key Decisions / Positions`, and `## Full Content` only when the text itself is the artifact.

## Topic pages

A topic page (`templates/topic-page.md`) holds everything the vault knows about one recurring concept, compiled across notes and kept current as new sources arrive. Agents read topic pages first before scanning individual notes.

```yaml
tags: [concept]
hub: true
covers: [pricing, "unit economics"]       # scope: tags, words or phrases
as_of: YYYY-MM-DD                         # date of the newest source compiled
```

- **In scope:** a file is in scope when a `covers` term (or its `TERMS_TAXONOMY.md` variant) matches a tag or starts a word in its title, summary or headings.
- **Behind:** in-scope files dated after `as_of` that the topic page does not yet link to. Health surfaces behind topic pages so `.claude/skills/process-inbox/topic-compiler.md` can fold them in.
- **Sections, in this order:**
  1. `## Current definition`
  2. `## Position`
  3. `## How it changed` — dated bullets, newest first; replaced positions move here with their dates and are never deleted.
  4. `## Open questions`
  5. `## Sources`
- **Citations:** every claim links its source note, e.g. `([short title](../notes/YYYY-MM-DD-slug.md))`. Exact quotes go in `«…»` only when attested in the source.

## Generated indexes and registers

- [INDEX.md](INDEX.md) and each `<folder>/INDEX.md` list every page from its YAML frontmatter (`notes/INDEX.md` groups notes by `## YYYY-MM`, newest first).
- [LOG.md](LOG.md) records pages added or updated and raw sources processed.
- [registers/DECISIONS.md](registers/DECISIONS.md) collects top-level `- ` bullets from `## Decisions` and `## Key Decisions` sections across notes, newest first.
- [registers/OPEN_QUESTIONS.md](registers/OPEN_QUESTIONS.md) collects top-level `- ` bullets from `## Open Questions` sections across notes, newest first.
