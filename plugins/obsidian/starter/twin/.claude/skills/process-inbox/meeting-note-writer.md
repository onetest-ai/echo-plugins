# Meeting Note Writer

Turn one meeting or call transcript into a structured knowledge note under `knowledge/notes/YYYY-MM-DD-<slug>.md`.

## Steps

1. Read the transcript, `knowledge/TERMS_TAXONOMY.md` (canonical spellings for tools, organisations and names) and `knowledge/TAG_TAXONOMY.md` (allowed tags).
2. If the meeting continues an earlier session in `knowledge/notes/`, read the prior note's frontmatter and `## TL;DR` / `## Decisions` so `related:` and context stay connected.
3. Compose the complete note and write it in a single pass.

## Knowledge, not chronological narration

Write what a reader needs to retrieve months later, not a play-by-play of who spoke first:
- Organize `## Knowledge` by topic (`### <Topic noun phrase>`), merging repeated threads from different parts of the call.
- Write each bullet as a self-contained statement naming its subject (avoid bare "it" or "this"), preserving the reasoning and trade-offs behind positions.
- Attribute stances by name (`**Name:**`) and keep disagreements visible rather than smoothing them over.
- Normalize speech-to-text mishearings via `knowledge/TERMS_TAXONOMY.md`; record uncertain spellings under `## Transcript Notes`.
- Never paste raw dialogue into the note — `raw:` points to the verbatim transcript in `raw_inbox/`.

## Template

Include optional sections (`← if …`) only when the meeting actually produced them:

```markdown
---
title: "<Meeting title> — <YYYY-MM-DD>"
date: <YYYY-MM-DD>
meeting: "<Meeting title> (<MS Teams | Echo | Zoom | pasted>)"
tags: [meeting]
participants: <Full names, comma-separated>
duration: <Nm>
raw: [raw_inbox/<channel>/<file>]
summary: "<One sentence, at most 220 characters: who met about what, and the key outcome.>"
related: [notes/<earlier-note>.md]
---

# <Meeting title> — <YYYY-MM-DD>

## TL;DR
- <3–5 bullets: decisions, shifts in thinking, and the sharpest reusable insights>

## Context
<2–4 sentences: why this meeting happened, who participated, and what was at stake>

## Knowledge
### <Topic as a noun phrase>
- <Standalone statement; prefix **Name:** when attributing a position>

## Decisions                        ← if any decision was reached
- <Decision> — <why it was chosen and over what alternative>

## Plan                             ← if phases, milestones or sequence were agreed
1. <Step or phase> — <owner> — <timing, or "timing open">

## Action Items                     ← if concrete assigned tasks exist
| Owner | Action | Due |
|-------|--------|-----|
| <Full name> | <Self-contained action> | <YYYY-MM-DD or —> |

## Open Questions                   ← if unresolved questions remain
- <Question> — <why it is open and who holds it>

## Transcript Notes                 ← if any term or name stayed uncertain
- "<as heard>" → <best reading> (unverified)
```

## Contract checks before finishing

- `summary:` is a single sentence of at most 220 characters (no "this meeting").
- `tags:` uses only tags from `knowledge/TAG_TAXONOMY.md`, starting with `meeting`.
- `raw:` lists the exact `raw_inbox/…` file path(s); omit `related:` when empty.
- Top-level `- ` bullets in `## Decisions` and `## Open Questions` are standalone sentences so `knowledge/registers/DECISIONS.md` and `OPEN_QUESTIONS.md` read cleanly on their own.
