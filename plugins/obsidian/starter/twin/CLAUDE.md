# CLAUDE.md — {{vault.name}}

Instructions for Claude Code when working in {{vault.owner}}'s knowledge vault.

- Follow all rules, placement conventions and frontmatter contracts in @AGENTS.md and `knowledge/GUIDE.md`.
- **Fast retrieval order:** `knowledge/INDEX.md` → `knowledge/topics/` (compiled topic pages with `covers:`) → `knowledge/<folder>/INDEX.md` → `knowledge/registers/` (`DECISIONS.md`, `OPEN_QUESTIONS.md`) → individual pages.
- **Skills in `.claude/skills/`:** `/twin` (find, answer, remember), `/twin-capture` (save knowledge from any session with a verbatim raw source), `/kb-health` (audit topic freshness, candidates and contradictions), `/process-inbox` (compile `raw_inbox/` into curated pages, topic updates and registers).
