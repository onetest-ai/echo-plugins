---
id: TC-071
title: Pre-minutes vault queueing (queue_call), default vault UI (set_default_vault, vaults_summary), write-once raw_inbox/<channel>/ transcript links and smart Twin v2 indexing (save_call_smart)
priority: critical
type: functional
requirements: [F-OB-39, F-OB-76]
module: obsidian
run: agent
platform: any
data: standard
tags: [obsidian, knowledge, twin-v2, minutes, raw_inbox, queue]
---

# TC-071: Pre-minutes queue, raw_inbox transcript and smart Twin v2 indexing

## Preconditions
- The environment from `up.sh`, `. <dir>/env`, and `obs() { echoctl plugin call obsidian "$@"; }`
- A Compiled Twin v2 vault `smart-twin` (`new_vault` or `starter/twin` in git, with `TAG_TAXONOMY.md`, `TERMS_TAXONOMY.md` and `knowledge/topics/finops-control-plane.md`) and a secondary vault `team-notes` (`minutes`: `ask`)

## Steps

| # | Action | Expected Result |
|---|--------|----------------|
| 1 | Connect `smart-twin` first in app mode; run `obs vaults_summary '{}'` | `defaultVaultId` is `smart-twin`; its entry reports `schema: "twin@2"`, `minutesMode: "auto"`, `transcriptMode: "raw_link"`, `compileTopics: false`, `isDefault: true` |
| 2 | Open `#obsidian:knowledge/smart-twin/settings` → *Meeting notes & transcripts*; click *Default for meetings ✓* or switch default via `obs set_default_vault` | Shows *Default vault for meetings*, Save mode (*Automatically* / *Only when selected* / *Off*), *Transcript storage* (*Verbatim in raw_inbox/ + raw: link* / *Inline in note* / *Notes only*), and *Index, Registers & Topics* |
| 3 | Open a call before minutes are written (`!call.notes`); click `.kn-chip` (*Auto → smart-twin ▾* or *Send to Knowledge… ▾*) and queue it for `team-notes` (`raw_link`) | `obs call_knowledge` returns `queued.vaultId == "team-notes"`, `queued.transcriptMode == "raw_link"`; `.kn-chip` shows `Will add to team-notes (+ transcript) ▾`; `call.minutes` shows `Queued for team-notes…` |
| 4 | Emit `minutes_written` for the armed call | Note saved into `team-notes` (not `smart-twin`), verbatim transcript written once to `raw_inbox/echo/<date>-<slug>.<vtt\|md>`, `queued` cleared |
| 5 | Run `obs save_call_smart` with a Teams call + `vttText` + long summary + decisions/open questions into `smart-twin`, then re-run `obs save_minutes` identically | `raw_inbox/teams/<date>-<slug>.vtt` written once (never overwritten or duplicated with `(2)` on re-save), YAML `raw:` points to it with zero inline `## Transcript`, `summary <= 220` chars, domain tags and `related: [topics/finops-control-plane.md]` inferred, and `knowledge/INDEX.md`, `knowledge/notes/INDEX.md`, `knowledge/LOG.md`, `knowledge/registers/DECISIONS.md` and `OPEN_QUESTIONS.md` updated in one atomic git commit |
