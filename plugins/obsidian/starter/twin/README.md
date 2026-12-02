# {{vault.name}}

{{vault.owner}}'s knowledge vault: plain Markdown in git, made with Echo's Compiled Twin starter.

## Getting started

1. **Tell it who you are.** Fill in `knowledge/profile/DIGITAL_PROFILE.md` — your role, what you work on, your positions and how you communicate. Every answer from your twin starts there.
2. **Capture and compile sources.** Drop documents or transcripts into `raw_inbox/`, then run `/process-inbox` (or use Knowledge → Ingest in Echo). Raw transcripts stay untouched in `raw_inbox/`; curated notes land in `knowledge/` with `raw:` links, compiled topic pages in `knowledge/topics/`, and extracted items in `knowledge/registers/`.
3. **Save knowledge from any session.** Run `/twin-capture` to save decisions, designs or notes from a conversation into `raw_inbox/manual/` and `knowledge/`.
4. **Ask your twin.** Run `/twin` to answer questions from `knowledge/INDEX.md`, compiled topic pages, registers and notes — with citations.
5. **Keep it healthy.** Check Knowledge → Health in Echo or run `/kb-health` to spot behind topic pages, recurring terms ready for a topic page, and contradictions.
6. **Meetings come in automatically.** Echo can save call minutes to `knowledge/notes/` and keep your indexes up to date (Knowledge → {{vault.name}} → Settings).

## Where to open it

| With | How |
|---|---|
| Echo | Knowledge → {{vault.name}}: Home, Pages, Graph, Ingest, Health, Settings |
| Obsidian | Open folder as vault → choose `knowledge/` |
| Claude Code | `cd` here and run `claude`; skills live in `.claude/skills/` (or install `/twin`, `/twin-capture`, `/kb-health` globally from Settings → Skills) |
| Any editor or agent | Standard Markdown; `AGENTS.md` and `knowledge/GUIDE.md` define the contract |

## Key paths

| Path | Purpose |
|---|---|
| `knowledge/INDEX.md` | Root navigation index (`Folders`, `Start here`, `Reference files`, `Recent`) |
| `knowledge/GUIDE.md` | Rules for frontmatter, placement, `raw:` sources, topic pages and registers |
| `knowledge/registers/` | `DECISIONS.md` and `OPEN_QUESTIONS.md` collected across notes |
| `knowledge/LOG.md` | Change and processed-source log |
| `raw_inbox/` | Verbatim transcripts and source files (text versioned in git; heavy binaries ignored) |
| `.claude/skills/` | `twin`, `twin-capture`, `kb-health`, `process-inbox` |
