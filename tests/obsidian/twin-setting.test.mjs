// Knowledge 1.3.1: the twin is a vault setting, never guessed from a vault's shape (the review of PR #46). A vault laid
// out as a twin is only offered the setting; one vault at most is the twin; Health on an ordinary vault is as before;
// the index's first rebuild logs one line; `kb_index` takes no `cleanPaths` from a caller; a call queued before its
// minutes matches by title only on the same day and expires.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as obs from '../../plugins/obsidian/main.js'
import { CALL } from './echo-data.mjs'
import { world, call, read, write, exists, hasGit, gitOut } from './world.mjs'

const NOTE = 'knowledge/notes/2026-11-05-weekly-delivery-sync.md'
const GENERATED = ['knowledge/INDEX.md', 'knowledge/notes/INDEX.md', 'knowledge/registers/DECISIONS.md', 'knowledge/registers/OPEN_QUESTIONS.md']

test('a vault laid out as a twin and not set as one: its Settings offer it; a minutes save writes the note and no index, registers or folder INDEX.md', async () => {
  const w = world({ calls: [call(CALL, 'Weekly delivery sync')] })
  const v = await w.vault('Shaped')
  // Made from the twin preset, then unset: laid out as a twin, not the user's twin.
  const off = await w.ctx.run('set', { id: v.id, key: 'twin', value: 'off' })
  assert.equal(off.template, null)
  const s0 = await w.ctx.run('vault_settings', { id: v.id })
  assert.deepEqual([s0.twin, s0.looks_twin, s0.twin_now], [false, true, null])
  const sum = await w.ctx.run('vaults_summary', {})
  assert.equal(sum.twinVaultId, null)
  assert.equal(sum.vaults[0].schema, 'obsidian')
  assert.equal(sum.vaults[0].transcriptMode, 'none', 'no transcript in raw_inbox/ by default')
  const before = Object.fromEntries(GENERATED.map((p) => [p, read(v.root, p)]))
  const r = await w.ctx.run('save_minutes', { call: CALL, vault: v.id })
  assert.equal(r.state, 'saved')
  assert.ok(exists(v.root, NOTE))
  for (const p of GENERATED) assert.equal(read(v.root, p), before[p], `${p} untouched`)
  // As any vault: a row only in an index with a Notes table; one line in the log it keeps (as in 1.2).
  assert.match(r.index, /^skipped: no Notes table/)
  assert.ok(read(v.root, 'knowledge/LOG.md').trimEnd().endsWith(`· added · ${NOTE} · minutes of "Weekly delivery sync" from Echo`))
  assert.ok(!exists(v.root, 'raw_inbox/echo'), 'no transcript written')
  await assert.rejects(w.ctx.run('kb_index', { id: v.id }), /set as your twin/)
  // Set: the same save keeps its index and registers.
  await w.ctx.run('set', { id: v.id, key: 'twin', value: 'on' })
  assert.equal((await w.ctx.run('vault_settings', { id: v.id })).looks_twin, false)
  await w.ctx.run('kb_index', { id: v.id })
  assert.ok(read(v.root, 'knowledge/notes/INDEX.md').includes('2026-11-05-weekly-delivery-sync.md'))
})

test('one twin per person: setting a vault as the twin unmarks the one that was; the twin preset does the same; off leaves none', async () => {
  const w = world()
  const a = await w.vault('Alpha')
  assert.deepEqual(a.unmarked, [])
  const b = await w.vault('Beta')
  assert.deepEqual(b.unmarked, [{ id: a.id, name: 'Alpha' }], 'the new twin took the mark')
  const twins = () => JSON.parse(w.ctx.files['vaults.json']).filter((x) => x.template === 'twin@2').map((x) => x.id)
  assert.deepEqual(twins(), [b.id])
  const s = await w.ctx.run('vault_settings', { id: a.id })
  assert.deepEqual(s.twin_now, { id: b.id, name: 'Beta' }, 'Settings say which vault stops being the twin')
  const r = await w.ctx.run('set', { id: a.id, key: 'twin', value: 'on' })
  assert.deepEqual(r.unmarked, [{ id: b.id, name: 'Beta' }])
  assert.deepEqual(twins(), [a.id])
  assert.equal((await w.ctx.run('set', { id: a.id, key: 'twin', value: 'off' })).template, null)
  assert.deepEqual(twins(), [])
  await assert.rejects(w.ctx.run('set', { id: a.id, key: 'twin', value: 'maybe' }), /on or off/)
  // Two twins kept by an earlier build: the first keeps the mark.
  const { vaults, changed } = obs.migrateVaults([{ schema: 1, id: 'x', root: '/x', template: 'twin@2' }, { schema: 1, id: 'y', root: '/y', template: 'twin@2' }, { schema: 1, id: 'z', root: '/z', template: 'twin@1' }])
  assert.deepEqual(vaults.map((v) => v.template), ['twin@2', null, 'twin@1'])
  assert.equal(changed, true)
})

test('Health on an ordinary vault counts its index.md pages, registers/ and GUIDE.md as pages, as before', async () => {
  const w = world()
  const v = await w.vault('Plain')
  await w.ctx.run('set', { id: v.id, key: 'twin', value: 'off' })
  write(v.root, 'knowledge/projects/index.md', '---\ntitle: Projects\ndate: 2026-11-01\ntags: [topic]\n---\n# Projects\n')
  const c = await w.ctx.run('checks', { id: v.id })
  const scope = c.pages_in_scope
  // The same page in the twin is a generated file, left out.
  await w.ctx.run('set', { id: v.id, key: 'twin', value: 'on' })
  const t = await w.ctx.run('checks', { id: v.id })
  assert.ok(scope > t.pages_in_scope, `ordinary ${scope} > twin ${t.pages_in_scope}`)
  assert.equal(obs.isStructuralPage('projects/index.md', 'INDEX.md', new Set(), { twinV2: false }), false)
  assert.equal(obs.isStructuralPage('registers/DECISIONS.md', 'INDEX.md', new Set(), { twinV2: false }), false)
  assert.equal(obs.isStructuralPage('GUIDE.md', 'INDEX.md', new Set(), { twinV2: false }), false)
  assert.equal(obs.isStructuralPage('a/README.md', 'INDEX.md', new Set(), { twinV2: false }), true)
  assert.equal(obs.isStructuralPage('projects/index.md', 'INDEX.md', new Set(), { twinV2: true }), true)
})

test('the first index rebuild logs one line, not every page; later ones the pages added and removed; an unreadable page isn\'t removed', async () => {
  const w = world()
  const v = await w.vault('Logged')
  write(v.root, 'knowledge/topics/a.md', '---\ntitle: A\ndate: 2026-11-01\nsummary: "A."\ntags: [topic]\n---\n# A\n')
  write(v.root, 'knowledge/topics/b.md', '---\ntitle: B\ndate: 2026-11-01\nsummary: "B."\ntags: [topic]\n---\n# B\n')
  delete w.ctx.files[`vaults/${v.id}/kb-indexed.json`]
  const log0 = read(v.root, 'knowledge/LOG.md')
  await w.ctx.run('kb_index', { id: v.id, today: '2026-12-01' })
  const added0 = read(v.root, 'knowledge/LOG.md').slice(log0.length)
  assert.match(added0, /^- 2026-12-01 index built: \d+ pages\n$/, added0)
  write(v.root, 'knowledge/topics/c.md', '---\ntitle: C\ndate: 2026-11-02\nsummary: "C."\ntags: [topic]\n---\n# C\n')
  write(v.root, 'knowledge/topics/b.md', 'binary\0page')
  const log1 = read(v.root, 'knowledge/LOG.md')
  await w.ctx.run('kb_index', { id: v.id, today: '2026-12-02' })
  assert.equal(read(v.root, 'knowledge/LOG.md').slice(log1.length), '- 2026-12-02 added: topics/c.md\n')
})

test('kb_index takes no cleanPaths from its caller: a file with the user\'s changes is never committed', { skip: !hasGit }, async () => {
  const w = world({ git: true })
  const v = await w.vault('Committed', { git: true, commit: true })
  await w.ctx.run('kb_index', { id: v.id })
  gitOut(v.root, 'add', '-A')
  if (gitOut(v.root, 'status', '--porcelain').trim()) gitOut(v.root, 'commit', '-q', '-m', 'indexed')
  write(v.root, 'knowledge/topics/new.md', '---\ntitle: New\ndate: 2026-11-03\nsummary: "New."\ntags: [topic]\n---\n# New\n')
  write(v.root, 'knowledge/LOG.md', `${read(v.root, 'knowledge/LOG.md')}- my own line\n`)
  const r = await w.ctx.run('kb_index', { id: v.id, cleanPaths: ['knowledge/LOG.md'] })
  assert.ok(r.skipped.some((s) => s.path === 'knowledge/LOG.md'), JSON.stringify(r))
  assert.ok(!gitOut(v.root, 'log', '-1', '--name-only', '--format=').includes('knowledge/LOG.md'))
})

test('a call queued before its minutes: by title only on the same day, both dates known; an entry older than 14 days expires', async () => {
  const w = world({ terminal: false })
  const v = await w.vault('Queue')
  await w.ctx.run('queue_call', { call: { id: 'meeting:abc', title: 'Pricing review' }, vaultId: v.id })
  const k1 = await w.ctx.run('call_knowledge', { call: { id: 'meeting:zzz', title: 'Pricing review', date: '2026-11-20', notes: false } })
  assert.equal(k1.queued, null, 'no date on the queued entry: no match by title')
  await w.ctx.run('queue_call', { call: { id: 'meeting:def', title: 'Budget sync', date: '2026-11-20' }, vaultId: v.id })
  assert.equal((await w.ctx.run('call_knowledge', { call: { id: 'meeting:yyy', title: 'Budget sync', date: '2026-11-21', notes: false } })).queued, null, 'another day')
  assert.equal((await w.ctx.run('call_knowledge', { call: { id: 'meeting:yyy', title: 'Budget sync', date: '2026-11-20', notes: false } })).queued.vaultId, v.id)
  const q = JSON.parse(w.ctx.files['queued-calls.json'])
  q['meeting:def'].updatedAt = new Date(Date.now() - 15 * 86400000).toISOString()
  w.ctx.files['queued-calls.json'] = JSON.stringify(q)
  assert.equal((await w.ctx.run('call_knowledge', { call: { id: 'meeting:def', notes: false } })).queued, null, 'expired')
  await w.ctx.run('queue_call', { call: { id: 'meeting:ghi', title: 'New one', date: '2026-11-22' }, vaultId: v.id })
  assert.ok(!('meeting:def' in JSON.parse(w.ctx.files['queued-calls.json'])), 'dropped on the next write')
})
