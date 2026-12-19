// Scheduler — the host half (runs inside Echo, also with its window closed).
//
// A routine is the user's own prompt, run by Claude Code on a schedule, its answer sent to them. Each one
// is a file in this plugin's store, `routines/<id>.md`: a little frontmatter, then the prompt.
//
//   ---
//   name: Monday asks
//   schedule: mon 09:00        # daily HH:MM · weekdays HH:MM · mon,thu HH:MM, HH:MM · every 2h · every 30m
//                              # · weekdays every 2h 09:00-19:00 (days, an interval and its hours)
//   profile:                   # an AI profile id (empty: the default)
//   model:                     # empty: the profile's minutes model
//   tools: auto                # auto · skip — the user's pick, the prompt being theirs (read, folder: before, taken as auto)
//   deliver: telegram, mail    # teams · mail · telegram · today (the ways its manifest asks for)
//   mail_to:                   # mail only: other addresses (empty: the user)
//   skip_empty: true           # nothing worth sending → nothing sent
//   enabled: true
//   ---
//   What do I owe this week …
//
// The schedule is kept by slots (`state.json`): a routine runs when its next slot after the last one
// handled has come — once, also when Echo was off through several. A new or rescheduled routine counts
// from then. Runs leave their files in `runs/<id>/<stamp>/` (the last 20 kept).

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
// The ways it may send: those its manifest asks for (\`uses.deliver.to\`) — Echo refuses any other.
const DELIVER_TO = ['teams', 'mail', 'telegram', 'today']
const validKind = (k) => DELIVER_TO.includes(k)
const NOTHING = 'NOTHING'
// What Claude may do, the routine's own choice: Auto, or every permission check skipped (the choices of Echo's routines
// setting, Settings → AI & minutes → Claude's permissions). Echo takes `read` and `folder` (values of before) as auto,
// and an empty value as the user's routines setting; the plugin reads all three as an explicit Auto, the safer choice
// (the routines setting may be Skip), and always passes `auto` or `skip`.
const TOOLS = ['auto', 'skip']
export const toolsOf = (v) => {
  const t = String(v == null ? '' : v).trim()
  return t === '' || t === 'read' || t === 'folder' ? 'auto' : t
}
const KEEP_RUNS = 20

// ── schedule ──

// A schedule is days and either times or an interval, as the user writes it:
//   daily 09:00 · weekdays 09:00 · mon,thu 09:00 · mon-fri 09:00, 13:00, 17:30   (times: up to 24 a day)
//   every 2h · every 30m · weekdays every 2h 09:00-19:00 · sat,sun every 3h 10:00-16:00   (an interval)
// An interval counts from its window's start (no window: midnight to midnight) and runs while it is in the window,
// its end included; no days: every day. A window is within one day (09:00-19:00, never 22:00-02:00).
export const SCHEDULE_FORMS = 'daily 09:00 · weekdays 09:00 · mon,thu 09:00, 14:00 · every 2h · every 30m · weekdays every 2h 09:00-19:00'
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

const clock = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
const daysWords = (days) => {
  const n = days.filter(Boolean).length
  if (n === 7) return 'Every day'
  if (n === 5 && days.slice(0, 5).every(Boolean)) return 'Weekdays'
  if (n === 2 && days[5] && days[6]) return 'Weekends'
  return DAY_NAMES.filter((_, i) => days[i]).join(', ')
}

export function words(sch) {
  if (sch.times) return `${daysWords(sch.days)} at ${sch.times.map(clock).join(', ')}`
  const every = sch.every % 60 === 0 ? `every ${sch.every / 60} h` : `every ${sch.every} min`
  const parts = sch.days.every(Boolean) ? [] : [daysWords(sch.days)]
  parts.push(parts.length ? every : every[0].toUpperCase() + every.slice(1))
  if (sch.window) parts.push(`${clock(sch.from)}–${clock(sch.to)}`)
  return parts.join(', ')
}

// ── routine files ──

const validId = (id) => /^[a-z0-9][a-z0-9-]{0,47}$/.test(id)
const validAddress = (a) => /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(a) && a.length <= 254

const TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', ё: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'iu', я: 'ia' }
export function slug(name) {
  const s = [...String(name).toLowerCase()].map((c) => (c in TRANSLIT ? TRANSLIT[c] : /[a-z0-9]/.test(c) ? c : '-')).join('')
  return s.split('-').filter(Boolean).join('-').slice(0, 40).replace(/-+$/, '') || 'routine'
}

/** A short fingerprint of a routine's file (FNV-1a): which version the user saw. */
export function digest(text) {
  let h = 0x811c9dc5
  for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(16)
}
const list = (v) => String(v || '').replace(/^\[|\]$/g, '').split(/[,;]/).map((x) => x.trim()).filter(Boolean)

export function parseRoutine(id, text) {
  const t = String(text).replace(/\r\n/g, '\n')
  if (!t.startsWith('---\n')) throw new Error(`${id}.md doesn't start with its settings (---)`)
  const end = t.indexOf('\n---', 4)
  if (end < 0) throw new Error(`${id}.md's settings aren't closed (---)`)
  const f = {}
  for (const raw of t.slice(4, end).split('\n')) {
    const line = raw.split(' #')[0].trim()
    if (!line || line.startsWith('#')) continue
    const i = line.indexOf(':')
    if (i < 0) throw new Error(`${id}.md: “${line}” isn't key: value`)
    f[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"|"$/g, '')
  }
  const flag = (k, d) => {
    const v = f[k] || ''
    if (!v) return d
    if (v === 'true' || v === 'yes') return true
    if (v === 'false' || v === 'no') return false
    throw new Error(`${k}: “${v}” isn't true or false`)
  }
  const r = {
    id,
    name: f.name || id,
    schedule: f.schedule || '',
    profile: f.profile || '',
    model: f.model || '',
    tools: toolsOf(f.tools),
    deliver: list(f.deliver),
    mail_to: list(f.mail_to),
    skip_empty: flag('skip_empty', true),
    enabled: flag('enabled', true),
    prompt: t.slice(end + 4).replace(/^\n/, '').trim(),
  }
  check(r)
  return r
}

function check(r) {
  if (!String(r.name).trim()) throw new Error('a routine needs a name')
  parseSchedule(r.schedule)
  if (!TOOLS.includes(r.tools)) throw new Error(`tools “${r.tools}”: auto or skip`)
  const bad = r.deliver.find((d) => !validKind(d))
  if (bad) throw new Error(`deliver “${bad}” isn't a way it sends (${DELIVER_TO.join(', ')})`)
  const addr = r.mail_to.find((a) => !validAddress(a))
  if (addr) throw new Error(`“${addr}” isn't a mail address`)
  if (r.mail_to.length > 20) throw new Error('mail_to: at most 20 addresses')
  if (!r.prompt.trim()) throw new Error('a routine needs a prompt')
}

/** Claude's prices keep one ratio to a model's input price: cache write 1.25×, cache read 0.1×, output 5×.
 *  So a run's total cost (as Claude Code reports it) splits by kind of token without knowing the model. */
export function costSplit(u) {
  if (!u) return null
  const w = { input: u.input_tokens || 0, cache_write: 1.25 * (u.cache_write_tokens || 0), cache_read: 0.1 * (u.cache_read_tokens || 0), output: 5 * (u.output_tokens || 0) }
  const all = w.input + w.cache_write + w.cache_read + w.output
  const cost = u.cost_usd || 0
  const part = (k) => (all ? (cost * w[k]) / all : 0)
  return { input: part('input'), cache_write: part('cache_write'), cache_read: part('cache_read'), output: part('output') }
}

/** A run's log as steps: `HH:MM:SS  → tool …`, refusals and the end. */
export function steps(log) {
  return String(log || '').split('\n').map((l) => /^(\d\d:\d\d:\d\d)\s+(.*)$/.exec(l)).filter(Boolean)
    .map(([, t, text]) => ({ t, text: text.trim().replace(/\S*\/scripts\/echoctl\b/g, 'echoctl') }))
    .filter((x) => /^(→|✗|Finished|Not allowed|Echo runs)/.test(x.text) || x.text.startsWith('stderr'))
    .slice(0, 60)
}

/** What a run asked Claude Code for, from the record Echo keeps in its folder (`permissions.json`: `{asked, used}`);
 *  '' when there is none (a run before Echo kept it). */
export function askedOf(json) {
  try { const a = JSON.parse(json || 'null'); return a && typeof a.asked === 'string' ? a.asked : '' } catch { return '' }
}

/** A routine's file with only its `enabled:` line changed (added to the frontmatter when missing): switching a
 *  routine on or off rewrites nothing else, so a routine of before keeps its values until the user saves it. */
export function setEnabled(text, on) {
  const t = String(text)
  if (!t.startsWith('---\n')) throw new Error('a routine starts with its frontmatter')
  const end = t.indexOf('\n---', 3)
  if (end < 0) throw new Error('a routine’s frontmatter isn’t closed')
  const head = t.slice(0, end), rest = t.slice(end)
  const line = `enabled: ${on ? 'true' : 'false'}`
  return (/^enabled:.*$/m.test(head) ? head.replace(/^enabled:.*$/m, line) : `${head}\n${line}`) + rest
}

export function renderRoutine(r) {
  const one = (s) => String(s || '').replace(/[\r\n]+/g, ' ')
  return `---\nname: ${one(r.name)}\nschedule: ${one(r.schedule)}\nprofile: ${one(r.profile)}\nmodel: ${one(r.model)}\ntools: ${r.tools}\ndeliver: ${r.deliver.join(', ')}\nmail_to: ${one(r.mail_to.join(', '))}\nskip_empty: ${!!r.skip_empty}\nenabled: ${!!r.enabled}\n---\n${String(r.prompt).trim()}\n`
}

export function apply(ctx) {
  // What it offers other plugins and Claude in Echo (`ctx.expose`, an Echo that has it): its routines, their runs and
  // running one now; on an older Echo these are its own commands, as before.
  // Registered first, so Echo's dry run finds them; each defined further down (`offer`).
  const api = ctx.expose ? ctx.expose('Your scheduled Claude prompts (routines): which there are, their runs, and running one now') : null
  const offered = {}
  const idArg = { id: 'the routine (routines gives the ids)' }
  if (api) {
    api.command('routines', () => offered.routines(), { description: 'The routines: id, name, schedule and whether each is on', reads: true })
    api.command('runs', ({ id: r }) => offered.runs({ id: r }), { description: "A routine's runs, newest first: when, its state, what it sent, its cost", args: idArg, reads: true })
    api.command('run', ({ id: r }, how) => offered.run({ id: r }, how), { description: 'Run a routine now; its answer goes where the routine sends it', args: idArg })
    api.command('create', ({ id, name, schedule, prompt, profile, model, tools, deliver, mail_to, skip_empty } = {}) =>
      offered.create({ id, name, schedule, prompt, profile, model, tools, deliver, mail_to, skip_empty }), {
      description: 'Make a routine (name, schedule, prompt), or change one (its id; what you leave out stays): saved switched off — the user turns it on from Needs you now or Scheduler. Write the prompt with the user first',
      args: {
        name: 'what the user calls it',
        prompt: "what Claude is asked each run, in the user's words",
        profile: 'the AI profile it runs on; the default one when none',
        model: "haiku, sonnet, opus or another model name; the profile's default when none",
        skip_empty: 'true (the default): an answer with nothing worth sending is not sent',
        schedule: 'daily 09:00, weekdays 09:00, mon,thu 09:00, 14:00 (several times), every 2h, every 30m (15 minutes at least), weekdays every 2h 09:00-19:00 (days, an interval of at most 24 hours and the hours it runs in, within one day)',
        id: 'a routine to change (routines gives the ids); none makes a new one',
        tools: 'auto (the default) or skip (every permission check skipped)',
        deliver: 'where its answer goes: any of teams, mail, telegram, today',
        mail_to: 'addresses, when it goes by mail',
      },
    })
  }
  const offer = (name, fn) => { if (api) offered[name] = fn; else ctx.command(name, fn) }
  const running = new Set()

  const readState = () => JSON.parse(ctx.store.read('state.json') || '{}')
  const writeState = (st) => ctx.store.write('state.json', JSON.stringify(st, null, 2))
  const withState = (f) => { const st = readState(); f(st); writeState(st) }

  const all = () => ctx.store.list('routines').filter((n) => n.endsWith('.md')).map((n) => {
    const id = n.slice(0, -3)
    try { return parseRoutine(id, ctx.store.read(`routines/${n}`)) } catch (e) { return { id, error: String(e.message || e) } }
  })
  const get = (id) => {
    if (!validId(id)) throw new Error(`no routine “${id}”`)
    const t = ctx.store.read(`routines/${id}.md`)
    if (t == null) throw new Error(`no routine “${id}”`)
    return parseRoutine(id, t)
  }

  const save = (input) => {
    const r = {
      id: String(input.id || ''), name: String(input.name || '').trim(), schedule: String(input.schedule || '').trim(),
      profile: String(input.profile || '').trim(), model: String(input.model || '').trim(), tools: toolsOf(input.tools),
      deliver: (input.deliver || []).map(String), mail_to: (Array.isArray(input.mail_to) ? input.mail_to : list(input.mail_to)).map(String),
      skip_empty: input.skip_empty !== false, enabled: input.enabled !== false, prompt: String(input.prompt || ''),
    }
    check(r)
    if (!r.id) {
      const base = slug(r.name)
      let id = base, n = 2
      while (ctx.store.read(`routines/${id}.md`) != null) id = `${base}-${n++}`
      r.id = id
    } else if (!validId(r.id)) throw new Error(`no routine “${r.id}”`)
    ctx.store.write(`routines/${r.id}.md`, renderRoutine(r))
    // A new or rescheduled routine starts counting from now: no run for slots already gone.
    withState((st) => {
      const e = (st[r.id] = st[r.id] || {})
      if (e.schedule !== r.schedule) { e.schedule = r.schedule; e.slot = Date.now() }
    })
    return r
  }

  const prune = (id) => {
    const runs = ctx.store.list(`runs/${id}`)
    while (runs.length > KEEP_RUNS) ctx.store.remove(`runs/${id}/${runs.shift()}`)
  }

  /** A run's folder, taken before anything else waits: its start to the second, `-2`, `-3`… when a run of the routine
   *  has that second already — the folder made with its `started.json` (never over one), so two runs of one second
   *  (a scheduled run and Run now, the app and a terminal, a double click on Try) never share a folder. */
  const takeStamp = (id, base) => {
    let names = []
    try { names = ctx.store.list(`runs/${id}`) || [] } catch { /* no runs yet */ }
    for (let k = 1; k < 1000; k++) {
      const s = k === 1 ? base : `${base}-${k}`
      if (names.includes(s)) continue
      try { ctx.store.write(`runs/${id}/${s}/started.json`, JSON.stringify({ at: new Date().toISOString() }), { createNew: true }); return s } catch (e) {
        if (!/there already/.test(String((e && e.message) || e))) throw e
      }
    }
    throw new Error(`no free run folder for ${base}`)
  }
  /** Run a routine now: Claude Code, then its deliveries. The run's record (also kept as its last). */
  const run = async (id, deliver = true, draft = null, given = null) => {
    const r = draft || get(id)
    if (running.has(id)) throw new Error(`“${r.name}” is running already`)
    running.add(id)
    const started = new Date()
    let stamp
    try { stamp = given || takeStamp(id, started.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)) } catch (e) { running.delete(id); throw e }
    const sch = words(parseSchedule(r.schedule))
    const rec = { at: started.toISOString(), run: stamp, trial: !deliver }
    try {
      const empty = r.skip_empty ? ` If there is nothing worth sending this time, answer with exactly ${NOTHING} and nothing else.` : ''
      const prompt = `This is “${r.name}”, a routine the user wrote, run on its schedule (${sch}). Your final answer is sent to the user as a message (Markdown, short, the useful part first).${empty}\n\n${r.prompt}`
      const out = await ctx.claude.run({ title: r.name, prompt, profile: r.profile, model: r.model, tools: r.tools, dir: `runs/${id}/${stamp}` })
      rec.model = out.model || ''
      rec.usage = out.usage || null
      const answer = String(out.answer || '').trim()
      if (!answer || (r.skip_empty && answer.replace(/[*`.]/g, '').toUpperCase() === NOTHING)) {
        rec.state = 'empty'
        rec.message = 'Nothing worth sending this time'
      } else if (!deliver || !r.deliver.length) {
        rec.state = 'done'
        rec.message = answer.slice(0, 300)
      } else {
        const sent = [], failed = []
        for (const k of r.deliver) {
          try {
            // Today keeps one card per `about`: the routine's own name, so two routines at the same hour don't replace each other.
            await ctx.deliver.send(k, { title: r.name, markdown: answer, about: k === 'today' ? `Routine · ${r.name}` : `Routine · ${sch}`, ai: out.model, mail_to: k === 'mail' ? r.mail_to : [] })
            sent.push(k)
          } catch (e) { failed.push(`${k}: ${e.message || e}`) }
        }
        rec.sent = sent
        rec.state = failed.length ? 'failed' : 'done'
        rec.message = failed.length ? `Not sent — ${failed.join('; ')}` : answer.slice(0, 300)
      }
    } catch (e) {
      rec.state = 'failed'
      rec.message = String(e.message || e)
    } finally {
      running.delete(id)
    }
    rec.finished_at = new Date().toISOString()
    ctx.store.write(`runs/${id}/${stamp}/result.json`, JSON.stringify(rec, null, 2))
    prune(id)
    if (draft || !deliver) return rec
    withState((st) => { (st[id] = st[id] || {}).last = rec })
    if (rec.state === 'failed') {
      ctx.inbox.set(`routine-${id}`, { title: `Routine failed: ${r.name}`, why: rec.message, go: 'settings/plugins', actions: [{ label: 'Run again', command: 'run', args: { id }, primary: true }] })
      ctx.notify('Routine failed', `${r.name}: ${rec.message}`)
    } else ctx.inbox.clear(`routine-${id}`)
    return rec
  }

  // The schedule: every 30 s, each routine whose slot has come runs; missed slots run once.
  ctx.every(30, () => {
    const now = Date.now()
    const st = readState()
    for (const r of all()) {
      if (r.error || !r.enabled || running.has(r.id)) continue
      const e = st[r.id]
      if (!e || e.slot == null || e.schedule !== r.schedule) {
        withState((s) => { s[r.id] = { ...(s[r.id] || {}), schedule: r.schedule, slot: now } })
        continue
      }
      const sch = parseSchedule(r.schedule)
      let slot = nextAfter(sch, e.slot)
      if (slot > now) continue
      for (let n = nextAfter(sch, slot); n <= now; n = nextAfter(sch, n)) slot = n
      withState((s) => { s[r.id].slot = slot })
      run(r.id).catch((err) => ctx.log('run', r.id, err.message || err))
    }
  })

  /** A routine's runs, newest first (each its result.json). */
  const runsOf = (id) => ctx.store.list(`runs/${id}`).reverse().map((stamp) => {
    try { return JSON.parse(ctx.store.read(`runs/${id}/${stamp}/result.json`) || 'null') } catch { return null }
  }).filter(Boolean)

  const DAY = 86400000
  const within = (rec, days) => Date.now() - new Date(rec.at).getTime() < days * DAY
  const sum = (recs, f) => recs.reduce((a, r) => a + (f(r) || 0), 0)

  ctx.command('view', () => {
    const st = readState()
    const month = []
    const routines = all().map((r) => {
      if (r.error) return r
      const runs = runsOf(r.id).filter((x) => !x.trial)
      const recent = runs.filter((x) => within(x, 30))
      month.push(...recent)
      return { ...r, runs: runs.slice(0, 20).map((x) => ({ at: x.at, run: x.run, state: x.state, sent: x.sent || [], cost: x.usage ? x.usage.cost_usd : null, duration_ms: x.usage ? x.usage.duration_ms : null, message: x.message })),
        month: { runs: recent.length, cost: sum(recent, (x) => x.usage && x.usage.cost_usd) } }
    })
    const tokens = (x) => x.usage ? x.usage.input_tokens + x.usage.cache_read_tokens + x.usage.cache_write_tokens + x.usage.output_tokens : 0
    const totals = { runs: month.length, failed: month.filter((x) => x.state === 'failed').length, tokens: sum(month, tokens),
      cached: sum(month, (x) => x.usage && x.usage.cache_read_tokens), cost: sum(month, (x) => x.usage && x.usage.cost_usd) }
    return {
      totals,
      routines: routines.map((r) => {
        if (r.error) return r
        let when = '', next = null
        try {
          const sch = parseSchedule(r.schedule)
          when = words(sch)
          if (r.enabled) next = new Date(Math.max(nextAfter(sch, (st[r.id] && st[r.id].slot) || Date.now()), Date.now())).toISOString()
        } catch { /* shown as it is */ }
        return { ...r, when, next, last: (st[r.id] && st[r.id].last) || null, running: running.has(r.id) }
      }),
      templates: templates(),
      profiles: ctx.profiles(),
      deliver: (() => { const d = ctx.deliver.status() || {}; return { ...d, provided: (d.provided || []).filter((p) => DELIVER_TO.includes(p.kind)) } })(),
    }
  })
  /** The routines the plugin ships as starting points (`templates/*.md` in its package). */
  const templates = () => ctx.package.list('templates').filter((n) => n.endsWith('.md')).map((n) => {
    const text = ctx.package.read(`templates/${n}`) || ''
    try {
      const r = parseRoutine(n.slice(0, -3), text)
      const d = /\ndescription:\s*(.*)/.exec(text)
      const o = /\norder:\s*(\d+)/.exec(text)
      return { ...r, id: '', template: n.slice(0, -3), description: d ? d[1].trim() : '', order: o ? +o[1] : 99 }
    } catch { return null }
  }).filter(Boolean).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  ctx.command('templates', () => templates())

  offer('routines', () => all().map((r) => (r.error ? { id: r.id, error: r.error } : { id: r.id, name: r.name, schedule: r.schedule, enabled: r.enabled })))
  offer('runs', ({ id }) => { if (!validId(id)) throw new Error(`no routine “${id}”`); return runsOf(id) })
  ctx.command('run_detail', ({ id, run: stamp }) => {
    if (!(id === '_draft' || validId(id)) || !/^[0-9-]+$/.test(String(stamp))) throw new Error('no such run')
    const dir = `runs/${id}/${stamp}`
    const rec = JSON.parse(ctx.store.read(`${dir}/result.json`) || 'null')
    const answer = ctx.store.read(`${dir}/answer.md`) || ''
    return {
      record: rec, running: !rec,
      answer, answer_html: answer ? ctx.markdown(answer) : '', words: answer.split(/\s+/).filter(Boolean).length,
      prompt: ctx.store.read(`${dir}/prompt.md`) || '', steps: steps(ctx.store.read(`${dir}/log.txt`)),
      asked: askedOf(ctx.store.read(`${dir}/permissions.json`)),
      split: rec && rec.usage ? costSplit(rec.usage) : null,
    }
  })
  // Try it: run what the editor holds now (saved or not), never sending; the answer comes back by its run.
  ctx.command('try', ({ routine }) => {
    const r = { ...routine, deliver: [], mail_to: [] }
    if (!r.name) r.name = 'Draft'
    if (!r.schedule) r.schedule = 'daily 09:00'
    r.tools = toolsOf(r.tools)
    if (!TOOLS.includes(r.tools)) throw new Error(`tools “${r.tools}”: auto or skip`)
    if (!String(r.prompt || '').trim()) throw new Error('write what Claude should do first')
    const draft = { ...r, id: '_draft', skip_empty: false }
    const stamp = takeStamp('_draft', new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15))
    running.delete('_draft')
    run('_draft', false, draft, stamp).catch((e) => ctx.log('try', e.message || e))
    return { id: '_draft', run: stamp }
  })

  // A routine Claude made or changed, until the user turns it on: `made/<id>.json` ({seen}, what the item showed) and an
  // item in Needs you now. Neither Claude's `run` nor a Turn on for another version of it starts it.
  const madeOf = (id) => { const t = ctx.store.read(`made/${id}.json`); return t == null ? null : JSON.parse(t) }
  const accepted = (id) => { ctx.store.remove(`made/${id}.json`); ctx.inbox.clear(`made-${id}`) }
  ctx.command('save', (a) => { const r = save(a.routine || a); if (r.enabled) accepted(r.id); return r })
  // Claude's: saved off whatever it asked — only the user starts a routine Claude made or changed. Offered as `create`;
  // the section's own is `save`, above. A change keeps what it leaves out.
  const drafted = (input) => {
    const given = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined))
    const before = given.id ? get(given.id) : {}
    if (typeof given.deliver === 'string') given.deliver = list(given.deliver)
    if (given.skip_empty !== undefined) given.skip_empty = !(given.skip_empty === false || given.skip_empty === 'false')
    const r = save({ ...before, ...given, enabled: false })
    const seen = digest(ctx.store.read(`routines/${r.id}.md`))
    ctx.store.write(`made/${r.id}.json`, JSON.stringify({ seen }))
    const to = r.deliver.length ? `to ${r.deliver.join(', ')}${r.mail_to.length ? ` (${r.mail_to.slice(0, 2).join(', ')}${r.mail_to.length > 2 ? ` +${r.mail_to.length - 2}` : ''})` : ''}` : 'sent nowhere'
    const prompt = r.prompt.replace(/\s+/g, ' ').trim()
    ctx.inbox.set(`made-${r.id}`, {
      title: `Claude ${before.id ? 'changed' : 'made'} a routine, off until you turn it on: “${r.name.slice(0, 50)}”`,
      why: `${r.schedule} · ${r.tools === 'skip' ? 'every permission check skipped' : 'auto'} · “${prompt.length > 70 ? `${prompt.slice(0, 70)}…` : prompt}” · ${r.profile || 'default profile'}${r.model ? `, ${r.model}` : ''} · ${to}`,
      go: 'settings/plugins',
      actions: [{ label: 'Turn on', command: 'enable', args: { id: r.id, on: true, seen }, primary: true }, { label: 'Delete', command: 'remove', args: { id: r.id } }],
    })
    return { id: r.id, name: r.name, schedule: r.schedule, enabled: false, note: 'Saved switched off: the user turns it on from Needs you now or Settings → From plugins → Scheduler' }
  }
  if (api) offered.create = drafted
  ctx.command('remove', ({ id }) => {
    get(id)
    ctx.store.remove(`routines/${id}.md`)
    ctx.store.remove(`runs/${id}`)
    withState((st) => { delete st[id] })
    ctx.inbox.clear(`routine-${id}`)
    accepted(id)
    return true
  })
  ctx.command('enable', ({ id, on, seen }) => {
    get(id)
    const m = madeOf(id)
    if (on !== false && m && seen !== undefined && seen !== m.seen) throw new Error(`“${id}” was changed again since — read it again in Needs you now`)
    const text = setEnabled(ctx.store.read(`routines/${id}.md`), on !== false)
    const r = parseRoutine(id, text)
    ctx.store.write(`routines/${id}.md`, text)
    if (r.enabled) accepted(id)
    return r
  })
  // Started, not waited for (a run takes minutes); `run_wait` waits (the CLI).
  // Asked by Claude or another plugin (`from`), not one Claude made or changed; the section's Run now runs it.
  offer('run', ({ id }, how) => {
    const r = get(id)
    if (how && how.from && madeOf(id)) throw new Error(`Claude made or changed “${r.name}”: it runs once the user turns it on`)
    run(id).catch((e) => ctx.log('run', id, e.message || e))
    return { started: true }
  })
  ctx.command('run_wait', ({ id, deliver }) => run(id, deliver !== false))
}
