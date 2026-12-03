---
id: TC-071
title: A call queued for a vault before its minutes goes there with its transcript in raw_inbox/ (queue_call, set_default_vault, vaults_summary); in your twin a call's note links its write-once transcript and Echo keeps INDEX.md, notes/INDEX.md, LOG.md and the registers in the note's commit
priority: critical
type: functional
requirements: [F-OB-39, F-OB-76]
module: obsidian
run: agent
platform: any
data: standard
tags: [obsidian, knowledge, twin, minutes, raw_inbox, queue]
---

# TC-071: Pre-minutes queue, raw_inbox transcript and your twin's index

## Preconditions
- The environment of TC-038 on (`DATA_NOW=2026-11-17T20:00`, `. <dir>/env`, `obs() { echoctl plugin call obsidian "$@"; }`),
  after TC-038: `my-twin` (your twin, in git, commits on, minutes Automatically), `acme-notes` and `globex-notes` (made
  from the twin preset, not your twin)
- acme-wiki connected: `ECHOCTL_PICK_FOLDER="$VAULTS/acme-wiki" obs add '{"wait":true}'` (minutes *Only when selected*)
- No vault is the default yet (the CLI never sets one by itself); `T="$VAULTS/my-twin"`
- The index's baseline, whatever ran before: `obs kb_index '{"id":"my-twin"}'` (its log's first line since my-twin was
  last set as your twin, `- <today> index built: <n> page(s)`, or the pages added since)

## Steps

| # | Action | Expected Result |
|---|--------|----------------|
| 1 | `obs vaults_summary '{}'` | `defaultVaultId` null, `twinVaultId` "my-twin"; my-twin `schema` "twin@2", `isTwin` true, `minutesMode` "auto", `transcriptMode` "raw_link", `compileTopics` false; acme-notes and globex-notes `schema` "obsidian", `isTwin` false, `transcriptMode` "none"; acme-wiki `minutesMode` "ask" |
| 2 | `obs set_default_vault '{"id":"my-twin"}'` | `{"default": "my-twin", "defaultVaultId": "my-twin"}` |
| 3 | `obs queue_call '{"call":"2026-11-15_150000-partner-sync-with-vandelay","vaultId":"acme-wiki","transcriptMode":"raw_link"}'`; `obs call_knowledge '{"call":{"name":"2026-11-15_150000-partner-sync-with-vandelay","notes":false}}'` | `key` "2026-11-15_150000", `queued` `{"mode": "arm", "vaultId": "acme-wiki", "transcriptMode": "raw_link", "compileTopics": false, …}`; `call_knowledge`: the same `queued`, `targets` only acme-wiki (not the default) |
| 4 | `echoctl plugin emit minutes_written --from 2026-11-15_150000-partner-sync-with-vandelay`; after 3 s `ls "$VAULTS/acme-wiki/notes" "$VAULTS/acme-wiki/raw_inbox/echo" "$T/knowledge/notes"`; `grep -c '^## Transcript' "$VAULTS/acme-wiki/notes/2026-11-15-partner-sync-with-vandelay.md"`; the `call_knowledge` of step 3 | acme-wiki has `notes/2026-11-15-partner-sync-with-vandelay.md` with `raw: [raw_inbox/echo/2026-11-15-partner-sync-with-vandelay.md]` and `0` inline transcripts, the transcript in `raw_inbox/echo/`; my-twin's notes only `INDEX.md` (not saved to the default); `queued` null |
| 5 | `obs save_minutes '{"call":"2026-11-13_090000-initech-hiring-panel","vault":"my-twin"}'`; `git -C "$T" show --name-only --format=%s HEAD`; `head -16 "$T/knowledge/notes/2026-11-13-initech-hiring-panel.md"`; `tail -3 "$T/knowledge/LOG.md"` | `state` "saved", `rawPath` "raw_inbox/echo/2026-11-13-initech-hiring-panel.md", `index` "added"; one commit `Echo: minutes of "Initech hiring panel" (2026-11-13) → knowledge/notes/` with the note, its transcript, `knowledge/INDEX.md`, `knowledge/notes/INDEX.md`, `knowledge/LOG.md` and the participants' person pages; the note's `raw:` links the transcript, no `## Transcript`; LOG.md after the baseline: `- <today> added: people/Lena Vogel.md`, `… people/Priya Nair.md`, `… people/Tom Becker.md` and `- <today> added: notes/2026-11-13-initech-hiring-panel.md (raw: raw_inbox/echo/2026-11-13-initech-hiring-panel.md) — "Initech hiring panel"` — only what this save added |
| 6 | Step 5's `save_minutes` again; `ls "$T/raw_inbox/echo"`; `git -C "$T" log --oneline \| wc -l` | `state` "unchanged"; one transcript (no `(2)`); no new commit |
| 7 | A Teams meeting with its VTT: `obs save_call_smart '{"call":{"id":"meeting:tc071-finops","title":"FinOps sync","date":"2026-11-17","channel":"teams","notes":"## Summary\n\nThe FinOps control plane ships in May.\n\n## Decisions\n\n- Ship the control plane in May.\n\n## Open questions\n\n- Who owns the budget alerts?\n"},"vault":"my-twin","vttText":"WEBVTT\n\n00:00:01.000 --> 00:00:05.000\n<v Sam Rivera>The FinOps control plane ships in May.</v>\n"}'`; `git -C "$T" show --name-only --format= HEAD`; `grep -A2 '^## 2026-11' "$T/knowledge/registers/DECISIONS.md" "$T/knowledge/registers/OPEN_QUESTIONS.md"` | `path` "knowledge/notes/2026-11-17-finops-sync.md", `rawPath` "raw_inbox/teams/2026-11-17-finops-sync.vtt" (the VTT as given); one commit with the note, the VTT, `INDEX.md`, `notes/INDEX.md`, `LOG.md`, `registers/DECISIONS.md` and `registers/OPEN_QUESTIONS.md`; the registers list "Ship the control plane in May." and "Who owns the budget alerts?" linked to the note |
| 8 | Step 7 again; `ls "$T/raw_inbox/teams"`; `git -C "$T" status --short` | `state` "unchanged"; one `.vtt`; nothing uncommitted |
