---
id: TC-038
title: The twin preset makes a new vault in an empty folder — its Compiled Twin v2 files filled in, its .gitignore, skills (Echo #776) and Obsidian's settings for knowledge/ (#781) too, one first commit by Echo, registered as twin@2 (your twin: the vault that was is unset) with commits on; the setting "global" offers the twin skill for the user's own Claude Code instead
priority: high
type: functional
requirements: [F-OB-49, F-OB-77]
module: obsidian
run: agent
platform: any
data: standard
tags: [obsidian, knowledge, starter, twin, git]
---

# TC-038: The twin preset makes a vault in git

## Preconditions
- A fresh environment from `up.sh` (Echo built from source), `. <dir>/env`, `obs() { echoctl plugin call obsidian "$@"; }`
- `mkdir -p "$VAULTS/my-twin" "$VAULTS/acme-notes" "$VAULTS/globex-notes"`

## Steps

| # | Action | Expected Result |
|---|--------|----------------|
| 1 | `obs starter_files` | The 32 files of the Compiled Twin v2 preset: `.claude/skills/{kb-health,process-inbox,twin-capture,twin}/…`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `gitignore`, `knowledge/.obsidian/{app,templates}.json`, `knowledge/{GUIDE,INDEX,LOG,TAG_TAXONOMY,TERMS_TAXONOMY}.md`, per-folder `INDEX.md` (`activities`, `clients`, `media`, `notes`, `people`, `profile`, `topics`), `knowledge/profile/DIGITAL_PROFILE.md`, `knowledge/registers/{DECISIONS,OPEN_QUESTIONS}.md`, `knowledge/templates/{meeting-note,page,topic-page}.md`, `raw_inbox/README.md` |
| 2 | `ECHOCTL_PICK_FOLDER="$VAULTS/my-twin" obs new_vault '{"name":"My twin","git":true,"minutes":"auto"}'` | `{"id": "my-twin", "git": "committed", "written": 32, …}`; `left_out` `[]`, `unmarked` `[]` (no twin before) — all 32 written, `knowledge/.obsidian/app.json` and `templates.json` too (Echo #781); `skills` `{"where": "vault", "in_vault": [".claude/skills/kb-health/SKILL.md", ".claude/skills/kb-health/new-topic-page.md", ".claude/skills/process-inbox/SKILL.md", ".claude/skills/process-inbox/meeting-note-writer.md", ".claude/skills/process-inbox/topic-compiler.md", ".claude/skills/twin-capture/SKILL.md", ".claude/skills/twin/SKILL.md"], "offer": null, "why": null}` |
| 3 | `(cd "$VAULTS/my-twin" && find . -path ./.git -prune -o -type f -print \| sort; git log --format='%cn \| %s'; git status --short; git ls-files \| grep '^\.')`; `cmp "$VAULTS/my-twin/.claude/skills/twin/SKILL.md" plugins/obsidian/starter/twin/.claude/skills/twin/SKILL.md && echo same`; `head -3 "$VAULTS/my-twin/README.md"`; `grep -c '{{vault' -r "$VAULTS/my-twin" --exclude-dir=.git` | 32 files (`.claude/skills/…`, `.gitignore`, AGENTS.md, CLAUDE.md, README.md, `knowledge/.obsidian/app.json`, `knowledge/.obsidian/templates.json`, `knowledge/INDEX.md`, `knowledge/GUIDE.md`, `knowledge/LOG.md`, `knowledge/registers/DECISIONS.md`, `knowledge/registers/OPEN_QUESTIONS.md`, per-folder `INDEX.md`, `raw_inbox/README.md`…); the eight root-hidden files in git; `same`: the skill as the plugin ships it; one commit `Echo (obsidian) \| Start the vault from Echo's twin starter`; nothing uncommitted; the README starts `# My twin` and names the owner as About me does ("Sam Rivera's knowledge vault"); no `{{vault.…}}` left |
| 4 | `obs view \| python3 -c 'import json,sys; v=[x for x in json.load(sys.stdin)["vaults"] if x["id"]=="my-twin"][0]; print(v["template"], v["commit"], v["minutes"]["mode"], v["detected"]["pages"], v["detected"]["index"], v["detected"]["notes"], v["detected"]["log"])'` | `twin@2 True auto knowledge knowledge/INDEX.md knowledge/notes knowledge/LOG.md` |
| 5 | `obs activity '{"id":"my-twin"}'` | One entry: `by` "starter", `kind` "new", `ref` "twin@2", its `commit` the first commit's id |
| 6 | `ECHOCTL_PICK_FOLDER="$VAULTS/acme-notes" obs new_vault '{"name":"Acme notes","minutes":"auto"}'`; the same for `globex-notes` ("Globex notes") | `git` "off", `written` 32 each (no git asked: commits off); each is your twin now: acme-notes says `unmarked` `[{"id": "my-twin", "name": "My twin"}]`, globex-notes `[{"id": "acme-notes", "name": "Acme notes"}]` |
| 6a | `obs set '{"id":"my-twin","key":"twin","value":"on"}'`; `obs vaults_summary '{}'` | `template` "twin@2", `unmarked` `[{"id": "globex-notes", "name": "Globex notes"}]`; `twinVaultId` "my-twin"; acme-notes and globex-notes `schema` "obsidian", `transcriptMode` "none" — one twin |
| 7 | `ECHOCTL_PICK_FOLDER="$VAULTS/acme-wiki" obs new_vault '{"name":"Busy"}'` | Fails "… isn't empty — choose a new or empty folder"; acme-wiki unchanged |
| 8 | `echoctl plugin set obsidian skills global`; `mkdir -p "$VAULTS/scratch"`; `ECHOCTL_PICK_FOLDER="$VAULTS/scratch" obs new_vault '{"name":"Scratch"}' \| grep -A6 skills`; `ls "$VAULTS/scratch/.claude/skills" "$CLAUDE_CONFIG_DIR/skills" 2>&1`; `obs remove '{"id":"scratch"}'`; `echoctl plugin set obsidian skills vault` | `skills`: `{"where": "global", "in_vault": [".claude/skills/kb-health/SKILL.md", ".claude/skills/kb-health/new-topic-page.md", ".claude/skills/process-inbox/SKILL.md", ".claude/skills/process-inbox/meeting-note-writer.md", ".claude/skills/process-inbox/topic-compiler.md", ".claude/skills/twin-capture/SKILL.md"], "offer": "twin", …}` — `process-inbox`, `kb-health` and `twin-capture` in the vault; the twin skill is offered for your own Claude Code, never written by the host (nothing in the test's Claude Code folder; the window adds it on a click: TC-057); `unmarked` names my-twin, and after the removal no vault is your twin until `obs set '{"id":"my-twin","key":"twin","value":"on"}'` (`twinVaultId` "my-twin" again, for the cases after) |
