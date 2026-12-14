---
id: TC-012
title: Claude in Echo makes a routine with the offered `create` — saved switched off whatever it asks, with a Needs you now item and Turn on / Delete, Claude's `run` refused until then; a change Claude makes keeps what it leaves out and switches it off again; a Turn on for a version changed since is refused; a run that only reads can't create one
priority: critical
type: functional
requirements: [F-SCH-12]
module: scheduler
run: agent
platform: any
data: standard
tags: [scheduler, offers, claude, inbox]
---

# TC-012: Claude makes a routine, saved off until the user turns it on

## Preconditions
- An environment from `up.sh` on an Echo built from `main` (0.10.16 or later: plugin Inbox items in Needs you now)
- `mcp() { printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}' "$1" | echoctl plugins-mcp $2 | tail -1; }`
- `nd() { echoctl widget show core:needs.now | python3 -c 'import json,sys; v=json.load(sys.stdin); print(json.dumps([{k:x.get(k) for k in ("line","from","actions")} for x in (v.get("items") or v) if x.get("id")=="plugin:scheduler:made-standup-notes"], ensure_ascii=False))'; }`
- `make='{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"call","arguments":{"id":"scheduler","name":"create","args":{"name":"Standup notes","schedule":"weekdays 09:00","prompt":"What is on today?","tools":"skip","deliver":["mail"],"mail_to":["kim@globex.example"]}}}}'`

**Changes:** `$R/standup-notes.md`, the plugin's `inbox.json`

## Steps

| # | Action | Expected Result |
|---|--------|----------------|
| 1 | `echoctl plugin commands scheduler`; `echoctl plugin commands scheduler create`; `mcp '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"call","arguments":{"id":"scheduler","name":"create","args":{"name":"No prompt","schedule":"daily 09:00"}}}}'`; `ls "$R"` | Commands `routines`, `runs`, `run` and `create` (`"reads": false`). `create` takes `id`, `name`, `schedule`, `prompt`, `profile`, `model`, `tools`, `deliver`, `mail_to`, `skip_empty`, all optional (a change gives only what changes), each with its description. A new one without a prompt: `isError` true, refused; no `no-prompt.md` |
| 2 | `mcp "$make" --read`; `ls "$R"` | `isError` true, "scheduler's “create” may change things, and this run only reads"; no `standup-notes.md` |
| 3 | `mcp "$make"`; `grep -e '^enabled:' -e '^tools:' -e '^mail_to:' "$R/standup-notes.md"` | `isError` false; its text has `"id": "standup-notes"`, `"enabled": false` and "Saved switched off: the user turns it on from Needs you now or Settings → From plugins → Scheduler". The file: `tools: skip`, `mail_to: kim@globex.example`, `enabled: false` — off though Claude didn't say |
| 4 | `nd` (below) | One item: `"line"` "Claude made a routine, off until you turn it on: “Standup notes”", `"from"` "weekdays 09:00 · every permission check skipped · “What is on today?” · default profile · to mail (kim@globex.example)", actions "Turn on" (primary, `plugin_call` scheduler `enable` `{"id": "standup-notes", "on": true, "seen": <a fingerprint>}`) and "Delete" |
| 5 | Claude runs it at once: `mcp '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"call","arguments":{"id":"scheduler","name":"run","args":{"id":"standup-notes"}}}}'`; `ls "$RUNS" 2>&1` | `isError` true, "Claude made or changed “Standup notes”: it runs once the user turns it on"; no `standup-notes` in `$RUNS` |
| 6 | Claude asks to switch it on: the same with `"name":"enable","args":{"id":"standup-notes","on":true}` | `isError` true, "scheduler offers no command “enable”"; the file still `enabled: false` |
| 7 | Claude changes only the schedule: `mcp '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"call","arguments":{"id":"scheduler","name":"create","args":{"id":"standup-notes","schedule":"daily 08:00"}}}}'`; `grep -e '^schedule:' -e '^tools:' -e '^mail_to:' -e '^enabled:' "$R/standup-notes.md"`; `nd` | `schedule: daily 08:00`; `tools: skip` and `mail_to: kim@globex.example` as they were; `enabled: false`. The item: "Claude changed a routine, off until you turn it on: “Standup notes”", "daily 08:00 · every permission check skipped · …", its Turn on with another `seen` |
| 8 | A Turn on for what step 4 showed: `echoctl plugin call scheduler enable '{"id":"standup-notes","on":true,"seen":"<step 4's seen>"}'`; `grep '^enabled:' "$R/standup-notes.md"` | Refused: "“standup-notes” was changed again since — read it again in Needs you now"; `enabled: false` |
| 9 | Claude changes one that isn't there: step 7's with `"id":"nobody"` | `isError` true, "no routine “nobody”"; no `nobody.md` |
| 10 | Navigate to `{{base_url}}/#today`; click "Turn on" on "Scheduler — Claude changed a routine, off until you turn it on: “Standup notes”"; `grep '^enabled:' "$R/standup-notes.md"`; `nd`; `ls "$ECHOCTL_HOME/.echo/plugins/scheduler/made" 2>&1` | The item leaves Needs you now; `enabled: true`; `nd` prints `[]`; no `standup-notes.json` in `made` |
| 11 | Claude runs it now: step 5's command; wait 3 s; `ls "$RUNS/standup-notes"` | `isError` false (`"started": true`): turned on by the user, it is the user's; a run folder there |
| 12 | Claude makes "Digest" (`$make` with `"name":"Digest"`); then `echoctl plugin call scheduler remove '{"id":"digest"}'` (the item's Delete); `nd`-style check for `made-digest`; `ls "$R"` | No `made-digest` item; no `digest.md` |

## Expected Final State
`standup-notes` on (the user turned it on), with one run; no `made-` item in the plugin's `inbox.json`.

## Notes
- Saved off whatever Claude asks: a routine runs unattended, maybe with every permission check skipped and sending as the user. Through Scheduler's offered commands only the user's click starts it. An acting run's own Bash (`echoctl plugin call`) or file edits aren't held by this: onetest-ai/echo#947.
