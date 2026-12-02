# Topic Compiler

Fold one newly added or updated `knowledge/` page into each compiled topic page whose `covers:` scope matches it, using targeted edits rather than rewriting the page.

## Steps

1. Read the new source page and each target topic page in full. Every topic page uses these five core headings in order:
   - `## Current definition`
   - `## Position`
   - `## How it changed`
   - `## Open questions`
   - `## Sources`
2. Determine what the source genuinely contributes to each topic page. Even a brief mention gets a line under `## Sources` and updates `as_of:` so the topic page is no longer marked behind.
3. Apply targeted edits to each topic page:
   - `## How it changed`: insert at the top (when substantive)
     `- **YYYY-MM-DD** — <1–2 standalone sentences stating what shifted or was added> ([<short title>](<relative-link>))`.
   - `## Current definition` and `## Position`: update only if the new source genuinely refines or supersedes them. Preserve replaced wording in the `## How it changed` bullet as `Replaced: «<old wording>» (held since <date>)` — never silently erase prior positions.
   - `## Open questions`:
     - add new questions as `- <question> — raised <date> ([<short title>](<relative-link>))`;
     - mark resolved questions as `- ~~<question>~~ — settled <date>: <answer> ([<short title>](<relative-link>))`.
   - `## Sources`: insert in reverse chronological order
     `- [<title>](<relative-link>) — <date>: <what it contributed, or "mentioned; nothing new">`.
   - Frontmatter `as_of:`: advance to the source's `date` when newer.
   - Frontmatter `summary:` (at most 220 characters): tighten if the current definition or state changed.

## Rules

- Keep relative Markdown links accurate from the topic page's directory (from `knowledge/topics/`, a note is `../notes/<file>.md`; encode spaces as `%20`).
- Quote exact words in `«…»` only when present in the source; keep disagreements attributed by name.
- Never modify `raw_inbox/` or unrelated pages.
