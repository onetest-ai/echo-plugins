// Scheduler — the client half (runs in the Echo window). Its own Settings section ("From plugins →
// Scheduler"): a row per routine with its next and last run and what it cost; the selected routine in the
// right panel with its runs; one run (the answer as sent, tokens and cost, where it went, what it did); the
// editor (days at one or several times, or every few hours or minutes in given hours; where to send, what Claude
// may do, Try it), started blank or from a template.
// Everything goes through the host half (`ctx.call`); the look is Echo's own tokens.

const LABEL = { telegram: 'Telegram', teams: 'Teams', mail: 'Mail', today: 'Today' }
const label = (k) => LABEL[k] || k.charAt(0).toUpperCase() + k.slice(1)
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const DAY_SHORT = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
// What Claude may do: as Echo's routines setting (Settings → AI & minutes → Claude's permissions). A routine of
// before with `read` or `folder` is Auto, as Echo runs it.
const PERMS = [
  ['auto', 'Auto', 'Claude Code’s auto mode decides each action. On a model without auto mode, edits are accepted and anything else is refused. Recommended.', ''],
  ['skip', 'Skip all permission checks', 'Any tool, unattended. Only for prompts you fully trust.', 'warn'],
]
const toolOf = (t) => (t === 'skip' ? 'skip' : 'auto')
// The schedule as the host half reads it (main.js: parseSchedule, nextAfter — the same code, kept equal by
// tests/scheduler/schedule.test.mjs), so the editor's "Next" is the host's own.
const SCHEDULE_FORMS = 'daily 09:00 · weekdays 09:00 · mon,thu 09:00, 14:00 · every 2h · every 30m · weekdays every 2h 09:00-19:00'
const hm = (h, m) => (+h > 23 || +m > 59 ? null : +h * 60 + +m)
function parseDays(list, allIfEmpty) {
  const days = [false, false, false, false, false, false, false]
  if (!list) { if (allIfEmpty) days.fill(true); return days }
  if (list === 'daily' || list === 'every day') return days.fill(true)
  if (list === 'weekdays') return days.fill(true, 0, 5)
  if (list === 'weekends') return days.fill(true, 5)
  for (const d of list.split(/[,\s]+/).filter(Boolean)) {
    const at = (x) => DAYS.findIndex((n) => x.startsWith(n))
    const range = /^([a-z]+)-([a-z]+)$/.exec(d)
    if (range) {
      const a = at(range[1]), b = at(range[2])
      if (a < 0 || b < 0) return null
      for (let i = a; ; i = (i + 1) % 7) { days[i] = true; if (i === b) break }
      continue
    }
    const i = at(d)
    if (i < 0) return null
    days[i] = true
  }
  return days
}

export function parseSchedule(text) {
  const s = String(text || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const bad = () => new Error(`schedule “${s}”: ${SCHEDULE_FORMS}`)
  let rest = s, win = null
  const w = /\s*(\d{1,2}):(\d{2}) ?[-–] ?(\d{1,2}):(\d{2})$/.exec(rest)
  if (w && /(^|\s)every \d/.test(rest)) {
    const from = hm(w[1], w[2]), to = hm(w[3], w[4])
    if (from == null || to == null) throw bad()
    if (from >= to) throw new Error(`schedule “${s}”: the hours must start before they end, within one day (09:00-19:00)`)
    win = { from, to }
    rest = rest.slice(0, w.index).trim()
  }
  const ev = /(^|\s)every (\d+) ?(h|hours?|m|min|minutes?)$/.exec(rest)
  if (ev) {
    const minutes = +ev[2] * (ev[3][0] === 'h' ? 60 : 1)
    if (minutes < 15 || minutes > 7 * 24 * 60) throw new Error('a routine runs at most every 15 minutes')
    const dayList = rest.slice(0, ev.index).trim()
    const days = parseDays(dayList, true)
    if (!days || !days.includes(true)) throw bad()
    // Longer than a day: counted from midnight of the day it is read on, as before; never with days or hours.
    if (minutes > 24 * 60 && (win || dayList)) throw new Error(`schedule “${s}”: with days or hours, at most every 24 hours`)
    return { days, every: minutes, from: win ? win.from : 0, to: win ? win.to : 24 * 60 - 1, window: !!win }
  }
  if (win) throw bad()
  const m = /^(.*?) (\d{1,2}:\d{2}(?: ?, ?\d{1,2}:\d{2})*)$/.exec(s)
  if (!m) throw bad()
  const times = []
  for (const t of m[2].split(',')) {
    const [h, mi] = t.trim().split(':')
    const v = hm(h, mi)
    if (v == null) throw bad()
    if (!times.includes(v)) times.push(v)
  }
  if (times.length > 24) throw new Error(`schedule “${s}”: at most 24 times a day`)
  times.sort((a, b) => a - b)
  const days = parseDays(m[1].trim(), false)
  if (!days || !days.includes(true)) throw bad()
  return { days, times }
}

/** The minutes of a day a schedule runs at. */
const slotsOf = (sch) => {
  if (sch.times) return sch.times
  const out = []
  for (let x = sch.from; x <= sch.to; x += sch.every) out.push(x)
  return out
}

/** The first slot strictly after `t` (ms), in the computer's local time (its clock, as the user reads it). */
export function nextAfter(sch, t) {
  if (sch.every > 24 * 60) {
    const d = new Date(t)
    d.setHours(0, 0, 0, 0)
    let s = d.getTime()
    while (s <= t) s += sch.every * 60000
    return s
  }
  const slots = slotsOf(sch)
  for (let i = 0; i < 8; i++) {
    const d = new Date(t)
    d.setDate(d.getDate() + i)
    if (!sch.days[(d.getDay() + 6) % 7]) continue
    for (const x of slots) {
      d.setHours(Math.floor(x / 60), x % 60, 0, 0)
      if (d.getTime() > t) return d.getTime()
    }
  }
  return t + 7 * 86400000
}

const SECTION = 'scheduler:main'
const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9 3h6"/></svg>'

const CSS = `
.sch { display: flex; flex-direction: column; gap: 14px; }
.sch-head { display: flex; align-items: flex-start; gap: 12px; }
.sch-head h2 { margin: 0; font-size: 18px; font-weight: 650; }
.sch-crumb { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--text-3); }
.sch-crumb button { border: 0; background: none; padding: 0; color: var(--accent-ink); font: inherit; cursor: default; }
.sch-facts { display: flex; gap: 24px; flex-wrap: wrap; padding: 12px 16px; border: 1px solid var(--line); border-radius: var(--r-panel); background: var(--surface); }
.sch-fact { display: flex; flex-direction: column; gap: 1px; }
.sch-fact b { font-size: 15px; font-weight: 650; font-variant-numeric: tabular-nums; }
.sch-fact span { font-size: 11.5px; color: var(--text-3); }
.sch-tbl { border: 1px solid var(--line); border-radius: var(--r-panel); background: var(--surface); overflow: hidden; }
.sch-th, .sch-tr { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 0.9fr) minmax(0, 0.95fr) 40px; gap: 12px; align-items: center; padding: 0 14px; }
.sch-th { height: 32px; font-size: 10.5px; color: var(--text-3); text-transform: uppercase; letter-spacing: .06em; font-weight: 600; border-bottom: 1px solid var(--line); }
.sch-tr { min-height: 56px; border-bottom: 1px solid var(--line); cursor: default; }
.sch-tr:last-child { border-bottom: 0; }
.sch-tr:hover { background: color-mix(in srgb, var(--accent) 5%, transparent); }
.sch-tr.sel { background: color-mix(in srgb, var(--accent) 10%, transparent); box-shadow: inset 2px 0 0 var(--accent); }
.sch-nm { font-weight: 600; font-size: 13px; }
.sch-nm.off { color: var(--text-2); }
.sch-sub { font-size: 12px; color: var(--text-3); }
.sch-num { font-variant-numeric: tabular-nums; }
.sch-st { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; }
.sch-dot { width: 7px; height: 7px; border-radius: 4px; flex: none; display: inline-block; background: var(--text-3); }
.sch-dot.ok { background: var(--me); } .sch-dot.bad { background: var(--danger); } .sch-dot.run { background: var(--accent); }
.sch-ci { height: 20px; padding: 0 6px; border-radius: 5px; background: var(--line); color: var(--text-2); font-size: 11px; display: inline-flex; align-items: center; margin-right: 4px; }
.sch-spark { display: flex; align-items: flex-end; gap: 2px; height: 18px; }
.sch-spark i { width: 4px; border-radius: 1px; background: color-mix(in srgb, var(--accent) 60%, transparent); display: block; }
.sch-spark i.f { background: var(--danger); }
.sch-p { display: flex; flex-direction: column; gap: 14px; padding: 14px; }
.sch-kv { display: grid; grid-template-columns: 86px minmax(0, 1fr); gap: 6px 10px; font-size: 12px; }
.sch-kv span { color: var(--text-3); }
.sch-h4 { margin: 0; font-size: 10.5px; color: var(--text-3); text-transform: uppercase; letter-spacing: .06em; font-weight: 600; }
.sch-bars { display: flex; align-items: flex-end; gap: 3px; height: 44px; border-bottom: 1px solid var(--line); }
.sch-bars i { flex: 1 1 0; border-radius: 2px 2px 0 0; background: color-mix(in srgb, var(--accent) 60%, transparent); display: block; min-height: 2px; }
.sch-bars i.f { background: var(--danger); }
.sch-cells { display: flex; gap: 2px; height: 12px; }
.sch-cells i { flex: 1 1 0; border-radius: 2px; background: color-mix(in srgb, var(--me) 55%, transparent); display: block; }
.sch-cells i.f { background: var(--danger); }
.sch-cells i.e { background: var(--line-strong); }
.sch-dev { display: flex; gap: 3px; height: 44px; position: relative; background: linear-gradient(var(--line-strong), var(--line-strong)) 0 50% / 100% 1px no-repeat; }
.sch-dev span { flex: 1 1 0; position: relative; display: block; }
.sch-dev i { position: absolute; left: 0; right: 0; display: block; border-radius: 1px; background: color-mix(in srgb, var(--accent) 60%, transparent); }
.sch-dev i.w { background: var(--warn); }
.sch-dev i.f { background: var(--danger); }
.sch-run { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 8px 0; border: 0; border-bottom: 1px solid var(--line); background: none; width: 100%; text-align: left; font: inherit; color: inherit; cursor: default; }
.sch-run:last-child { border-bottom: 0; }
.sch-run:hover .w2 { color: var(--accent-ink); }
.sch-run .w2 { font-size: 12px; }
.sch-run .meta { font-size: 11px; color: var(--text-3); font-variant-numeric: tabular-nums; }
.sch-cost { font-size: 12px; font-variant-numeric: tabular-nums; }
.sch-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 14px; align-items: start; }
.sch-card { border: 1px solid var(--line); border-radius: var(--r-panel); background: var(--surface); padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
.sch-ans { font-size: 13px; line-height: 1.6; }
.sch-ans h1, .sch-ans h2, .sch-ans h3 { font-size: 13.5px; margin: 12px 0 4px; }
.sch-ans table { border-collapse: collapse; font-size: 12px; width: 100%; }
.sch-ans th, .sch-ans td { border-bottom: 1px solid var(--line); padding: 4px 8px 4px 0; text-align: left; vertical-align: top; }
.sch-tok { display: grid; grid-template-columns: 96px minmax(0, 1fr) 76px 52px; gap: 10px; align-items: center; font-size: 12px; padding: 4px 0; }
.sch-track { height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; }
.sch-track i { display: block; height: 100%; border-radius: 4px; }
.sch-step { display: grid; grid-template-columns: 62px minmax(0, 1fr); gap: 10px; font: 11.5px/1.55 var(--mono); color: var(--text-2); }
.sch-step b { color: var(--text); font-weight: 500; }
.sch-del { display: grid; grid-template-columns: auto 72px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 12px; }
.sch-del:last-child { border-bottom: 0; }
.sch-edit { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 22px; }
.sch-col { display: flex; flex-direction: column; gap: 14px; }
.sch-f { display: flex; flex-direction: column; gap: 6px; }
.sch-lbl { font-size: 12px; color: var(--text-2); font-weight: 600; }
.sch-in { height: 30px; border-radius: var(--r-control); border: 1px solid var(--line-strong); background: var(--bg); color: var(--text); font: inherit; font-size: 13px; padding: 0 10px; box-sizing: border-box; }
.sch-in:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
textarea.sch-in { height: 260px; padding: 9px 10px; line-height: 1.55; resize: vertical; font-size: 12.5px; }
.sch-chips { display: flex; gap: 4px; flex-wrap: wrap; }
.sch-chip { height: 28px; padding: 0 11px; border-radius: 14px; border: 1px solid var(--line-strong); background: none; color: var(--text-2); font: inherit; font-size: 12px; cursor: default; }
.sch-chip.on { background: var(--accent-soft); border-color: color-mix(in srgb, var(--accent) 50%, transparent); color: var(--accent-ink); font-weight: 600; }
.sch-day { width: 34px; height: 28px; border-radius: var(--r-control); border: 1px solid var(--line-strong); background: none; color: var(--text-3); font: inherit; font-size: 12px; cursor: default; }
.sch-day.on { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
.sch-dest, .sch-perm { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: 8px; background: none; text-align: left; font: inherit; color: inherit; cursor: default; width: 100%; }
.sch-dest.on, .sch-perm.on { border-color: color-mix(in srgb, var(--accent) 55%, transparent); background: color-mix(in srgb, var(--accent) 7%, transparent); }
.sch-dest[disabled] { opacity: .7; }
.sch-perm { grid-template-columns: auto minmax(0, 1fr); align-items: start; }
.sch-cb { width: 16px; height: 16px; border-radius: 4px; border: 1.5px solid var(--line-strong); display: inline-flex; align-items: center; justify-content: center; font-size: 11px; color: #fff; }
.sch-cb.on { background: var(--accent); border-color: var(--accent); }
.sch-cb.round { border-radius: 8px; }
.sch-warn { color: var(--warn); }
.sch-foot { display: flex; gap: 8px; align-items: center; border-top: 1px solid var(--line); padding-top: 12px; }
.sch-pick { position: relative; }
.sch-menu { position: absolute; right: 0; top: 32px; z-index: 5; width: 340px; background: var(--surface); border: 1px solid var(--line-strong); border-radius: var(--r-panel); box-shadow: var(--shadow); padding: 6px; display: flex; flex-direction: column; }
.sch-menu button { border: 0; background: none; text-align: left; padding: 8px 10px; border-radius: 6px; font: inherit; color: inherit; cursor: default; display: flex; flex-direction: column; gap: 1px; }
.sch-menu button:hover { background: var(--accent-soft); }
.sch-menu b { font-size: 13px; font-weight: 600; }
.sch-menu hr { border: 0; border-top: 1px solid var(--line); margin: 4px 0; }
.sch-tabs { border-bottom: 1px solid var(--line); }
.sch-night { display: flex; gap: 6px; align-items: center; flex: none; font-size: 12.5px; color: var(--text-2); white-space: nowrap; }
.sch-night .sch-in { width: 104px; height: 28px; }
.sch-night .btn { height: 28px; padding: 0 8px; font-variant-numeric: tabular-nums; }
.sch-chg { color: var(--text); }
.sch-chg::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 3px; background: var(--accent); margin-right: 5px; vertical-align: 1px; }
.sch-jerr { margin: 0; color: var(--danger); font-size: 12px; }
.sch-jnum { display: flex; gap: 8px; align-items: center; }
.sch-jnum input { width: 84px; }
`

export function apply(ctx) {
  // Taken out by Echo when the plugin unloads (Echo 0.7.2+); older Echo keeps them on the document.
  const listen = ctx.listen || ((type, fn, opts) => document.addEventListener(type, fn, opts))
  const { esc } = ctx.ui
  let data = null, error = '', sel = null, page = 'list', picker = false
  let runView = null // {id, run, detail, prompt}
  let edit = null // the editor's draft
  let trial = null // {run, detail}

  if (!document.getElementById('sch-css')) {
    const st = document.createElement('style')
    st.id = 'sch-css'
    st.textContent = CSS
    document.head.appendChild(st)
  }

  const here = () => { const w = ctx.where(); return w.view === 'settings' && w.section === SECTION }
  const money = (n) => (n == null ? '—' : n >= 10 ? `$${n.toFixed(1)}` : n > 0 && n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`)
  const big = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n || 0))
  const secs = (ms) => (ms == null ? '' : ms >= 60000 ? `${Math.floor(ms / 60000)} m ${Math.round((ms % 60000) / 1000)} s` : `${Math.round(ms / 1000)} s`)
  const when = (iso) => {
    if (!iso) return ''
    const d = new Date(iso), now = new Date(), tm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const tom = new Date(now); tom.setDate(now.getDate() + 1)
    if (d.toDateString() === now.toDateString()) return `Today ${tm}`
    if (d.toDateString() === tom.toDateString()) return `Tomorrow ${tm}`
    return `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${tm}`
  }
  const sends = (r) => (r.deliver || []).map((k) => `<span class="sch-ci">${k === 'mail' && r.mail_to && r.mail_to.length ? `Mail → ${r.mail_to.length === 1 ? esc(r.mail_to[0]) : `${r.mail_to.length} people`}` : esc(label(k))}</span>`).join('') || '<span class="sch-sub">Nowhere — kept in its runs</span>'
  const perm = (t) => (toolOf(t) === 'skip' ? 'Skip all permission checks' : 'Auto')
  // What a run asked for, as Echo recorded it in the run's folder; a run without that record shows the routine's choice.
  const ASKED = { auto: 'Auto', skip: 'Skip all permission checks', read: 'Read only', folder: 'Your folder session’s permissions', setting: 'As you set routines', none: 'No tools' }
  const runPerm = (asked, r) => (asked ? ASKED[asked] || asked : r ? perm(r.tools) : '')
  const lastLine = (l) => !l ? ['', 'Not run yet']
    : l.state === 'failed' ? ['bad', l.message && l.message.startsWith('Not sent') ? 'Not sent' : 'Failed']
    : l.state === 'empty' ? ['', 'Nothing to send']
    : (l.sent || []).length ? ['ok', `Sent to ${l.sent.map((k) => label(k)).join(', ')}`] : ['ok', 'Answered']

  const load = async () => {
    try { data = await ctx.call('view'); error = '' } catch (e) { error = e.message }
    if (data && sel && !data.routines.some((r) => r.id === sel)) sel = null
    redraw()
    if (here() && data && (data.routines.some((r) => r.running) || (trial && !trial.detail?.record))) setTimeout(load, 2000)
  }
  const op = async (command, args) => {
    try { await ctx.call(command, args); error = '' } catch (e) { error = e.message; ctx.render(); return false }
    await load()
    return true
  }
  // ── Echo's own background jobs (`uses.echo.jobs`, Echo 0.9.14: the one routine contract): listed, and changed only on the user's click or key
  // (Echo refuses any other change). They run on their own settings with or without this plugin.
  let jobs = null, jobsErr = '', tab = 'routines', selJob = null, jobEdit = null, nightEdit = false, nightCancel = false
  let jobsAt = 0, seenAt = 0, jobsSeq = 0, held = false // when the list was last asked for; the newest request; a redraw held back
  try { if (localStorage.getItem('sch-tab') === 'system') tab = 'system' } catch { /* no storage: Routines */ }
  const setTab = (t) => { tab = t; try { localStorage.setItem('sch-tab', t) } catch { /* kept for now only */ } }
  const canJobs = () => !!(ctx.echo && ctx.echo.jobs && ctx.echo.routines)
  // A redraw replaces the section's fields: never while the user is typing in a job's field — held until they leave it.
  const typing = () => { const a = document.activeElement; return !!(a && a.matches && a.matches('[data-sch-jf],[data-sch-night]')) }
  const redraw = () => { if (typing()) held = true; else { held = false; ctx.render() } }
  // The list each time the section is entered (and at most every 30 s while it stays open, for last run and runs
  // today); an answer older than the newest request (a set, say) is dropped.
  const loadJobs = async () => {
    if (!canJobs()) return
    jobsAt = Date.now()
    const n = ++jobsSeq
    try { const l = await ctx.echo.routines.list(); if (n !== jobsSeq) return; jobs = l; jobsErr = ''; for (const R of l.routines || []) loadJobRuns(R.id) } catch (e) { if (n !== jobsSeq) return; jobsErr = String(e.message || e) }
    redraw()
  }
  const setJob = async (job, settings) => {
    const n = ++jobsSeq
    let err = ''
    try { await ctx.echo.jobs.set(job, settings) } catch (e) { err = String(e.message || e) }
    if (n === jobsSeq) await loadJobs() // the routine as Echo holds it now (or still, after a refusal)
    jobsErr = err
    ctx.render()
  }
  const openRun = async (id, run) => {
    page = 'run'
    runView = { id, run, detail: null, prompt: false }
    ctx.render()
    try { runView.detail = await ctx.call('run_detail', { id, run }) } catch (e) { error = e.message }
    ctx.render()
  }

  // ── schedule as the editor sets it ──
  // The editor's own: `mode` (daily · weekdays · days · every), the days, the times of a day (times modes) or the
  // interval (`every` in `unit`, h or m) with its hours `from`–`to` (00:00–23:59: all day, written without hours).
  const clockOf = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
  const WEEKDAYS = [true, true, true, true, true, false, false]
  const fromSchedule = (s) => {
    const base = { mode: 'weekdays', days: [...WEEKDAYS], times: ['08:30'], every: 2, unit: 'h', from: '09:00', to: '19:00' }
    let sch
    try { sch = parseSchedule(s) } catch { return base }
    if (sch.every) {
      const h = sch.every % 60 === 0
      return { ...base, mode: 'every', days: sch.days, every: h ? sch.every / 60 : sch.every, unit: h ? 'h' : 'm', from: clockOf(sch.from), to: clockOf(sch.to), window: sch.window }
    }
    const n = sch.days.filter(Boolean).length
    const mode = n === 7 ? 'daily' : n === 5 && sch.days.slice(0, 5).every(Boolean) ? 'weekdays' : 'days'
    return { ...base, mode, days: sch.days, times: sch.times.map(clockOf) }
  }
  // The days a mode means (daily: all, weekdays: Mon–Fri; days and every: the ones picked).
  const daysOf = (e) => (e.mode === 'daily' ? [true, true, true, true, true, true, true] : e.mode === 'weekdays' ? [...WEEKDAYS] : e.days)
  const daysText = (days) => {
    if (days.every(Boolean)) return 'daily'
    if (days.slice(0, 5).every(Boolean) && !days[5] && !days[6]) return 'weekdays'
    if (!days.slice(0, 5).some(Boolean) && days[5] && days[6]) return 'weekends'
    return DAYS.filter((_, i) => days[i]).join(',') || 'mon'
  }
  const toSchedule = (e) => {
    const days = daysOf(e)
    if (e.mode === 'every') {
      const d = days.every(Boolean) ? '' : `${daysText(days)} `
      const hours = e.from === '00:00' && e.to === '23:59' && !e.window ? '' : ` ${e.from}-${e.to}`
      return `${d}every ${e.every}${e.unit}${hours}`
    }
    const times = [...new Set(e.times.filter(Boolean))].sort()
    return `${daysText(days)} ${(times.length ? times : ['09:00']).join(', ')}`
  }
  // The next three runs, by the host's own reading of what would be saved (null: it would be refused, and why).
  const nextThree = (e) => {
    let sch
    try { sch = parseSchedule(toSchedule(e)) } catch (err) { return { refused: err.message } }
    const out = []
    let t = Date.now()
    for (let n = 0; n < 3; n++) { t = nextAfter(sch, t); out.push(when(new Date(t).toISOString())) }
    return out
  }
  // The model: the profile's own, one of Claude's three by its alias, or any name (Other…). Stored as one string.
  const MODELS = [['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus']]
  const pickOf = (m) => (!m ? '' : MODELS.some(([v]) => v === m) ? m : 'other')
  const modelName = (m) => (MODELS.find(([v]) => v === m) || [m, m])[1]
  const draftOf = (r) => ({ ...r, ...fromSchedule(r.schedule), modelPick: pickOf(r.model || ''), otherModel: pickOf(r.model || '') === 'other' ? r.model : '', deliver: [...(r.deliver || [])], mail_to: [...(r.mail_to || [])], mailOthers: !!(r.mail_to && r.mail_to.length) })
  const readForm = () => {
    const v = (id) => (document.getElementById(id) || {}).value
    if (!edit) return
    for (const [k, id] of [['name', 'sch-name'], ['prompt', 'sch-prompt'], ['profile', 'sch-profile']]) if (v(id) != null) edit[k] = v(id)
    for (const [k, id] of [['from', 'sch-from'], ['to', 'sch-to']]) if (v(id)) edit[k] = v(id)
    edit.times = edit.times.map((x, i) => v(i ? `sch-time-${i}` : 'sch-time') || x)
    const other = v('sch-model')
    if (other != null && edit.modelPick === 'other') edit.model = other.trim()
    const pick = v('sch-model-pick')
    if (pick != null) {
      // Leaving Other… keeps its name for a way back; coming to it brings that name, never a listed alias.
      if (edit.modelPick === 'other' && pick !== 'other') edit.otherModel = edit.model
      if (pick === 'other' && edit.modelPick !== 'other') edit.model = edit.otherModel || ''
      edit.modelPick = pick
      if (pick !== 'other') edit.model = pick
    }
    const to = v('sch-mailto')
    if (to != null) edit.mail_to = to.split(/[,;\s]+/).map((a) => a.trim()).filter(Boolean)
    const unit = v('sch-unit')
    let n = v('sch-hours')
    if (unit && (unit === 'm' ? 'm' : 'h') !== edit.unit) {
      // Another unit: the same interval in it (2 hours → 120 minutes), not the number read again.
      edit.unit = unit === 'm' ? 'm' : 'h'
      n = edit.unit === 'm' ? edit.every * 60 : Math.round(edit.every / 60)
    }
    // At most every 15 minutes, at least once a day.
    if (n != null && String(n) !== String(edit.every)) edit.every = edit.unit === 'm' ? Math.max(15, Math.min(1440, Math.round(+n) || 15)) : Math.max(1, Math.min(24, Math.round(+n) || 1))
  }
  const routineOf = (e) => ({ id: e.id || '', name: e.name, schedule: toSchedule(e), prompt: e.prompt, profile: e.profile || '', model: e.model || '', tools: toolOf(e.tools), deliver: e.deliver, mail_to: e.mailOthers ? e.mail_to : [], skip_empty: e.skip_empty !== false, enabled: e.enabled !== false })

  // ── views ──
  const MODEL_NAMES = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' }
  const UNDO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h11a5 5 0 0 1 0 10h-4"/><path d="M8 5L4 9l4 4"/></svg>'
  // Echo's own night when the list doesn't say (its `jobs::NIGHT`): to know whether the user changed it.
  const NIGHT_DEFAULT = { from: '22:30', to: '07:00' }
  // A label as Echo gives it, "Every (minutes)", split into what it is and its unit.
  const unitOf = (label) => { const m = /^(.*?)\s*\((minutes|seconds)\)\s*$/.exec(label); return m ? [m[1], m[2] === 'minutes' ? 'min' : 's'] : [label, ''] }
  const fieldOf = (j, key) => (j.settings || []).find((f) => f.key === key)
  const part = (set, text) => `<span${set ? ' class="sch-chg"' : ''}>${esc(text)}</span>`
  const nightWords = (j) => { const f = fieldOf(j, 'night'); return f ? part(f.set, f.value ? 'pauses at night' : 'runs at night') : '' }
  const modelWords = (j) => { const f = fieldOf(j, 'model'); return f ? part(f.set, f.set ? MODEL_NAMES[f.value] || String(f.value) : 'Default model') : '<span class="sch-sub">No model</span>' }
  // ── The one routine contract (Echo's plugin API § Routines): every routine — the user's, Echo's own (system), a
  // plugin's — drawn by the same row and panel. The user's routines are mapped into it here.
  const jobById = (id) => jobs && jobs.routines.find((j) => j.id === id)
  const TO = { today: 'Today', thread_work: 'Threads’ work', thread_sources: 'Threads’ sources', minutes: 'Minutes', prep: 'Meeting prep', recall: 'Recall', live_notes: 'Live notes' }
  const userRun = (x) => x && ({
    started: x.at, ended: x.finished_at || null, duration_ms: x.usage ? x.usage.duration_ms : x.duration_ms,
    state: x.state || 'running', ok: x.state !== 'failed', summary: x.state !== 'failed' ? x.message : undefined, error: x.state === 'failed' ? x.message : undefined,
    model: x.model, cost_usd: x.usage ? x.usage.cost_usd : x.cost, sent: x.sent || [], trial: !!x.trial, run: x.run,
  })
  const userRoutine = (r) => ({
    id: r.id, source: 'user', name: r.name, what: r.prompt, enabled: r.enabled, to: r.deliver || [],
    schedule: { text: `${r.when} · ${perm(r.tools)}`, kind: 'time' }, next_run: r.next, next: null, paused_until: null,
    running: r.running, last: r.running ? { state: 'running' } : userRun(r.last), model: { value: r.model || '', default: '' },
    month: { runs: r.month.runs, cost: r.month.cost }, runs: (r.runs || []).map(userRun), raw: r,
  })
  const runLine = (R, x) => !x ? ['', 'Not run yet']
    : x.state === 'running' ? ['run', 'Running…']
    : x.state === 'failed' ? ['bad', x.error && x.error.startsWith('Not sent') ? 'Not sent' : 'Failed']
    : x.state === 'empty' ? ['', 'Nothing to send']
    : (x.sent || []).length ? ['ok', `Sent to ${x.sent.map((k) => label(k)).join(', ')}`] : ['ok', R.source === 'user' ? 'Answered' : 'Done']
  const toChips = (R) => (R.source === 'user' ? sends(R.raw) : (R.to || []).map((k) => `<span class="sch-ci">${esc(TO[k] || label(k))}</span>`).join('') || '<span class="sch-sub">—</span>')
  const modelLabel = (R) => (R.model && R.model.value ? (R.source === 'user' ? modelName(R.model.value) : MODEL_NAMES[R.model.value] || R.model.value) : '')
  const nextCell = (R) => !R.enabled ? '<span class="sch-sub">Off</span>'
    : R.running ? '<span class="sch-sub">Running now</span>'
    : R.paused_until ? `${esc(when(R.paused_until))}<div class="sch-sub">paused at night</div>`
    : R.next_run ? esc(when(R.next_run))
    : R.next ? '<span class="sch-sub">On its events</span>' : '<span class="sch-sub">—</span>'
  // The last 15 runs, oldest first, a bar each: its cost (its duration when no run cost anything), a failed one red.
  // Not a bar a day: a job that runs every few minutes would draw a comb.
  const LAST = 15
  const runsOf = (R) => (R.source === 'user' ? R.runs : jobRuns[R.id] || []).slice(0, LAST)
  const spark = (R) => {
    const rs = runsOf(R).slice().reverse()
    const byCost = rs.some((x) => x.cost_usd > 0), v = (x) => (byCost ? x.cost_usd || 0 : x.duration_ms || 0)
    const max = Math.max(0.0001, ...rs.map(v))
    return rs.map((x) => `<i class="${x.state === 'failed' ? 'f' : ''}" style="height:${Math.max(2, Math.round((v(x) / max) * 16))}px" title="${esc(when(x.started))}${x.cost_usd != null ? ` · ${money(x.cost_usd)}` : ''}"></i>`).join('')
  }
  const monthLine = (R) => { const m = R.month || { runs: 0, cost: 0 }; return `${m.runs} run${m.runs === 1 ? '' : 's'} · ${R.model === null ? 'no model' : money(Math.abs(m.cost || 0))}` }
  // One routine's row in a routines table (the Routines and System tabs alike).
  const routineRow = (R, selected, attr) => {
    const [cls, txt] = runLine(R, R.last)
    const L = R.last && R.last.state !== 'running' ? R.last : null
    const lastMeta = L ? `${esc(when(L.started))}${L.duration_ms != null ? ` · ${secs(L.duration_ms)}` : ''}${L.cost_usd != null ? ` · ${money(L.cost_usd)}` : ''}` : ''
    const changed = R.source !== 'user' && (R.settings || []).some((f) => f.set && f.kind === 'number')
    const m = modelLabel(R)
    return `<div class="sch-tr${selected ? ' sel' : ''}" role="row" ${attr}="${esc(R.id)}">
      <div><div class="sch-nm${R.enabled ? '' : ' off'}"${R.source !== 'user' && R.what ? ` title="${esc(R.what)}"` : ''}>${esc(R.name)}</div><div class="sch-sub">${changed ? part(true, R.schedule.text) : esc(R.schedule.text)}${m ? ` · ${R.source !== 'user' ? part(true, m) : esc(m)}` : ''}</div></div>
      <div class="sch-num" style="font-size:12px">${nextCell(R)}</div>
      <div><div class="sch-st"><span class="sch-dot ${cls}"></span>${esc(txt)}</div><div class="sch-sub sch-num">${lastMeta}</div></div>
      <div>${toChips(R)}</div>
      <div><div class="sch-spark" aria-label="Last ${runsOf(R).length} runs">${spark(R)}</div><div class="sch-sub sch-num">${monthLine(R)}</div></div>
      ${R.source === 'user' ? `<button class="sw${R.enabled ? ' on' : ''}" role="switch" aria-checked="${!!R.enabled}" aria-label="${esc(R.name)} on" data-sch-on="${esc(R.id)}" data-on="${!R.enabled}"></button>` : '<span></span>'}</div>`
  }
  // The facts above a table, from its routines.
  const factsOf = (list, noun, T) => {
    const on = list.filter((R) => R.enabled)
    const next = on.filter((R) => R.next_run).sort((a, b) => a.next_run.localeCompare(b.next_run))[0]
    return `<div class="sch-facts" aria-label="Last 30 days">
      <div class="sch-fact"><b>${list.length}</b><span>${noun}, ${on.length} on</span></div>
      <div class="sch-fact"><b>${next ? esc(when(next.next_run)) : '—'}</b><span>${next ? `next: ${esc(next.name)}` : 'nothing scheduled'}</span></div>
      <div class="sch-fact"><b class="sch-num">${T.runs}</b><span>runs in 30 days${T.failed ? ` · ${T.failed} failed` : ''}</span></div>
      <div class="sch-fact"><b class="sch-num">${big(T.tokens)}</b><span>tokens${T.tokens ? ` · ${Math.round((100 * T.cached) / T.tokens)}% from cache` : ''}</span></div>
      <div class="sch-fact"><b class="sch-num">${money(Math.abs(T.cost || 0))}</b><span>in 30 days</span></div></div>`
  }
  const HEAD = '<div class="sch-th" role="row"><span>Routine</span><span>Next run</span><span>Last run</span><span>Sends to</span><span>30 days</span><span></span></div>'
  // The System tab: Echo's own jobs as system routines, the night in its head.
  const systemTab = () => {
    if (!jobs) return jobsErr ? `<p class="sch-jerr" role="alert">${esc(jobsErr)}</p>` : '<div class="skeleton" style="padding:20px"><i></i><i></i><i></i></div>'
    const n = jobs.night || {}, dn = n.default || NIGHT_DEFAULT
    const changed = n.from !== dn.from || n.to !== dn.to
    const night = nightEdit
      ? `<label for="sch-night-from">Night</label><input class="sch-in sch-num" id="sch-night-from" type="time" value="${esc(n.from || '')}" data-sch-night="from"><span>→</span><input class="sch-in sch-num" id="sch-night-to" type="time" value="${esc(n.to || '')}" data-sch-night="to" aria-label="Night ends"><button class="btn ghost" data-sch-nightdone>Done</button>`
      : `<span>Night</span><button class="btn ghost" data-sch-nightedit title="Change the night system routines pause in">${esc(n.from || '')} → ${esc(n.to || '')}</button>${changed ? `<button class="icon-btn" data-sch-nightdef title="Back to default (${esc(dn.from)} → ${esc(dn.to)})" aria-label="Back to default night">${UNDO}</button>` : ''}`
    const list = jobs.routines
    const T = list.reduce((a, R) => { const m = R.month || {}; a.runs += m.runs || 0; a.failed += m.failed || 0; a.tokens += (m.tokens || 0) + (m.cached || 0); a.cached += m.cached || 0; a.cost += m.cost || 0; return a }, { runs: 0, failed: 0, tokens: 0, cached: 0, cost: 0 })
    return `<div class="sch-head" style="align-items:center"><div style="flex:1;min-width:0" class="sch-sub">Echo’s own jobs, run by itself — on these settings with or without the Scheduler; a change applies at the job’s next run.</div><div class="sch-night">${night}</div></div>
      ${factsOf(list, 'system routines', T)}
      ${jobsErr ? `<p class="sch-jerr" role="alert">${esc(jobsErr)}</p>` : ''}
      <div class="sch-tbl" role="table" aria-label="System routines">${HEAD}${list.map((R) => routineRow(R, selJob === R.id, 'data-sch-jsel')).join('')}</div>
      <div class="sch-sub">Runs and costs as Echo records them; each kept 31 days. A pass that found nothing to do isn’t a run.</div>`
  }
  // One routine in the right panel (the user's or a system one): what it is, its settings, its runs.
  // The panel's three charts of the last 30 runs, oldest first, one column a run: what each cost, which failed, and how
  // far each one's time strayed from the median (up slower, down faster; over twice the median amber).
  const CH = (title, foot, body) => `<div style="display:flex;flex-direction:column;gap:4px"><div style="display:flex;align-items:baseline;gap:8px"><h4 class="sch-h4" style="flex:1">${title}</h4><span class="sch-sub sch-num">${foot}</span></div>${body}</div>`
  const tip = (x, more) => `${esc(when(x.started))}${x.duration_ms != null ? ` · ${secs(x.duration_ms)}` : ''}${x.cost_usd != null ? ` · ${money(x.cost_usd)}` : ''}${x.state === 'failed' ? ' · failed' : ''}${more || ''}`
  const charts = (runs) => {
    const rs = runs.slice(0, 30).reverse()
    if (!rs.length) return ''
    const out = []
    // Cost per run.
    const costs = rs.filter((x) => x.cost_usd != null)
    if (costs.length) {
      const max = Math.max(0.0001, ...rs.map((x) => x.cost_usd || 0))
      const sum = costs.reduce((a, x) => a + x.cost_usd, 0)
      out.push(CH('Cost per run', `avg ${money(sum / costs.length)} · max ${money(max)}`, `<div class="sch-bars">${rs.map((x) => `<i class="${x.state === 'failed' ? 'f' : ''}" style="height:${Math.max(4, Math.round(((x.cost_usd || 0) / max) * 100))}%" title="${tip(x)}"></i>`).join('')}</div>`))
    }
    // Errors: a cell a run.
    const failed = rs.filter((x) => x.state === 'failed').length
    out.push(CH('Errors', failed ? `<span style="color:var(--danger)">${failed} of ${rs.length} failed</span>` : `none in ${rs.length}`, `<div class="sch-cells">${rs.map((x) => `<i class="${x.state === 'failed' ? 'f' : x.state === 'empty' ? 'e' : ''}" title="${tip(x, x.error ? ` · ${esc(x.error.slice(0, 80))}` : '')}"></i>`).join('')}</div>`))
    // Time against the median.
    const timed = rs.filter((x) => x.duration_ms != null)
    if (timed.length >= 3) {
      const med = timed.map((x) => x.duration_ms).sort((a, b) => a - b)[Math.floor(timed.length / 2)]
      const dev = (x) => (x.duration_ms == null ? 0 : x.duration_ms - med)
      const slow = (x) => x.duration_ms != null && x.duration_ms > 2 * med && x.duration_ms - med > 1000
      // Scaled to the usual runs, so their spread shows; a slow one runs off the top (its tooltip says by how much).
      const span = Math.max(1, ...rs.filter((x) => !slow(x)).map((x) => Math.abs(dev(x)))) * 1.25
      const n = rs.filter(slow).length
      out.push(CH('Time vs the median', `median ${secs(med)}${n ? ` · <span class="sch-warn">${n} slow</span>` : ''}`, `<div class="sch-dev">${rs.map((x) => {
        const h = Math.min(50, Math.round((Math.abs(dev(x)) / span) * 50))
        return `<span title="${tip(x, x.duration_ms != null ? ` · ${dev(x) >= 0 ? '+' : '−'}${secs(Math.abs(dev(x)))} vs median` : '')}"><i class="${slow(x) ? 'w' : x.state === 'failed' ? 'f' : ''}" style="height:${Math.max(1, h)}%;${dev(x) >= 0 ? 'bottom:50%' : 'top:50%'}"></i></span>`
      }).join('')}</div>`))
    }
    return out.join('')
  }
  const routinePanel = (R, runs) => {
    const timed = runs.filter((x) => x.duration_ms != null)
    const avgT = timed.length ? timed.reduce((a, x) => a + x.duration_ms, 0) / timed.length : null
    const list = runs.slice(0, 8).map((x) => {
      const [cls, txt] = runLine(R, x)
      const line = x.error || x.summary || ''
      const inner = `<span class="sch-dot ${cls}"></span><div><div class="w2">${esc(when(x.started))} · ${esc(txt.toLowerCase())}</div><div class="meta">${secs(x.duration_ms)}${x.model ? ` · ${esc(x.model)}` : ''}${line ? ` · ${esc(line.slice(0, 80))}` : ''}</div></div><span class="sch-cost">${x.cost_usd != null ? money(x.cost_usd) : ''}</span>`
      return R.source === 'user' && x.run ? `<button class="sch-run" data-sch-runopen="${esc(R.id)}" data-run="${esc(x.run)}">${inner}</button>` : `<div class="sch-run">${inner}</div>`
    }).join('')
    const u = R.raw
    const kv = R.source === 'user'
      ? `<span>Sends to</span><div>${(u.deliver || []).map((k) => (k === 'mail' && u.mail_to.length ? `Mail — ${esc(u.mail_to.join(', '))}` : k === 'mail' ? 'Mail — you' : esc(label(k)))).join(', ') || 'Nowhere'}</div>
        <span>Permissions</span><div>${esc(perm(u.tools))}</div>
        <span>AI</span><div>${esc(profileName(u.profile))}${u.model ? ` · ${esc(modelName(u.model))}` : ''}</div>
        <span>Prompt</span><div class="sch-sub" style="color:var(--text-2)">${esc(u.prompt.replace(/\s+/g, ' ').slice(0, 140))}${u.prompt.length > 140 ? '…' : ''}</div>`
      : `<span>Sends to</span><div>${(R.to || []).map((k) => esc(TO[k] || label(k))).join(', ') || '—'}</div>
        <span>When</span><div>${esc(R.schedule.text)}</div>
        ${fieldOf(R, 'night') ? `<span>At night</span><div>${nightWords(R)} (${esc((jobs.night || {}).from || '')} → ${esc((jobs.night || {}).to || '')})</div>` : ''}
        <span>Model</span><div>${R.model ? `${modelWords(R)}${R.model.value ? '' : ` <span class="sch-sub">— ${esc(String(R.model.default))}</span>`}` : '<span class="sch-sub">None: it calls no model</span>'}</div>
        <span>What</span><div class="sch-sub" style="color:var(--text-2)">${esc(R.what || '')}</div>`
    const nextTxt = !R.enabled ? ' · off' : R.paused_until ? ` · paused until ${esc(when(R.paused_until).toLowerCase())}` : R.next_run ? ` · next ${esc(when(R.next_run).toLowerCase())}` : R.next ? ` · ${esc(R.next)}` : ''
    return `<div class="sch-p">
      <div><div style="font-size:15px;font-weight:650">${esc(R.name)}</div><div class="sch-sub">${esc(R.schedule.text)}${nextTxt}</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${R.source === 'user' ? `${R.running ? '<button class="btn" disabled>Running…</button>' : `<button class="btn primary" data-sch-run="${esc(R.id)}">Run now</button>`}<button class="btn" data-sch-edit="${esc(R.id)}">Edit</button>` : `<button class="btn primary" data-sch-jedit="${esc(R.id)}">Edit</button>`}</div>
      <div class="sch-kv">${kv}</div>
      ${runs.length ? `<div style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;align-items:baseline;gap:8px"><h4 class="sch-h4" style="flex:1">Last ${Math.min(runs.length, 30)} run${runs.length === 1 ? '' : 's'}</h4><span class="sch-sub sch-num">${avgT != null ? `avg ${secs(avgT)}` : ''}</span></div></div>${charts(runs)}<div>${list}</div>` : '<span class="sch-sub">No runs yet.</span>'}
    </div>`
  }
  const jobPanel = () => {
    const R = jobById(selJob)
    return R ? routinePanel(R, jobRuns[R.id] || []) : '<div class="sch-p"><span class="sch-sub">Pick a system routine.</span></div>'
  }
  // A system routine's editor, as a routine's: its timer, the night and the model; saved at once with Save.
  const jobEditPage = () => {
    const j = jobById(jobEdit.id)
    if (!j) return '<div class="sch"><span class="sch-sub">No such system routine.</span></div>'
    const e = jobEdit.draft
    const crumbs = `<div class="sch-crumb"><button data-sch-list>Scheduler</button><span>›</span><button data-sch-list>System</button><span>›</span><span>${esc(j.name)}</span><span>›</span><span>Edit</span></div>`
    const back = (f, shown) => `<button class="sch-jdefb icon-btn" data-sch-jdef="${esc(f.key)}" title="Back to default (${esc(shown)})" aria-label="Back to default (${esc(shown)})">${UNDO}</button>`
    const isDefault = (f) => (e[f.key] === undefined ? !f.set : e[f.key] === null)
    const val = (f) => (e[f.key] === undefined ? f.value : e[f.key] === null ? f.default : e[f.key])
    const nums = (j.settings || []).filter((f) => f.kind === 'number').map((f) => {
      const [what, unit] = unitOf(f.label), r = f.range || {}
      return `<div class="sch-f"><label class="sch-lbl" for="sch-jf-${esc(f.key)}">${esc(what)}</label><div class="sch-jnum"><input class="sch-in sch-num" id="sch-jf-${esc(f.key)}" type="number"${r.min != null ? ` min="${r.min}" max="${r.max}"` : ''} value="${esc(String(val(f)))}" data-sch-jf="${esc(f.key)}">${unit ? `<span class="sch-sub">${unit}</span>` : ''}${isDefault(f) ? `<span class="sch-sub">default${r.min != null ? ` · ${r.min}–${r.max}` : ''}</span>` : back(f, String(f.default))}</div></div>`
    }).join('')
    const nf = fieldOf(j, 'night'), mf = fieldOf(j, 'model')
    const nightOn = nf ? !!val(nf) : false
    const N = jobs.night || {}
    const nightRow = nf ? `<div class="sch-f"><span class="sch-lbl">At night</span><div style="display:flex;gap:8px;align-items:center"><button class="sch-dest" data-sch-jnightd style="grid-template-columns:auto minmax(0,1fr);border:0;padding:4px 0;flex:1"><span class="sch-cb${nightOn ? ' on' : ''}" aria-hidden="true">${nightOn ? '✓' : ''}</span><span>Pause at night (${esc(N.from || '')} → ${esc(N.to || '')})</span></button>${isDefault(nf) ? '<span class="sch-sub">default</span>' : back(nf, nf.default ? 'on' : 'off')}</div></div>` : ''
    const mv = mf ? (e.model === undefined ? (mf.set ? String(mf.value) : '') : e.model === null ? '' : e.model) : ''
    const modelRow = mf ? `<div class="sch-f"><label class="sch-lbl" for="sch-jf-model">Model</label><select class="sch-in" id="sch-jf-model" data-sch-jf="model" style="max-width:340px"><option value=""${!mv ? ' selected' : ''}>Default — ${esc(String(mf.default))}</option>${Object.entries(MODEL_NAMES).map(([m, l]) => `<option value="${m}"${mv === m ? ' selected' : ''}>${l}</option>`).join('')}</select><span class="sch-sub">Each AI profile runs its own model for Haiku, Sonnet and Opus.</span></div>` : ''
    return `<div class="sch">${crumbs}
      <div class="sch-edit">
        <div class="sch-col">
          <div class="sch-f"><span class="sch-lbl">Name</span><div style="font-weight:600">${esc(j.name)}</div><span class="sch-sub">${esc(j.what)}</span></div>
          ${modelRow}
        </div>
        <div class="sch-col">
          <div class="sch-f"><span class="sch-lbl">When</span><span class="sch-sub">Echo’s timer for it; it runs by itself while Echo runs.</span></div>
          ${nums}
          ${nightRow}
        </div>
      </div>
      ${jobsErr ? `<p class="error">${esc(jobsErr)}</p>` : ''}
      <div class="sch-foot"><span style="flex:1"></span><span class="sch-sub">A change applies at its next run</span><button class="btn" data-sch-list>Cancel</button><button class="btn primary" data-sch-jsave>Save</button></div></div>`
  }
  // The editor's fields into its draft: a value typed (different from what Echo holds) or reset (null).
  // A draft value the same as Echo's own (and not a setting the user has set) is no change: dropped, so Save sends
  // only what changed and an untouched default stays a default.
  const keep = (f, v) => { if (f.set ? false : String(v) === String(f.value)) delete jobEdit.draft[f.key]; else jobEdit.draft[f.key] = v }
  const readJobForm = () => {
    if (!jobEdit) return
    const j = jobById(jobEdit.id)
    if (!j) return
    for (const el of document.querySelectorAll('[data-sch-jf]')) {
      const f = fieldOf(j, el.dataset.schJf)
      if (!f) continue
      const v = String(el.value).trim()
      if (f.kind === 'model') {
        const cur = f.set ? String(f.value) : ''
        if (v === cur) delete jobEdit.draft.model
        else jobEdit.draft.model = v === '' ? null : v
        continue
      }
      if (v === '') continue
      const shown = jobEdit.draft[f.key] === undefined ? f.value : jobEdit.draft[f.key] === null ? f.default : jobEdit.draft[f.key]
      if (String(shown) !== v) keep(f, +v)
      else if (jobEdit.draft[f.key] !== null && String(v) === String(f.value) && f.set) delete jobEdit.draft[f.key]
    }
  }
  const saveJob = async () => {
    readJobForm()
    const j = jobById(jobEdit.id)
    const sets = Object.entries(jobEdit.draft).filter(([, v]) => v !== undefined).map(([k, v]) => {
      const f = fieldOf(j, k)
      return v === null ? `${k}=` : f && f.kind === 'night' ? `${k}=${v ? 'on' : 'off'}` : `${k}=${v}`
    })
    if (!sets.length) { page = 'list'; jobEdit = null; return ctx.render() }
    await setJob(j.id, sets)
    if (!jobsErr) { page = 'list'; selJob = j.id; jobEdit = null }
    ctx.render()
  }
  // Each system routine's runs, as Echo records them (`ctx.echo.routines.runs`).
  const jobRuns = {}
  const loadJobRuns = async (id) => {
    if (!canJobs()) return
    try { const r = await ctx.echo.routines.runs(id, { limit: id === selJob ? 30 : LAST }); jobRuns[id] = Array.isArray(r) ? r : (r && r.runs) || [] } catch { jobRuns[id] = [] }
    redraw()
  }
  const listPage = () => {
    const T = data.totals || { runs: 0, failed: 0, tokens: 0, cached: 0, cost: 0 }
    const mine = data.routines.filter((r) => !r.error).map(userRoutine)
    const facts = factsOf(mine, 'routines', T)
    const rows = data.routines.map((r) => r.error
      ? `<div class="sch-tr" role="row"><div><div class="sch-nm">${esc(r.id)}</div><div class="sch-sub" style="color:var(--danger)">${esc(r.error)}</div></div><div></div><div></div><div></div><div></div><div></div></div>`
      : routineRow(userRoutine(r), sel === r.id, 'data-sch-sel')).join('')
    const empty = !data.routines.length ? `<div class="sch-tr"><div style="grid-column:1/-1;padding:14px 0"><b>No routines yet.</b> <span class="sch-sub">Start from a template — a plan for your day, Monday asks, a Friday wrap-up, meeting prep — or write your own.</span></div></div>` : ''
    return `<div class="sch">
      <div class="sch-head"><div style="flex:1"><h2>Scheduler</h2><div class="sch-sub">${canJobs() ? 'Your prompts, run by Claude on a schedule; and Echo’s own, as system routines.' : 'Your prompts, run by Claude on a schedule; the answer sent to you.'}</div></div>${!canJobs() || tab === 'routines' ? newButton() : ''}</div>
      ${canJobs() ? `<div class="tabs sch-tabs" role="tablist"><button class="tab" role="tab" data-sch-tab="routines" aria-selected="${tab === 'routines'}">Routines<span class="n">${data.routines.filter((r) => !r.error).length}</span></button><button class="tab" role="tab" data-sch-tab="system" aria-selected="${tab === 'system'}">System${jobs ? `<span class="n">${jobs.routines.length}</span>` : ''}</button></div>` : ''}
      ${canJobs() && tab === 'system' ? `${systemTab()}</div>` : ''}${canJobs() && tab === 'system' ? '' : `
      ${facts}
      <div class="sch-tbl" role="table" aria-label="Routines">${HEAD}${rows}${empty}</div>
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      <div class="sch-sub">Costs as Claude Code reports them for each run, on the routine’s AI profile. Each routine keeps its last 20 runs: prompt, answer and log.</div></div>`}`
  }
  const newButton = () => `<div class="sch-pick"><button class="btn primary" data-sch-new aria-haspopup="menu" aria-expanded="${picker}">+ New routine</button>${picker ? `<div class="sch-menu" role="menu">
      ${(data.templates || []).map((t) => `<button role="menuitem" data-sch-tpl="${esc(t.template)}"><b>${esc(t.name)}</b><span class="sch-sub">${esc(t.description)}</span></button>`).join('')}
      <hr><button role="menuitem" data-sch-blank><b>Blank</b><span class="sch-sub">Write your own prompt.</span></button></div>` : ''}</div>`

  const panel = () => {
    const r = data && data.routines.find((x) => x.id === sel)
    if (!r || r.error) return '<div class="sch-p"><span class="sch-sub">Pick a routine.</span></div>'
    const R = userRoutine(r)
    return routinePanel(R, R.runs)
  }
  const profileName = (id) => {
    const P = data.profiles || { profiles: [] }
    const p = P.profiles.find((x) => x.id === (id || P.default))
    return id ? (p ? p.name : id) : `The default${p ? ` — ${p.name}` : ''}`
  }

  const runPage = () => {
    const v = runView, r = data.routines.find((x) => x.id === v.id), d = v.detail
    const crumbs = `<div class="sch-crumb"><button data-sch-list>Scheduler</button><span>›</span>${r ? `<button data-sch-back="${esc(r.id)}">${esc(r.name)}</button><span>›</span>` : ''}<span>Run of ${esc(when(d && d.record ? d.record.at : null) || v.run)}</span></div>`
    if (!d) return `<div class="sch">${crumbs}<div class="skeleton" style="padding:20px"><i></i><i></i><i></i></div></div>`
    const rec = d.record
    if (!rec) return `<div class="sch">${crumbs}<div class="sch-card"><b>Running…</b><span class="sch-sub">Claude is working on it; this page shows the answer when it is done.</span></div></div>`
    const [cls, txt] = lastLine(rec)
    const u = rec.usage, sp = d.split
    const tok = (label, n, cost, color, share) => `<div class="sch-tok"><span>${label}</span><div class="sch-track"><i style="width:${Math.max(1, share)}%;background:${color}"></i></div><span class="sch-num" style="text-align:right">${(n || 0).toLocaleString()}</span><span class="sch-num sch-sub" style="text-align:right">${money(cost)}</span></div>`
    const total = u ? u.input_tokens + u.cache_read_tokens + u.cache_write_tokens + u.output_tokens : 0
    const pct = (n) => (total ? (100 * n) / total : 0)
    const cost = u ? `<div class="sch-card"><div style="display:flex;align-items:baseline;gap:8px"><h3 class="sch-h4" style="flex:1">What it cost</h3><b class="sch-num" style="font-size:18px;font-weight:650">${money(u.cost_usd)}</b></div>
        ${tok('Cache read', u.cache_read_tokens, sp && sp.cache_read, 'color-mix(in srgb, var(--accent) 45%, transparent)', pct(u.cache_read_tokens))}
        ${tok('Cache write', u.cache_write_tokens, sp && sp.cache_write, 'var(--accent)', pct(u.cache_write_tokens))}
        ${tok('Input', u.input_tokens, sp && sp.input, 'var(--accent-ink)', pct(u.input_tokens))}
        ${tok('Output', u.output_tokens, sp && sp.output, 'var(--warn)', pct(u.output_tokens))}
        <div class="sch-sub">${u.turns || 0} turns · ${secs(u.duration_ms)}${r ? ` · this routine: ${money(r.month.cost)} in 30 days` : ''}. As Claude Code reports it; split by Claude’s price ratios.</div></div>` : ''
    const where = (rec.sent || []).length || rec.state === 'failed' ? `<div class="sch-card"><h3 class="sch-h4">Where it went</h3>
        ${(rec.sent || []).map((k) => `<div class="sch-del"><span class="sch-dot ok"></span><b>${esc(label(k))}</b><span class="sch-sub">${k === 'mail' && r && r.mail_to.length ? esc(r.mail_to.join(', ')) : 'to you'}</span><span style="color:var(--me)">Delivered</span></div>`).join('')}
        ${rec.state === 'failed' ? `<div class="sch-del"><span class="sch-dot bad"></span><b>—</b><span class="sch-sub" style="color:var(--danger)">${esc(rec.message || '')}</span><span></span></div>` : ''}</div>` : ''
    const steps = d.steps.length ? `<div class="sch-card"><h3 class="sch-h4">What it did</h3>${d.steps.map((s) => `<div class="sch-step"><span>${esc(s.t)}</span><span>${esc(s.text)}</span></div>`).join('')}</div>` : ''
    return `<div class="sch">${crumbs}
      <div class="sch-head"><div style="flex:1"><h2 style="display:flex;align-items:center;gap:8px"><span class="sch-dot ${cls}"></span>${esc(txt)} · ${esc(when(rec.at))}</h2>
        <div class="sch-sub sch-num">${rec.trial ? 'A try, not sent · ' : ''}${secs(u && u.duration_ms)}${rec.model ? ` · ${esc(rec.model)}` : ''}${runPerm(d.asked, r) ? ` · ${esc(runPerm(d.asked, r))}` : ''}</div></div>
        <button class="btn" data-sch-prompt>${v.prompt ? 'Hide prompt' : 'Show prompt'}</button>${r ? `<button class="btn primary" data-sch-run="${esc(r.id)}">Run again</button>` : ''}</div>
      ${v.prompt ? `<div class="sch-card"><h3 class="sch-h4">The prompt Claude got</h3><pre style="white-space:pre-wrap;font:12px/1.5 var(--mono);margin:0;color:var(--text-2)">${esc(d.prompt)}</pre></div>` : ''}
      <div class="sch-grid">
        <div class="sch-card"><div style="display:flex;align-items:center;gap:8px"><h3 class="sch-h4" style="flex:1">${(rec.sent || []).length ? 'The answer, as sent' : 'The answer'}</h3><span class="sch-sub">${d.words.toLocaleString()} words</span></div>
          ${d.answer_html ? `<div class="sch-ans">${d.answer_html}</div>` : `<span class="sch-sub">${esc(rec.message || 'No answer')}</span>`}
          ${rec.model ? `<div class="sch-sub" style="border-top:1px solid var(--line);padding-top:8px">Written by AI (Claude, ${esc(rec.model)})${(rec.sent || []).length ? ' — the message says so too' : ''}.</div>` : ''}</div>
        <div style="display:flex;flex-direction:column;gap:14px">${cost}${where}${steps}</div>
      </div></div>`
  }

  const editPage = () => {
    const e = edit, d = (data && data.deliver) || {}
    const ready = { teams: !!d.teams, mail: !!d.mail, today: d.today === true }
    const provided = d.provided || []
    for (const p of provided) ready[p.kind] = !!p.ready
    const P = data.profiles || { profiles: [] }
    const crumbs = `<div class="sch-crumb"><button data-sch-list>Scheduler</button><span>›</span><span>${e.id ? esc(e.name) : 'New routine'}</span>${e.id ? '<span>›</span><span>Edit</span>' : ''}</div>`
    const modes = [['daily', 'Every day'], ['weekdays', 'Weekdays'], ['days', 'Some days'], ['every', 'Every few hours']]
    const picked = daysOf(e)
    const dayBtns = DAY_SHORT.map((l, i) => {
      const free = e.mode === 'days' || e.mode === 'every'
      return `<button class="sch-day${picked[i] ? ' on' : ''}" data-sch-day="${i}" aria-pressed="${picked[i]}"${free ? '' : ' disabled'}>${l}</button>`
    }).join('')
    const timeIn = (x, i) => `<input class="sch-in" id="${i ? `sch-time-${i}` : 'sch-time'}" type="time" value="${esc(x)}" aria-label="${i ? `Time ${i + 1}` : 'Time'}" style="width:96px">${e.times.length > 1 ? `<button class="btn ghost" data-sch-deltime="${i}" aria-label="Remove ${esc(x)}" title="Remove this time">×</button>` : ''}`
    const timeRow = e.mode === 'every'
      ? `<div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">${dayBtns}</div>
         <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label class="sch-sub" for="sch-hours">every</label><input class="sch-in" id="sch-hours" type="number" min="${e.unit === 'm' ? 15 : 1}" max="${e.unit === 'm' ? 1440 : Math.max(24, e.every)}" value="${esc(String(e.every))}" style="width:70px"><select class="sch-in" id="sch-unit" aria-label="Unit" style="width:100px"><option value="h"${e.unit === 'h' ? ' selected' : ''}>hours</option><option value="m"${e.unit === 'm' ? ' selected' : ''}>minutes</option></select></div>
         <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label class="sch-sub" for="sch-from">from</label><input class="sch-in" id="sch-from" type="time" value="${esc(e.from)}" style="width:96px"><label class="sch-sub" for="sch-to">to</label><input class="sch-in" id="sch-to" type="time" value="${esc(e.to)}" style="width:96px"></div>
         <span class="sch-sub">From 00:00 to 23:59 is all day. The last run is at or before “to”.</span>`
      : `<div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">${dayBtns}<span style="width:10px"></span><label class="sch-sub" for="sch-time">at</label>${e.times.map(timeIn).join('')}${e.times.length < 24 ? '<button class="btn ghost" data-sch-addtime title="Run at another time of the day too">+ Time</button>' : ''}</div>`
    const next = nextThree(e)
    const dest = (k, sub, right) => `<button class="sch-dest${e.deliver.includes(k) ? ' on' : ''}" data-sch-to="${k}"${ready[k] ? '' : ' disabled'}><span class="sch-cb${e.deliver.includes(k) ? ' on' : ''}" aria-hidden="true">${e.deliver.includes(k) ? '✓' : ''}</span><div><b style="font-weight:600;font-size:12.5px">${esc(label(k))}</b><div class="sch-sub">${sub}</div></div><span class="sch-sub">${right}</span></button>`
    const avg = (() => { const r = data.routines.find((x) => x.id === e.id); const c = r ? r.runs.filter((x) => x.cost != null) : []; return c.length ? c.reduce((a, x) => a + x.cost, 0) / c.length : null })()
    const tr = trial && trial.detail
    const trialCard = !trial ? '' : !tr || !tr.record
      ? '<div class="sch-card"><b>Trying it…</b><span class="sch-sub">Claude is running it as written now; nothing is sent. This takes about a minute.</span></div>'
      : `<div class="sch-card"><div style="display:flex;gap:8px;align-items:center"><h3 class="sch-h4" style="flex:1">Try — the answer you would get</h3><span class="sch-sub sch-num">${tr.record.usage ? `${secs(tr.record.usage.duration_ms)} · ${money(tr.record.usage.cost_usd)}` : ''}</span><button class="btn ghost" data-sch-trialclose>Close</button></div>
          ${tr.answer_html ? `<div class="sch-ans">${tr.answer_html}</div>` : `<span class="sch-sub" style="color:var(--danger)">${esc(tr.record.message || 'No answer')}</span>`}</div>`
    return `<div class="sch">${crumbs}
      <div class="sch-edit">
        <div class="sch-col">
          <div class="sch-f"><label class="sch-lbl" for="sch-name">Name</label><input class="sch-in" id="sch-name" value="${esc(e.name || '')}" placeholder="Plan for the day"></div>
          <div class="sch-f"><label class="sch-lbl" for="sch-prompt">What Claude should do</label><textarea class="sch-in" id="sch-prompt" placeholder="What do I owe this week, and what is waiting for others? Group by client.">${esc(e.prompt || '')}</textarea>
            <span class="sch-sub">Claude reads your calls, threads, tasks and the Brain and acts on its own, as you pick under “What Claude may do”: it may change your Echo data and send as you. Its answer goes where you send it.</span></div>
          <div class="sch-f"><span class="sch-lbl">AI profile</span><div style="display:flex;gap:8px"><select class="sch-in" id="sch-profile" aria-label="AI profile" style="flex:1"><option value=""${!e.profile ? ' selected' : ''}>${esc(profileName(''))}</option>${P.profiles.map((p) => `<option value="${esc(p.id)}"${e.profile === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select><select class="sch-in" id="sch-model-pick" aria-label="Model" style="width:170px">${[['', 'Profile’s default'], ...MODELS, ['other', 'Other…']].map(([v, l]) => `<option value="${v}"${(e.modelPick || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
            ${e.modelPick === 'other' ? `<input class="sch-in" id="sch-model" aria-label="Other model" value="${esc(e.model || '')}" placeholder="a model’s name, e.g. claude-sonnet-4-5">` : ''}
            ${e.modelPick === 'other' ? '<span class="sch-sub">Any name Claude Code takes with --model: a full model id, or one your company’s gateway names. Empty: the profile’s default.</span>' : !e.modelPick ? '<span class="sch-sub">Profile’s default: the model the profile writes minutes with.</span>' : ''}</div>
        </div>
        <div class="sch-col">
          <div class="sch-f"><span class="sch-lbl">When</span><div class="sch-chips" role="group" aria-label="Repeat">${modes.map(([m, l]) => `<button class="sch-chip${e.mode === m ? ' on' : ''}" data-sch-mode="${m}" aria-pressed="${e.mode === m}">${l}</button>`).join('')}</div>${timeRow}
            ${!next.refused ? `<span class="sch-sub sch-num">Next: ${next.join(' · ')}. Missed while Echo is off → runs once when it’s back.</span>` : `<span class="sch-sub error">${/start before they end/.test(next.refused) ? '“From” must come before “to”, within one day.' : esc(next.refused.replace(/^schedule “[^”]*”: /, ''))}</span>`}</div>
          <div class="sch-f"><span class="sch-lbl">Send the answer to</span>
            ${dest('mail', e.mailOthers ? 'To the addresses below' : 'To you — or <u data-sch-others>other addresses</u>', ready.mail ? esc(d.account || '') : 'Sign in to Microsoft 365')}
            ${e.mailOthers ? `<div style="display:flex;gap:8px;align-items:center"><input class="sch-in" id="sch-mailto" style="flex:1" value="${esc(e.mail_to.join(', '))}" placeholder="name@company.example, …"><button class="btn ghost" data-sch-others>To me</button></div><span class="sch-sub">Mail to others goes from your account, as written — nobody reviews it first.</span>` : ''}
            ${ready.today ? dest('today', 'A card on Echo’s Today page', 'Ready') : ''}
            ${dest('teams', 'Your chat with yourself', ready.teams ? 'Ready' : 'Sign in to Microsoft 365')}
            ${provided.map((p) => dest(p.kind, p.ready ? `From the ${esc(p.plugin)} plugin` : `<span class="sch-warn">${esc(p.why || 'Not set up yet')}</span>`, p.ready ? 'Ready' : `<u data-sch-connect="${esc(p.plugin)}">Set up…</u>`)).join('')}
            <button class="sch-dest" data-sch-skip style="grid-template-columns:auto minmax(0,1fr);border:0;padding:4px 0"><span class="sch-cb${e.skip_empty !== false ? ' on' : ''}" aria-hidden="true">${e.skip_empty !== false ? '✓' : ''}</span><span class="sch-sub">Send nothing when there’s nothing worth sending</span></button></div>
          <div class="sch-f"><span class="sch-lbl">What Claude may do</span>${PERMS.map(([v, l, h, w]) => { const on = toolOf(e.tools) === v; return `<button class="sch-perm${on ? ' on' : ''}" data-sch-perm="${v}" aria-pressed="${on}"><span class="sch-cb round${on ? ' on' : ''}" aria-hidden="true">${on ? '●' : ''}</span><div><b style="font-weight:600;font-size:12.5px">${l}</b><div class="sch-sub${w ? ' sch-warn' : ''}">${h}</div></div></button>` }).join('')}</div>
        </div>
      </div>
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      <div class="sch-foot">${e.id ? `<button class="btn ghost danger" data-sch-del="${esc(e.id)}">Delete</button>` : ''}<span style="flex:1"></span>
        <span class="sch-sub">Try it shows the answer here without sending${avg != null ? ` · about ${money(avg)}` : ''}</span>
        <button class="btn" data-sch-try${trial && !(tr && tr.record) ? ' disabled' : ''}>Try it</button><button class="btn" data-sch-list>Cancel</button><button class="btn primary" data-sch-save>Save</button></div>
      ${trialCard}</div>`
  }

  ctx.settings.section({
    id: 'main',
    label: 'Scheduler',
    icon: CLOCK,
    badge: () => (data ? data.routines.length : ''),
    render() {
      // Coming (back) to the section — not drawn for a few seconds — or 30 s on: Echo's jobs asked for again.
      const now = Date.now()
      if (canJobs() && (now - seenAt > 5000 || now - jobsAt > 30000)) loadJobs()
      seenAt = now
      if (!data) { if (!error) load(); return error ? `<p class="error">${esc(error)}</p>` : '<div class="skeleton" style="padding:20px"><i></i><i></i><i></i></div>' }
      return page === 'run' && runView ? runPage() : page === 'edit' && edit ? editPage() : page === 'jobedit' && jobEdit && jobs ? jobEditPage() : listPage()
    },
  })
  ctx.panels.add({ id: 'routine', label: 'Routine', icon: CLOCK, area: 'right', when: () => here() && page === 'list' && (tab === 'routines' || !canJobs()) && !!sel, render: panel })
  ctx.panels.add({ id: 'system', label: 'System routine', icon: CLOCK, area: 'right', when: () => here() && page === 'list' && tab === 'system' && canJobs() && !!selJob, render: jobPanel })
  // Its card in Settings → Plugins points to its section.
  ctx.settings.add({ render: () => ctx.ui.setCard('', [ctx.ui.setRow('Routines and Echo’s jobs', `${data ? data.routines.length : '…'} routine${data && data.routines.length === 1 ? '' : 's'}, and what Echo runs by itself — see and change them in its own section.`, `<button class="btn" data-sch-open>Open Scheduler</button>`)]) })
  ctx.palette.add({ label: 'Scheduler: system routines (Echo’s jobs)', keywords: 'system echo jobs background night pause model interval sync recall prep minutes', run: () => { page = 'list'; setTab('system'); jobsAt = 0; ctx.go(`settings/${SECTION}`) } })
  ctx.palette.add({ label: 'Scheduler: routines', keywords: 'routine schedule cron digest', run: () => { page = 'list'; setTab('routines'); ctx.go(`settings/${SECTION}`) } })
  ctx.palette.add({ label: 'Scheduler: new routine from a template', keywords: 'routine plan monday friday prep', run: () => { page = 'list'; setTab('routines'); picker = true; ctx.go(`settings/${SECTION}`) } })

  listen('click', async (ev) => {
    const t = ev.target.closest && ev.target.closest('[data-sch-sel],[data-sch-on],[data-sch-new],[data-sch-tpl],[data-sch-blank],[data-sch-run],[data-sch-edit],[data-sch-runopen],[data-sch-list],[data-sch-back],[data-sch-prompt],[data-sch-mode],[data-sch-day],[data-sch-addtime],[data-sch-deltime],[data-sch-to],[data-sch-others],[data-sch-skip],[data-sch-perm],[data-sch-save],[data-sch-del],[data-sch-try],[data-sch-trialclose],[data-sch-open],[data-sch-connect],[data-sch-nightdef],[data-sch-tab],[data-sch-jedit],[data-sch-nightedit],[data-sch-nightdone],[data-sch-jsel],[data-sch-jsave],[data-sch-jdef],[data-sch-jnightd]')
    if (!t) { if (picker && !(ev.target.closest && ev.target.closest('.sch-pick'))) { picker = false; ctx.render() } return }
    const d = t.dataset
    if (page === 'edit') readForm()
    if (page === 'jobedit') readJobForm()
    if ('schNightdef' in d) return setJob('night', ['from=', 'to='])
    if (d.schTab) { setTab(d.schTab); picker = false; if (d.schTab === 'system') jobsAt = 0; ctx.render(); if (d.schTab === 'system') loadJobs(); return }
    if (d.schJsel) { selJob = d.schJsel; ctx.showPanel('system'); ctx.render(); return loadJobRuns(selJob) }
    if (d.schJedit) { jobEdit = { id: d.schJedit, draft: {} }; jobsErr = ''; page = 'jobedit'; return ctx.render() }
    if ('schJsave' in d) return saveJob()
    if (d.schJdef) { jobEdit.draft[d.schJdef] = null; return ctx.render() }
    if ('schJnightd' in d) { const j = jobById(jobEdit.id), f = j && fieldOf(j, 'night'); if (f) { const cur = jobEdit.draft.night === undefined ? f.value : jobEdit.draft.night === null ? f.default : jobEdit.draft.night; const v = !cur; if (!f.set && v === f.value) delete jobEdit.draft.night; else if (f.set && v === f.value) delete jobEdit.draft.night; else jobEdit.draft.night = v } return ctx.render() }
    if ('schNightedit' in d) { nightEdit = true; ctx.render(); const f = document.getElementById('sch-night-from'); if (f) f.focus(); return }
    if ('schNightdone' in d) { nightEdit = false; return ctx.render() }
    if ('schOn' in d) { ev.stopPropagation(); return op('enable', { id: d.schOn, on: d.on === 'true' }) }
    if (d.schSel) { sel = d.schSel; ctx.showPanel('routine'); return ctx.render() }
    if ('schNew' in d) { picker = !picker; return ctx.render() }
    if (d.schTpl) { const tp = (data.templates || []).find((x) => x.template === d.schTpl); picker = false; trial = null; edit = draftOf({ ...tp, id: '' }); page = 'edit'; return ctx.render() }
    if ('schBlank' in d) { picker = false; trial = null; edit = draftOf({ id: '', name: '', schedule: 'weekdays 08:30', prompt: '', tools: 'auto', deliver: data.deliver && data.deliver.mail ? ['mail'] : [], mail_to: [], skip_empty: true, enabled: true }); page = 'edit'; return ctx.render() }
    if (d.schEdit) { const r = data.routines.find((x) => x.id === d.schEdit); trial = null; edit = draftOf(r); page = 'edit'; return ctx.render() }
    if (d.schRun) { await op('run', { id: d.schRun }); sel = d.schRun; page = 'list'; return ctx.render() }
    if (d.schRunopen) return openRun(d.schRunopen, t.dataset.run)
    if ('schList' in d) { page = 'list'; edit = null; jobEdit = null; error = ''; jobsErr = ''; return ctx.render() }
    if (d.schBack) { page = 'list'; sel = d.schBack; ctx.showPanel('routine'); return ctx.render() }
    if ('schPrompt' in d) { runView.prompt = !runView.prompt; return ctx.render() }
    if (d.schMode) {
      readForm()
      const free = (m) => m === 'days' || m === 'every'
      // Days picked by hand are kept for a way back (Some days → Every day → Some days); a fixed mode's are taken over.
      if (free(edit.mode)) edit.picked = [...edit.days]
      else if (free(d.schMode)) edit.days = edit.picked ? [...edit.picked] : [...daysOf(edit)]
      edit.mode = d.schMode
      return ctx.render()
    }
    if ('schAddtime' in d) {
      readForm()
      // A time not there yet: 4 hours after the last, else the next free hour after it.
      const last = edit.times[edit.times.length - 1] || '09:00'
      const [h, m] = last.split(':').map(Number)
      for (const k of [4, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]) {
        const t = clockOf((((h || 0) + k) % 24) * 60 + (m || 0))
        if (!edit.times.includes(t)) { edit.times.push(t); break }
      }
      return ctx.render()
    }
    if (d.schDeltime) { readForm(); edit.times.splice(+d.schDeltime, 1); return ctx.render() }
    if (d.schDay) { readForm(); const i = +d.schDay; edit.days[i] = !edit.days[i]; if (!edit.days.some(Boolean)) edit.days[i] = true; return ctx.render() }
    if (d.schTo) { const k = d.schTo; edit.deliver = edit.deliver.includes(k) ? edit.deliver.filter((x) => x !== k) : [...edit.deliver, k]; return ctx.render() }
    if ('schOthers' in d) { ev.stopPropagation(); edit.mailOthers = !edit.mailOthers; if (edit.mailOthers && !edit.deliver.includes('mail')) edit.deliver.push('mail'); return ctx.render() }
    if ('schSkip' in d) { edit.skip_empty = edit.skip_empty === false; return ctx.render() }
    if (d.schPerm) { edit.tools = d.schPerm; return ctx.render() }
    if ('schSave' in d) { const ok = await op('save', { routine: routineOf(edit) }); if (ok) { sel = edit.id || (data.routines.find((r) => r.name === edit.name) || {}).id || sel; page = 'list'; edit = null; trial = null; ctx.render() } return }
    if (d.schDel) { const ok = await op('remove', { id: d.schDel }); if (ok) { page = 'list'; edit = null; sel = null; ctx.render() } return }
    if ('schTry' in d) {
      try {
        const r = await ctx.call('try', { routine: routineOf(edit) })
        trial = { run: r.run, detail: null }
        error = ''
        ctx.render()
        const poll = async () => {
          if (!trial || trial.run !== r.run) return
          try { trial.detail = await ctx.call('run_detail', { id: '_draft', run: r.run }) } catch { /* not written yet */ }
          ctx.render()
          if (!(trial.detail && trial.detail.record)) setTimeout(poll, 2500)
        }
        setTimeout(poll, 2500)
      } catch (e) { error = e.message; ctx.render() }
      return
    }
    if ('schTrialclose' in d) { trial = null; return ctx.render() }
    if ('schOpen' in d) { page = 'list'; jobsAt = 0; return ctx.go(`settings/${SECTION}`) }
    if ('schConnect' in d) return ctx.go(d.schConnect ? `settings/${d.schConnect}:main` : 'settings/plugins')
  })
  // The night's times are saved when the field is left (Tab, a click elsewhere) or on Enter: a time field changes with
  // each part typed, and saving then would redraw it under the typing.
  listen('focusout', (ev) => {
    const t = ev.target
    if (!t || !t.dataset || !t.matches || !t.matches('[data-sch-jf],[data-sch-night]')) return
    // Only a field the user left in this window: not one a redraw took away, nor the window losing focus.
    if (!t.isConnected || !document.hasFocus() || nightCancel) return
    const k = t.dataset.schNight
    if (k && jobs && t.value && t.value !== (jobs.night || {})[k]) return setJob('night', [`${k}=${t.value}`])
    if (k && !t.value) { if (jobs && jobs.night) t.value = jobs.night[k] || ''; return } // emptied: back to Echo's time
    if (held) setTimeout(redraw, 0)
  })
  listen('keydown', (ev) => {
    const k = ev.target && ev.target.dataset && ev.target.dataset.schNight
    if (k && ev.key === 'Enter') { ev.target.blur(); setTimeout(() => { nightEdit = false; ctx.render() }, 0) }
    if (k && ev.key === 'Escape') { nightCancel = true; nightEdit = false; ctx.render(); nightCancel = false }
  })
  listen('input', (ev) => { if (page === 'edit' && ev.target && ev.target.id === 'sch-hours') readForm() })
  listen('change', (ev) => {
    const j = ev.target && ev.target.dataset
    if (page === 'edit' && ev.target && (['sch-hours', 'sch-unit', 'sch-from', 'sch-to', 'sch-model-pick'].includes(ev.target.id) || /^sch-time(-\d+)?$/.test(ev.target.id))) {
      readForm(); ctx.render()
      if (ev.target.id === 'sch-model-pick' && edit.modelPick === 'other') { const o = document.getElementById('sch-model'); if (o) o.focus() }
    }
  })

  load()
}
