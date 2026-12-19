---
id: TC-013
title: A routine runs on weekdays every 2 hours from 09:00 to 19:00, or at several times a day — set in the editor, reopened as saved, its Next the host's; what can't run is refused saying why, from the editor and from Claude's `create`; the schedules of before stay as they were
priority: critical
type: functional
requirements: [F-SCH-13]
module: scheduler
run: agent
platform: any
data: standard
tags: [scheduler, schedule, editor, offers]
---

# TC-013: Days, an interval and its hours, or several times a day

## Preconditions
- An environment from `up.sh` (its own, or TC-001–TC-005's: this case only adds routines); `{{base_url}}/` loaded
- `mcp() { printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}' "$1" | echoctl plugins-mcp | tail -1; }`
- `mk() { mcp "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"call\",\"arguments\":{\"id\":\"scheduler\",\"name\":\"create\",\"args\":{\"name\":\"$1\",\"schedule\":\"$2\",\"prompt\":\"What is new?\"}}}}"; }`

**Changes:** `$R/office-hours.md`, `$R/three-a-day.md`, `$R/claude-hours.md`, `$R/half-hourly.md`

## Steps

| # | Action | Expected Result |
|---|--------|----------------|
| 1 | Open `{{base_url}}/#settings/scheduler:main`; "+ New routine", "Blank"; click "Every few hours" | Under "When": the day buttons Mo–Su, Mo–Fr pressed and clickable (they were Weekdays'); "every" `2` "hours", "from" `09:00` "to" `19:00`; "From 00:00 to 23:59 is all day. The last run is at or before “to”."; "Next:" three weekday times among 09:00, 11:00 … 19:00 — never a Saturday or Sunday, never after 19:00 |
| 2 | Name "Office hours", prompt "What came in?"; Save; `grep '^schedule:' "$R/office-hours.md"` | The row "Office hours" reads "Weekdays, every 2 h, 09:00–19:00 · Auto"; its next run a weekday between 09:00 and 19:00 on the hour of an odd hour; `schedule: weekdays every 2h 09:00-19:00` |
| 3 | Click the row, "Edit" | "Every few hours" picked, Mo–Fr pressed, `2` "hours", `09:00`–`19:00`: as saved |
| 4 | Unpress Fr, press Sa; set "to" `08:00` | "“From” must come before “to”, within one day." in red where "Next:" was |
| 5 | Save; `grep '^schedule:' "$R/office-hours.md"` | The editor stays, saying the host's refusal: "… the hours must start before they end, within one day (09:00-19:00)"; the file unchanged (`weekdays every 2h 09:00-19:00`) |
| 6 | Set "to" `17:00`; pick "minutes" in the unit list | The number becomes `120` (the same interval); Next shows Mon–Thu and Sat times from 09:00 every 2 h, none after 17:00 |
| 7 | Set the number to `5`, leave the field | It becomes `15` (at most every 15 minutes); Save; `grep '^schedule:' "$R/office-hours.md"`; the row | `schedule: mon,tue,wed,thu,sat every 15m 09:00-17:00`; the row "Mon, Tue, Wed, Thu, Sat, every 15 min, 09:00–17:00 · Auto" |
| 8 | "+ New routine", "Blank" (Weekdays at 08:30); click "+ Time" twice; set the second time to `13:00` and the third to `17:30`; Name "Three a day", prompt "Anything due?"; Save; `grep '^schedule:' "$R/three-a-day.md"` | Before Save: three time fields, each with "×"; Next "… 08:30 · … 13:00 · … 17:30" on a weekday. The row "Weekdays at 08:30, 13:00, 17:30 · Auto"; `schedule: weekdays 08:30, 13:00, 17:30` |
| 9 | Edit "Three a day"; click "×" beside `13:00`; Save | The row "Weekdays at 08:30, 17:30 · Auto"; one "×" fewer before Save |
| 10 | Claude makes one: `mk "Claude hours" "weekdays every 2h 09:00-19:00"`; `grep '^schedule:' "$R/claude-hours.md"`; `echoctl plugin call scheduler routines` | `isError` false, saved switched off; `schedule: weekdays every 2h 09:00-19:00`; listed with that schedule |
| 11 | `mk "Night owl" "every 2h 22:00-02:00"`; `mk "Too often" "every 10m"`; `mk "Odd" "weekdays from nine"`; `ls "$R"` | Each `isError` true: "… the hours must start before they end, within one day (09:00-19:00)", "a routine runs at most every 15 minutes", "schedule “weekdays from nine”: daily 09:00 · weekdays 09:00 · mon,thu 09:00, 14:00 · every 2h · every 30m · weekdays every 2h 09:00-19:00"; no `night-owl.md`, `too-often.md`, `odd.md` |
| 12 | A routine written by hand before: `printf -- '---\nname: Half hourly\nschedule: every 30m\nprofile:\nmodel:\ntools: auto\ndeliver:\nmail_to:\nskip_empty: true\nenabled: false\n---\nPing\n' > "$R/half-hourly.md"`; reload the section; read the rows "Half hourly", "Gateway digest", "Folder notes"; Edit "Half hourly"; Save; `grep '^schedule:' "$R/half-hourly.md"` | Rows "Every 30 min · Auto", "Weekdays at 08:30 · Auto · acme-gw/sonnet-large", "Every day at 18:00 · Auto". The editor: "Every few hours", all seven days pressed, `30` "minutes", `00:00`–`23:59`; saved still `schedule: every 30m` (not turned into an hour) |

## Expected Final State
`office-hours` (`mon,tue,wed,thu,sat every 15m 09:00-17:00`) and `three-a-day` (`weekdays 08:30, 17:30`) on; `claude-hours` off;
`half-hourly` off, `every 30m`.

## Notes
- When a run is due follows the host's `nextAfter`: unit tests (`tests/scheduler/schedule.test.mjs`) check the slots
  (the end of the hours included, Friday → Monday, a midnight start) and that the editor reads a schedule exactly as
  the host does. This case checks what the user sets and sees.
