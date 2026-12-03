---
id: TC-072
title: Your twin is a setting of one vault, never guessed — a vault laid out as a twin is offered it in its Settings and writes as any vault until set; setting it moves the twin from the vault that was, said before it happens
priority: critical
type: functional
requirements: [F-OB-77, F-OB-76]
module: obsidian
run: agent
platform: any
data: standard
tags: [obsidian, knowledge, twin, window, settings]
---

# TC-072: Your twin is a setting of a vault

## Preconditions
- After TC-071, on its environment: `my-twin` your twin; `acme-notes` made from the twin preset in TC-038 (laid out as a
  twin: `INDEX.md` in every folder, `GUIDE.md`, `registers/`, `LOG.md`), not your twin; `A="$VAULTS/acme-notes"`
- `S="$ECHOCTL_HOME/.echo/plugins/obsidian"` (the plugin's store)
- `<base_url>` the window `up.sh` printed; window steps with Playwright (headless Chromium, 1440×900), light and dark

## Steps

| # | Action | Expected Result |
|---|--------|----------------|
| 1 | `obs vault_settings '{"id":"acme-notes"}'`: its `twin`, `looks_twin` and `twin_now` | `"twin": false`, `"looks_twin": true`; `twin_now` `{"id": "my-twin", "name": "My twin"}` |
| 2 | `(cd "$A" && shasum knowledge/INDEX.md knowledge/*/INDEX.md knowledge/registers/*.md) > <dir>/before.sha`; `obs save_minutes '{"call":"2026-11-08_160000-analyst-briefing","vault":"acme-notes"}'`; `(cd "$A" && shasum -c <dir>/before.sha)`; `ls "$A/raw_inbox"`; `tail -1 "$A/knowledge/LOG.md"` | `state` "saved", `path` "knowledge/notes/2026-11-08-analyst-briefing.md", `index` "skipped: no Notes table in the index — add a section for it"; every `INDEX.md` and register `OK` (unchanged); `raw_inbox/` only its `README.md` (no transcript: `transcript_mode` none); the log line any vault that keeps a log gets: `- <today> · added · knowledge/notes/2026-11-08-analyst-briefing.md · minutes of "Analyst briefing" from Echo` |
| 3 | `obs kb_index '{"id":"acme-notes"}'` | Fails "kb_index applies only to the vault set as your twin"; nothing written |
| 4 | `<base_url>/#obsidian:knowledge/acme-notes/settings` → Structure | After *Name*, the row **Your twin**: "**This vault is laid out as a twin.** Set it as your twin and Echo keeps its INDEX.md files, registers and LOG.md up to date as it writes here. My twin is your twin now — it stops being one." and *Set as your twin* (the primary button); Meeting notes & transcripts has no *Index, Registers & Topics* row |
| 5 | *Set as your twin* | The sheet "Set Acme notes as your twin?" — "My twin stops being your twin: Echo no longer updates its index, registers and log by itself." — *Cancel*, *Set as your twin* |
| 6 | *Set as your twin* in the sheet | "Acme notes is your twin; My twin no longer is."; the row now "Echo keeps its INDEX.md files, registers and LOG.md up to date as it writes here." with its switch on; `$S/vaults/my-twin/kb-indexed.json` gone (its index log starts from a quiet baseline when set again); serve.log `plugin obsidian: [info] twin: acme-notes is the twin, my-twin no longer` |
| 7 | `obs vaults_summary '{}'` | `twinVaultId` "acme-notes"; acme-notes `schema` "twin@2", my-twin "obsidian" |
| 8 | `<base_url>/#obsidian:knowledge/my-twin/settings`, light and dark | Your twin: "This vault is laid out as a twin. … Acme notes is your twin now — it stops being one." and *Set as your twin* |
| 8a | `<base_url>/#obsidian:knowledge/acme-wiki/settings` (not laid out as a twin) → *Set as your twin*; *Cancel* | The row: "Set it as your twin and Echo makes an INDEX.md in each folder, registers/ and LOG.md here and keeps them up to date as it writes. Acme notes is your twin now — it stops being one."; the sheet "Set acme-wiki as your twin?" — "Echo will make an INDEX.md in each folder, registers/ and LOG.md in acme-wiki and keep them up to date as it writes. Acme notes stops being your twin: …"; after *Cancel* nothing changed |
| 9 | Back from the CLI: `obs set '{"id":"my-twin","key":"twin","value":"on"}'`; `obs set '{"id":"acme-wiki","key":"twin","value":"maybe"}'`; `obs vaults_summary '{}'` | `template` "twin@2", `unmarked` `[{"id": "acme-notes", "name": "Acme notes"}]`; "“maybe”: on or off"; `twinVaultId` "my-twin" |
| 10 | The page's console | No error from the plugin |
