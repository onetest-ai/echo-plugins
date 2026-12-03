# Write a new topic page

Compile one recurring topic page under `knowledge/topics/<slug>.md` so the twin can answer questions on this subject from one current, cited synthesis instead of reconstructing it from many scattered notes.

## Read first

- `knowledge/GUIDE.md` (`## Topic pages` and `## Frontmatter`): the contract for fields, section order and citations.
- `knowledge/TAG_TAXONOMY.md` (`## Complete Allowed List`): the only allowed tags (`concept` goes first).
- `knowledge/templates/topic-page.md`: the canonical heading skeleton.

## Gather — summaries and sections first

1. Find every in-scope file under `knowledge/` where any of the target `covers:` terms (or their `knowledge/TERMS_TAXONOMY.md` variants) appears in `tags:`, `title:`, `summary:` or Markdown headings. Sort them chronologically.
2. Check `knowledge/registers/DECISIONS.md` and `knowledge/registers/OPEN_QUESTIONS.md` for entries matching the topic's key words.
3. Read narrowly: inspect frontmatter, `## TL;DR`, matching `## Knowledge` subsections, `## Decisions` and `## Open Questions` first; read whole files only for the 1–3 documents most central to the topic. Use the newest sources for current state and the earliest for origin.

## Write the page

Frontmatter:
- `title`: clear topic name
- `date`: today (`YYYY-MM-DD`)
- `summary`: one sentence, at most 220 characters, stating what the topic is and where it stands now
- `tags`: `[concept, ...]` using only tags from `knowledge/TAG_TAXONOMY.md`
- `hub: true`
- `covers`: `[...]` list of canonical tags, words or quoted phrases defining scope
- `as_of`: `YYYY-MM-DD` of the newest source compiled

Sections, in this exact order:

1. `## Current definition` — 3–8 sentences stating what the concept is today, since when that definition holds, and linked citations.
2. `## Position` — standalone bullets capturing the owner's and key stakeholders' stances, reasoning and trade-offs. Quote exact words in `«…»` only when attested in a source; keep disagreements visible with attribution.
3. `## How it changed` — dated bullets (`- **YYYY-MM-DD** — …`), newest first. Record replaced definitions or stances as `Replaced: «<earlier stance>» (held <from>–<to>)` so evolution is preserved.
4. `## Open questions` — `- <question> — raised <date> ([source](../notes/…))`. Mark settled ones `- ~~<question>~~ — settled <date>: <resolution> ([source](../notes/…))`.
5. `## Sources` — every in-scope file compiled, newest first: `- [<title>](<relative-link>) — <date>: <what it contributed, or "mentioned; nothing new">`.

Rules:
- Every factual claim links its source using a path relative to `knowledge/topics/` (e.g. `../notes/<file>.md`, spaces encoded as `%20`).
- Never invent beyond what the sources state; surface conflicts with dates rather than picking silently.

## Reply — at most 5 lines

Report the written path, source count, `as_of` date, any unresolved contradictions across sources, and any missing taxonomy tags noticed.
