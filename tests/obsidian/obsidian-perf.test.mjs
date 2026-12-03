// Startup performance & QuickJS turn-budget checks for Knowledge (`obsidian` 1.3):
//   1. `index(v)` / `build(v)` reuses the held in-memory index when `rev` and files match after >2,100 ms (`0`
//      redundant `derive()` or `readMany()` calls), and skips `save()` on warm boot when `stored.rev === nextRev`.
//   2. Cold vault indexing chunks `ctx.fs.readMany` into batches of `<= 40` files so QuickJS turns stay well under 5 s.
//   3. Opening `createKnowledge` on `home` with `lastVaultStored()` set issues `kn?id=<vault>` directly (never bare
//      `kn` followed by `kn?id=`) and calls `home` once without duplicate `health` or `ingest_queue` commands, while
//      hydrating Health and Ingest badge counts from `home`.
//   4. `own.sources` (`ingest_queue`) walks `raw_inbox/` once (reusing `q` for `offerN`), and startup `catchUp` waits
//      on an 8 s timer (cleared on unload) while explicit `catch_up` stays immediate.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as nfs from 'node:fs'
import * as npath from 'node:path'
import * as os from 'node:os'
import { fileURLToPath } from 'node:url'
import { apply, mask08, scanPage } from '../../plugins/obsidian/main.js'
import { createKnowledge } from '../../plugins/obsidian/view.js'
import { fakeCtx } from '../helpers/fake-ctx.mjs'

const PKG = fileURLToPath(new URL('../../plugins/obsidian', import.meta.url))

const tmp = () => nfs.realpathSync(nfs.mkdtempSync(npath.join(os.tmpdir(), 'kn-perf-')))
const write = (root, rel, text) => {
  const p = npath.join(root, rel)
  nfs.mkdirSync(npath.dirname(p), { recursive: true })
  nfs.writeFileSync(p, text)
}

function makeTwin(root, id = 'my-twin', name = 'My Twin') {
  write(root, 'knowledge/CATALOG.md', '# Knowledge Catalog\n\n## Notes\n\n| File | Description | Date Added |\n|------|-------------|------------|\n| [plan.md](notes/plan.md) | Notes plan | 2026-01-01 |\n')
  write(root, 'knowledge/TAG_TAXONOMY.md', '# Tags\n\n```\nmeeting, topic\n```\n')
  // Two equal-length paths with the same stem (`notes/plan.md` and `topic/plan.md`) so `derive()` invokes
  // `localeCompare` every time `derive()` runs.
  write(root, 'knowledge/notes/plan.md', '---\ntitle: Notes plan\ntags: [meeting, unlisted]\n---\n# Notes plan\n\nSee [[topic/plan]] and [Cat](../CATALOG.md).\n')
  write(root, 'knowledge/topic/plan.md', '---\ntitle: Topic plan\ntags: [topic]\n---\n# Topic plan\n\nBack to [[notes/plan]].\n')
  write(root, 'knowledge/assets/diagram.png', 'png')
  write(root, 'raw_inbox/new-note.md', '# Fresh inbox note\n')
  return {
    schema: 1, id, name, root, state: 'ready', confirmed: true,
    added_at: '2026-11-01T09:00:00.000Z', commit: false, structure: 'confirmed',
    detected: { pages: 'knowledge', index: 'knowledge/CATALOG.md', notes: 'knowledge/notes', sources: 'raw_inbox', taxonomies: ['knowledge/TAG_TAXONOMY.md'], obsidian: null, skills: [] },
  }
}

test('index(v): after >2,100 ms with unchanged files, tree and graph reuse held index without derive() or readMany(); warm boot skips save()', async () => {
  const root = tmp()
  const rec = makeTwin(root)
  const ctx = fakeCtx({
    id: 'obsidian', terminal: true, folders: [root], disk: true, markdown: true,
    store: { 'vaults.json': JSON.stringify([rec]) },
    echo: { clients: [], threads: [] },
    profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
  })
  let readManyCalls = 0
  const readMany0 = ctx.fs.readMany
  ctx.fs.readMany = async (...args) => { readManyCalls++; return readMany0(...args) }
  let indexWrites = 0
  const write0 = ctx.store.write
  ctx.store.write = (path, text, opts) => {
    if (path.startsWith('vaults/my-twin/index')) indexWrites++
    return write0(path, text, opts)
  }

  let localeCalls = 0
  const locale0 = String.prototype.localeCompare
  const now0 = Date.now
  let clock = now0()
  String.prototype.localeCompare = function (...args) { localeCalls++; return locale0.apply(this, args) }
  Date.now = () => clock
  try {
    apply(ctx)
    const t1 = await ctx.run('tree', { id: 'my-twin' })
    assert.equal(t1.pages.length, 4)
    assert.ok(readManyCalls >= 1, 'cold build reads pages')
    assert.ok(localeCalls >= 1, 'cold build runs derive()')
    assert.ok(indexWrites >= 2, 'cold build saves index head and chunk')

    // Advance past the 2,000 ms window with zero disk changes.
    clock += 5000
    readManyCalls = 0
    localeCalls = 0
    indexWrites = 0

    const t2 = await ctx.run('tree', { id: 'my-twin' })
    const g2 = await ctx.run('graph', { id: 'my-twin', mode: 'links' })
    assert.equal(t2.rev, t1.rev)
    assert.ok(g2.edges.length >= 2)
    assert.equal(readManyCalls, 0, 'unchanged vault does not call readMany after >2,100 ms')
    assert.equal(localeCalls, 0, 'unchanged vault does not re-run derive() after >2,100 ms')
    assert.equal(indexWrites, 0, 'unchanged vault does not re-save index')

    // Warm boot in a fresh plugin instance sharing the persisted store: loads stored records without re-saving.
    const ctx2 = fakeCtx({
      id: 'obsidian', terminal: true, folders: [root], disk: true, markdown: true,
      store: { ...ctx.files },
      echo: { clients: [], threads: [] },
      profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
    })
    let warmReads = 0, warmSaves = 0
    const rm2 = ctx2.fs.readMany
    ctx2.fs.readMany = async (...args) => { warmReads++; return rm2(...args) }
    const wr2 = ctx2.store.write
    ctx2.store.write = (path, text, opts) => {
      if (path.startsWith('vaults/my-twin/index')) warmSaves++
      return wr2(path, text, opts)
    }
    apply(ctx2)
    const t3 = await ctx2.run('tree', { id: 'my-twin' })
    assert.equal(t3.rev, t1.rev)
    assert.equal(warmReads, 0, 'warm boot reads 0 unchanged files via readMany')
    assert.equal(warmSaves, 0, 'warm boot skips save() when stored.rev === nextRev')

    // Changing one page invalidates `held` incrementally: only that 1 page is read via `readMany`.
    clock += 5000
    const edited = '---\ntitle: Notes plan v2\ntags: [meeting]\n---\n# Notes plan v2\n\nSee [[topic/plan]].\n'
    write(root, 'knowledge/notes/plan.md', edited)
    const future = Math.floor(clock / 1000) + 10
    nfs.utimesSync(npath.join(root, 'knowledge/notes/plan.md'), future, future)
    const readBatches = []
    ctx.fs.readMany = async (r, paths, max) => { readBatches.push(paths); return readMany0(r, paths, max) }
    const t4 = await ctx.run('tree', { id: 'my-twin' })
    assert.notEqual(t4.rev, t1.rev)
    assert.deepEqual(readBatches, [['knowledge/notes/plan.md']])
  } finally {
    String.prototype.localeCompare = locale0
    Date.now = now0
  }
})

test('build(v): a 120-page cold vault chunks ctx.fs.readMany into batches of <= 40 files', async () => {
  const root = tmp()
  for (let i = 0; i < 120; i++) {
    const id = String(i).padStart(3, '0')
    write(root, `knowledge/notes/page-${id}.md`, `---\ntitle: Page ${id}\ntags: [note]\n---\n# Page ${id}\n\nLinks [[page-${String((i + 1) % 120).padStart(3, '0')}]] and \`inline\`.\n`)
  }
  const rec = {
    schema: 1, id: 'big', name: 'Big Vault', root, state: 'ready', confirmed: true,
    added_at: '2026-11-01T09:00:00.000Z', commit: false, structure: 'confirmed',
    detected: { pages: 'knowledge', index: null, notes: 'knowledge/notes', sources: 'raw_inbox', taxonomies: [], obsidian: null, skills: [] },
  }
  const ctx = fakeCtx({
    id: 'obsidian', terminal: true, folders: [root], disk: true, markdown: true,
    store: { 'vaults.json': JSON.stringify([rec]) },
    echo: { clients: [], threads: [] },
    profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
  })
  const batches = []
  const readMany0 = ctx.fs.readMany
  ctx.fs.readMany = async (r, paths, max) => {
    batches.push(paths.length)
    return readMany0(r, paths, max)
  }
  apply(ctx)
  const tree = await ctx.run('tree', { id: 'big' })
  assert.equal(tree.pages.length, 120)
  assert.equal(batches.reduce((a, b) => a + b, 0), 120)
  assert.ok(batches.length >= 3, `expected >= 3 readMany batches for 120 files, got [${batches.join(', ')}]`)
  for (const n of batches) assert.ok(n <= 40, `batch size ${n} exceeds 40-file QuickJS turn cap`)
})

test('createKnowledge on home: reads lastVaultStored() upfront for kn?id=<vault> and skips duplicate health / ingest_queue calls', async () => {
  const rootA = tmp(), rootB = tmp()
  const recA = makeTwin(rootA, 'alpha', 'Alpha')
  const recB = makeTwin(rootB, 'my-twin', 'My Twin')
  const ledger = {
    baseline: '2026-11-01T00:00:00.000Z',
    sources: { 'raw_inbox/new-note.md': { state: 'waiting', run: 'run-1', added: '2026-11-02T00:00:00.000Z' } },
    queued: {},
    runs: [{ id: 'run-1', state: 'review', at: '2026-11-02T00:00:00.000Z', sources: ['raw_inbox/new-note.md'], changes: 2 }],
    keys: 'stamp',
  }
  const review = {
    found: [{ path: 'knowledge/notes/a.md' }, { path: 'knowledge/notes/b.md' }],
    answers: {},
  }
  const host = fakeCtx({
    id: 'obsidian', terminal: true, folders: [rootA, rootB], disk: true, markdown: true,
    store: {
      'vaults.json': JSON.stringify([recA, recB]),
      'vaults/my-twin/ingest.json': JSON.stringify(ledger),
      'vaults/my-twin/ingest/run-1/review.json': JSON.stringify(review),
    },
    echo: { clients: [], threads: [] },
    profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
  })
  apply(host)

  const prevStorage = globalThis.localStorage
  const kvStore = new Map([['obsidian.kn.vault', 'my-twin']])
  globalThis.localStorage = {
    getItem: (k) => (kvStore.has(k) ? kvStore.get(k) : null),
    setItem: (k, v) => { kvStore.set(k, String(v)) },
    removeItem: (k) => { kvStore.delete(k) },
  }

  const ipcCalls = []
  const unloads = []
  let html = ''
  let kv = null
  const clientCtx = {
    ui: {
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      patch: () => {},
      notice: () => {},
    },
    where: () => ({ view: 'obsidian:knowledge', recall: false }),
    onUnload: (fn) => { unloads.push(fn) },
    listen: () => {},
    listenWindow: () => {},
    go: () => {},
    render: () => { if (kv) html = kv.view() },
    call: async (cmd, args) => {
      ipcCalls.push([cmd, args])
      return host.run(cmd, args)
    },
  }

  try {
    kv = await createKnowledge(clientCtx, { render: () => { html = kv.view() } })
    html = kv.view()
    for (let i = 0; i < 20 && !html.includes('What\'s new'); i++) await new Promise((r) => setTimeout(r, 10))

    assert.match(html, /What's new/)
    assert.deepEqual(
      ipcCalls,
      [
        ['kn', { id: 'my-twin' }],
        ['home', { id: 'my-twin' }],
      ],
      `expected single-roundtrip kn?id=my-twin + home, got: ${JSON.stringify(ipcCalls)}`
    )
    // Both Health (`needs`: 1 unknown tag `#unlisted`) and Ingest (`waiting`: 2 undecided review items) badges are
    // hydrated directly from `home` without calling `health` or `ingest_queue`.
    assert.equal(kv.badge(), 3)
    assert.match(html, /Ingest, 2 to review/)
    assert.match(html, /Health, 1 needs you/)
  } finally {
    for (const fn of unloads) fn()
    globalThis.localStorage = prevStorage
  }
})

test('own.sources walks raw_inbox once for offerN, and startup catchUp waits 8s (cleared on unload) while catch_up stays immediate', async () => {
  const root = tmp()
  const rec = makeTwin(root)
  let inboxWalks = 0
  let callReads = 0
  const unloads = []
  const ctx = fakeCtx({
    id: 'obsidian', terminal: false, folders: [root], disk: true, markdown: true, pkg: PKG,
    store: { 'vaults.json': JSON.stringify([rec]), 'seen.json': JSON.stringify({ since: '2026-11-01' }) },
    echo: {
      clients: [],
      threads: [],
      calls: () => { callReads++; return [] },
      sources: () => [],
      people: () => [],
    },
    profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
  })
  ctx.onUnload = (fn) => { unloads.push(fn) }
  const walk0 = ctx.fs.walk
  ctx.fs.walk = async (r, opts = {}) => {
    if (opts.path === 'raw_inbox') inboxWalks++
    return walk0(r, opts)
  }

  try {
    apply(ctx)
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(callReads, 0, 'startup catchUp is deferred by 8s, not run immediately on apply(ctx)')

    const q = await ctx.run('ingest_queue', { id: 'my-twin' })
    assert.deepEqual(q.offer, { count: 1, folder: 'raw_inbox' })
    assert.equal(inboxWalks, 1, 'own.sources reuses queueOf result instead of walking raw_inbox twice')

    const cu = await ctx.run('catch_up', {})
    assert.equal(cu.ok, true)
    assert.equal(callReads, 1, 'explicit catch_up command runs immediately')
  } finally {
    for (const fn of unloads) fn()
  }
})

test('QuickJS charCodeAt fast-paths in mask08, mdLinks08, blankCode, and scanPage preserve exact link/tag/heading semantics', () => {
  const plain = 'Plain paragraph with [[Alpha]] and [Beta](beta.md "Beta title") and #topic/ai\n'
  assert.equal(mask08(plain), plain, 'fast return when body has no fences, spans, or backticks')

  const strayTick = 'A lone ` backtick keeps [[Gamma]] visible.\n'
  const sp1 = scanPage('notes/a.md', strayTick, strayTick.length, 1, { full: true })
  assert.deepEqual(sp1.links.map((l) => l.target), ['Gamma'])

  const multiTick = 'Double `` `[[Hidden]]` `` masks code while [[Delta]] stays visible.\n'
  const spMulti = scanPage('notes/c.md', multiTick, multiTick.length, 1, { full: true })
  assert.deepEqual(spMulti.links.map((l) => l.target), ['Delta'])

  // Unicode non-breaking space (\u00a0) stops bare Markdown link target, while angle brackets allow spaces.
  const mdUnicode = '[bad](a\u00a0b.md) [ok](<a b.md> \'Title\') ![pic](img.png)\n'
  const sp2 = scanPage('notes/b.md', mdUnicode, mdUnicode.length, 1, { full: true })
  assert.deepEqual(
    sp2.links.map((l) => [l.target, l.embed, l.text]),
    [['<a b.md>', false, 'ok'], ['img.png', true, 'pic']]
  )
})

test('settingsVaults() outside Knowledge (where().view === "settings") does not hijack navigation via go() or load home', async () => {
  const root = tmp()
  const rec = makeTwin(root, 'my-twin', 'My Twin')
  const host = fakeCtx({
    id: 'obsidian', terminal: true, folders: [root], disk: true, markdown: true,
    store: { 'vaults.json': JSON.stringify([rec]) },
    echo: { clients: [], threads: [] },
    profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
  })
  apply(host)

  const prevStorage = globalThis.localStorage
  const kvStore = new Map([['obsidian.kn.vault', 'my-twin']])
  globalThis.localStorage = {
    getItem: (k) => (kvStore.has(k) ? kvStore.get(k) : null),
    setItem: (k, v) => { kvStore.set(k, String(v)) },
    removeItem: (k) => { kvStore.delete(k) },
  }

  const ipcCalls = []
  const goCalls = []
  const unloads = []
  let currentView = 'settings'
  let kv = null
  let settingsHtml = ''
  const clientCtx = {
    ui: {
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      patch: () => {},
      notice: () => {},
    },
    where: () => ({ view: currentView, recall: false }),
    onUnload: (fn) => { unloads.push(fn) },
    listen: () => {},
    listenWindow: () => {},
    go: (hash, opts) => { goCalls.push([hash, opts]) },
    render: () => { if (kv && currentView === 'settings') settingsHtml = kv.settingsVaults() },
    call: async (cmd, args) => {
      ipcCalls.push([cmd, args])
      return host.run(cmd, args)
    },
  }

  try {
    kv = await createKnowledge(clientCtx, { render: () => { if (currentView === 'settings') settingsHtml = kv.settingsVaults() } })
    settingsHtml = kv.settingsVaults()
    await new Promise((r) => setTimeout(r, 30))

    assert.match(settingsHtml, /My Twin/)
    assert.deepEqual(goCalls, [], 'settingsVaults() must never call go() while outside Knowledge')
    assert.deepEqual(ipcCalls, [['kn', { id: 'my-twin' }]], 'only kn?id=my-twin is fetched in Settings, never home')
    assert.equal(kv.vault(), null, 'vault stays unselected until Knowledge is opened')

    // Opening Knowledge afterwards reuses `s.gitFor === "my-twin"` without a second `kn` call.
    currentView = 'obsidian:knowledge'
    let knHtml = kv.view()
    for (let i = 0; i < 20 && !knHtml.includes('What\'s new'); i++) {
      await new Promise((r) => setTimeout(r, 10))
      knHtml = kv.view()
    }
    assert.match(knHtml, /What's new/)
    assert.deepEqual(ipcCalls, [['kn', { id: 'my-twin' }], ['home', { id: 'my-twin' }]])
  } finally {
    for (const fn of unloads) fn()
    globalThis.localStorage = prevStorage
  }
})

test('tick() after switching from home to settings refreshes Health badge on rev change and Ingest badge on 30s poll', async () => {
  const root = tmp()
  const rec = makeTwin(root, 'my-twin', 'My Twin')
  const ledger = {
    baseline: '2026-11-01T00:00:00.000Z',
    sources: {},
    queued: {},
    runs: [],
    keys: 'stamp',
  }
  const host = fakeCtx({
    id: 'obsidian', terminal: true, folders: [root], disk: true, markdown: true, pkg: PKG,
    store: {
      'vaults.json': JSON.stringify([rec]),
      'vaults/my-twin/ingest.json': JSON.stringify(ledger),
    },
    echo: { clients: [], threads: [] },
    profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
  })
  apply(host)

  const prevStorage = globalThis.localStorage
  const kvStore = new Map([['obsidian.kn.vault', 'my-twin']])
  globalThis.localStorage = {
    getItem: (k) => (kvStore.has(k) ? kvStore.get(k) : null),
    setItem: (k, v) => { kvStore.set(k, String(v)) },
    removeItem: (k) => { kvStore.delete(k) },
  }

  const unloads = []
  let kv = null
  let html = ''
  const clientCtx = {
    ui: {
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      patch: () => {},
      notice: () => {},
    },
    where: () => ({ view: 'obsidian:knowledge', recall: false }),
    onUnload: (fn) => { unloads.push(fn) },
    listen: () => {},
    listenWindow: () => {},
    go: () => {},
    render: () => { if (kv) html = kv.view() },
    call: (cmd, args) => host.run(cmd, args),
  }

  try {
    kv = await createKnowledge(clientCtx, { render: () => { html = kv.view() } })
    html = kv.view()
    for (let i = 0; i < 20 && !html.includes('What\'s new'); i++) await new Promise((r) => setTimeout(r, 10))
    assert.equal(kv.badge(), 1, 'initial Health needs=1 (#unlisted), Ingest waiting=0')

    // Navigate from Home to Settings: s.hl.data and s.ing.data are still null.
    kv.route({ vault: 'my-twin', tab: 'settings', path: '' })
    await kv.loadVault()
    html = kv.view()
    assert.equal(kv.badge(), 1)

    // 1. Modify disk to fix the unknown tag (#unlisted -> #meeting) so rev changes while on Settings.
    const fixedNote = '---\ntitle: Notes plan\ntags: [meeting]\n---\n# Notes plan\n\nSee [[topic/plan]] and [Cat](../CATALOG.md).\n'
    write(root, 'knowledge/notes/plan.md', fixedNote)
    const future = Math.floor(Date.now() / 1000) + 20
    nfs.utimesSync(npath.join(root, 'knowledge/notes/plan.md'), future, future)
    // Wait >2s on host index cache or advance Date.now so host sees new file rev on rebuild.
    const now0 = Date.now
    Date.now = () => now0() + 5000
    try {
      await kv.tick()
    } finally {
      Date.now = now0
    }
    assert.equal(kv.badge(), 0, 'tick() on Settings refreshes Health badge when disk rev changes')

    // 2. Simulate a CLI/background ingest review arriving in store; on the 15th tick (30s poll), Ingest badge updates.
    host.files['vaults/my-twin/ingest.json'] = JSON.stringify({
      ...ledger,
      sources: { 'raw_inbox/new-note.md': { state: 'waiting', run: 'run-cli', added: '2026-11-02T00:00:00.000Z' } },
      runs: [{ id: 'run-cli', state: 'review', at: '2026-11-02T00:00:00.000Z', sources: ['raw_inbox/new-note.md'], changes: 2 }],
    })
    host.files['vaults/my-twin/ingest/run-cli/review.json'] = JSON.stringify({
      found: [{ path: 'knowledge/notes/a.md' }, { path: 'knowledge/notes/b.md' }],
      answers: {},
    })
    for (let i = 0; i < 14; i++) await kv.tick()
    assert.equal(kv.badge(), 2, '30s tick() on Settings refreshes Ingest waiting badge even when opened via Home')

    // 3. Switch back to Home after `s.ing.data` (waiting=2) and `s.hl.data` (needs=0) were populated on Settings;
    // when a new Health finding (#unlisted2, needs=1) and another review item (waiting=3) arrive, `loadHome()` and
    // 30s `tick()` on Home must supersede stale `s.hl.data` and `s.ing.data` instead of freezing badges.
    write(root, 'knowledge/notes/plan.md', '---\ntitle: Notes plan\ntags: [meeting, unlisted2]\n---\n# Notes plan\n\nSee [[topic/plan]] and [Cat](../CATALOG.md).\n')
    const later = Math.floor(Date.now() / 1000) + 40
    nfs.utimesSync(npath.join(root, 'knowledge/notes/plan.md'), later, later)
    const now1 = Date.now
    Date.now = () => now1() + 10000
    try {
      kv.route({ vault: 'my-twin', tab: 'home', path: '' })
      await kv.loadVault()
    } finally {
      Date.now = now1
    }
    html = kv.view()
    assert.equal(kv.badge(), 3, 'loadHome() supersedes stale s.hl.data (needs=0 -> 1) plus waiting=2')
    assert.match(html, /Health, 1 needs you/)

    host.files['vaults/my-twin/ingest/run-cli/review.json'] = JSON.stringify({
      found: [{ path: 'knowledge/notes/a.md' }, { path: 'knowledge/notes/b.md' }, { path: 'knowledge/notes/c.md' }],
      answers: {},
    })
    const now2 = Date.now
    Date.now = () => now2() + 15000
    try {
      for (let i = 0; i < 15; i++) await kv.tick()
    } finally {
      Date.now = now2
    }
    assert.equal(kv.badge(), 4, '30s tick() on Home updates Ingest waiting badge (2 -> 3, plus needs=1) after s.ing.data was populated earlier')
    assert.match(html, /Ingest, 3 to review/)
  } finally {
    for (const fn of unloads) fn()
    globalThis.localStorage = prevStorage
  }
})

test('explicit catch_up within the first 8s stamps pre-#772 ledgers before running catchUp()', async () => {
  const root = tmp()
  const rec = makeTwin(root)
  const unloads = []
  let ledgerKeysDuringCatchUp = null
  const ctx = fakeCtx({
    id: 'obsidian', terminal: false, folders: [root], disk: true, markdown: true, pkg: PKG,
    store: {
      'vaults.json': JSON.stringify([rec]),
      'seen.json': JSON.stringify({ since: '2026-11-01' }),
      // Legacy pre-#772 ledger without `"keys": "stamp"`:
      'vaults/my-twin/ingest.json': JSON.stringify({ baseline: '2026-11-01T00:00:00.000Z', sources: {}, queued: {}, runs: [] }),
    },
    echo: {
      clients: [],
      threads: [],
      calls: (arg) => {
        if (arg && arg.since) {
          ledgerKeysDuringCatchUp = JSON.parse(ctx.files['vaults/my-twin/ingest.json']).keys || null
        }
        return []
      },
      sources: () => [],
      people: () => [],
    },
    profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
  })
  ctx.onUnload = (fn) => { unloads.push(fn) }

  try {
    apply(ctx)
    const res = await ctx.run('catch_up', {})
    assert.equal(res.ok, true)
    assert.equal(ledgerKeysDuringCatchUp, 'stamp', 'stampLedgers() completed before catchUp() read calls')
    assert.equal(JSON.parse(ctx.files['vaults/my-twin/ingest.json']).keys, 'stamp')
  } finally {
    for (const fn of unloads) fn()
  }
})

test('in-flight loadHome() resolving after navigating to health does not wipe s.hl.data or override newer loadHealth(), and openAdd sheet keeps s.ing.data on Home refresh', async () => {
  const root = tmp()
  const rec = makeTwin(root, 'my-twin', 'My Twin')
  const ledger = {
    baseline: '2026-11-01T00:00:00.000Z',
    sources: { 'raw_inbox/new-note.md': { state: 'new', added: '2026-11-02T00:00:00.000Z' } },
    queued: {},
    runs: [],
    keys: 'stamp',
  }
  const host = fakeCtx({
    id: 'obsidian', terminal: true, folders: [root], disk: true, markdown: true, pkg: PKG,
    store: {
      'vaults.json': JSON.stringify([rec]),
      'vaults/my-twin/ingest.json': JSON.stringify(ledger),
    },
    echo: { clients: [], threads: [] },
    profiles: { default: 'p1', profiles: [{ id: 'p1', name: 'Claude' }] },
  })
  apply(host)

  const prevStorage = globalThis.localStorage
  const kvStore = new Map([['obsidian.kn.vault', 'my-twin']])
  globalThis.localStorage = {
    getItem: (k) => (kvStore.has(k) ? kvStore.get(k) : null),
    setItem: (k, v) => { kvStore.set(k, String(v)) },
    removeItem: (k) => { kvStore.delete(k) },
  }

  // Allow delaying a specific `home` response to simulate an in-flight `loadHome()` finishing out-of-order.
  let gateHome = null
  const unloads = []
  const clickListeners = []
  let kv = null
  let html = ''
  const clientCtx = {
    ui: {
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      patch: () => {},
      notice: () => {},
    },
    where: () => ({ view: 'obsidian:knowledge', recall: false }),
    onUnload: (fn) => { unloads.push(fn) },
    listen: (ev, fn) => { if (ev === 'click') clickListeners.push(fn) },
    listenWindow: () => {},
    go: () => {},
    render: () => { if (kv) html = kv.view() },
    call: async (cmd, args) => {
      const res = await host.run(cmd, args)
      if (cmd === 'home' && gateHome) await gateHome.promise
      return res
    },
  }

  try {
    kv = await createKnowledge(clientCtx, { render: () => { html = kv.view() } })

    // (a) Start initial open on `home`, holding `home` response in-flight while the user clicks `Health` and fixes disk.
    let releaseHome
    gateHome = { promise: new Promise((r) => { releaseHome = r }) }
    const initialLoad = kv.load()
    // Wait until `kn` finished and `home` is awaiting `gateHome`.
    await new Promise((r) => setTimeout(r, 25))

    // Fix `#unlisted` on disk so the newer `loadHealth()` sees 0 `needs`, while the older in-flight `home` captured `needs = 1`.
    write(root, 'knowledge/notes/plan.md', '---\ntitle: Notes plan\ntags: [meeting]\n---\n# Notes plan\n\nSee [[topic/plan]] and [Cat](../CATALOG.md).\n')
    const future = Math.floor(Date.now() / 1000) + 30
    nfs.utimesSync(npath.join(root, 'knowledge/notes/plan.md'), future, future)
    const now0 = Date.now
    Date.now = () => now0() + 5000
    try {
      kv.route({ vault: 'my-twin', tab: 'health', path: '' })
      await kv.loadVault()
    } finally {
      Date.now = now0
    }
    html = kv.view()
    assert.match(html, /How Health checks/, 'Health tab rendered its loaded data')
    assert.equal(kv.badge(), 0, 'newer loadHealth() shows needs=0')

    // Now let the stale in-flight `loadHome()` finish!
    gateHome = null
    releaseHome()
    await initialLoad
    html = kv.view()
    assert.match(html, /How Health checks/, 'stale in-flight loadHome() must NOT wipe s.hl.data into a skeleton')
    assert.equal(kv.badge(), 0, 'stale in-flight loadHome() must NOT override newer loadHealth() badge count')

    // (b) Return to `Home` and open the Add a source sheet (`ing-add`); `s.ing.data` is populated (`raw_inbox/new-note.md` taken).
    kv.route({ vault: 'my-twin', tab: 'home', path: '' })
    await kv.loadVault()
    // Trigger `data-kn="ing-add"` click to open the Add a source sheet and load `ing().data`.
    const btn = { dataset: { kn: 'ing-add' }, closest: (sel) => (sel === '[data-kn]' ? btn : null) }
    for (const fn of clickListeners) await fn({ target: btn, preventDefault: () => {}, stopPropagation: () => {} })
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(kv.sheetKind(), 'source')

    // Suppose a file `new-note.md` is picked in the open source sheet (which relies on `ing().data.sources` for `taken`
    // and `ing().data.m365 === false` on the mail tab); switch to mail tab via `src-tab` to verify `d.m365 === false` notice!
    const mailTab = { dataset: { kn: 'src-tab', knTab: 'mail' }, closest: (sel) => (sel === '[data-kn]' ? mailTab : null) }
    for (const fn of clickListeners) await fn({ target: mailTab, preventDefault: () => {}, stopPropagation: () => {} })
    assert.match(kv.overlay(false), /Microsoft 365 sign-in/, 'before Home refresh, sourceSheet knows d.m365 === false from s.ing.data')

    // Now a background review arrives and 30s `tick()` refreshes `Home` while the source sheet stays open!
    host.files['vaults/my-twin/ingest.json'] = JSON.stringify({
      ...ledger,
      sources: { 'raw_inbox/new-note.md': { state: 'waiting', run: 'run-bg', added: '2026-11-02T00:00:00.000Z' } },
      runs: [{ id: 'run-bg', state: 'review', at: '2026-11-02T00:00:00.000Z', sources: ['raw_inbox/new-note.md'], changes: 2 }],
    })
    host.files['vaults/my-twin/ingest/run-bg/review.json'] = JSON.stringify({
      found: [{ path: 'knowledge/notes/a.md' }, { path: 'knowledge/notes/b.md' }],
      answers: {},
    })
    for (let i = 0; i < 15; i++) await kv.tick()

    assert.equal(kv.badge(), 2, 'Home refresh updates badge from newer home payload')
    assert.match(kv.overlay(false), /Microsoft 365 sign-in/, 'loadHome() must NOT wipe s.ing.data while Add a source sheet is open')
  } finally {
    for (const fn of unloads) fn()
    globalThis.localStorage = prevStorage
  }
})



