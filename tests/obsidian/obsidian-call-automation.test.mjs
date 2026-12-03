import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as nfs from 'node:fs'
import * as npath from 'node:path'
import * as obs from '../../plugins/obsidian/main.js'
import { knChipState } from '../../plugins/obsidian/model.js'
import { knActionOf } from '../../plugins/obsidian/seam.js'
import { createKnowledge } from '../../plugins/obsidian/view.js'
import { world, call, read, write, exists, hasGit, gitOut, PKG } from './world.mjs'

function seedTwinV2ForAutomation(dir) {
  nfs.mkdirSync(dir, { recursive: true })
  const starterRoot = npath.join(PKG, 'starter/twin')
  const copyTree = (srcDir, relBase = '') => {
    for (const e of nfs.readdirSync(srcDir, { withFileTypes: true })) {
      const rel = relBase ? `${relBase}/${e.name}` : e.name
      const target = rel === 'gitignore' ? '.gitignore' : rel
      const fullSrc = npath.join(srcDir, e.name)
      if (e.isDirectory()) copyTree(fullSrc, rel)
      else {
        const text = obs.fillStarter(nfs.readFileSync(fullSrc, 'utf8'), {
          name: 'Twin Automation',
          owner: 'Alex Rivera',
          date: '2026-11-01',
        })
        write(dir, target, text)
      }
    }
  }
  copyTree(starterRoot)

  write(
    dir,
    'knowledge/TAG_TAXONOMY.md',
    [
      '# Tag Taxonomy',
      '',
      '## Complete Allowed List',
      '',
      '```',
      'meeting, concept, reference, analysis, client, person, media, task,',
      'finops, gateway, architecture, delivery, security',
      '```',
      '',
    ].join('\n')
  )

  write(
    dir,
    'knowledge/TERMS_TAXONOMY.md',
    [
      '# Terms Taxonomy',
      '',
      '## Canonical Terms',
      '',
      '| Canonical term | Type | What it is | Common transcript / OCR variants |',
      '|---|---|---|---|',
      '| FinOps | Domain | Cloud and AI token unit economics | `fin-ops`, `AI FinOps` |',
      '| LiteLLM | Platform | LLM routing and budget gateway | `LightLLM`, `Light LLM`, `litellm` |',
      '',
    ].join('\n')
  )

  write(
    dir,
    'knowledge/topics/finops-control-plane.md',
    [
      '---',
      'title: "FinOps Control Plane"',
      'date: 2026-11-20',
      'as_of: 2026-11-20',
      'covers: [FinOps, LiteLLM]',
      'tags: [concept, finops, gateway]',
      'hub: true',
      'summary: "Compiled position on AI FinOps budgets and LiteLLM gateway routing."',
      '---',
      '',
      '# FinOps Control Plane',
      '',
      '## Current definition',
      '',
      'Central token attribution and budget enforcement.',
      '',
      '## Position',
      '',
      'Route model spend through a shared gateway.',
      '',
      '## How it changed',
      '',
      '- 2026-11-20: Initial topic page.',
      '',
      '## Open questions',
      '',
      '## Sources',
      '',
    ].join('\n')
  )
}

test('(a) vaults_summary, set_default_vault, first-vault auto-default in app mode, and unrouted call auto-routing when threads=[] and profile="default"/null', async () => {
  const cDefault = '2026-12-02_100000-unrouted-sync'
  const cOtherProf = '2026-12-02_110000-client-x-call'
  const w = world({
    terminal: false,
    calls: [
      call(cDefault, 'Unrouted platform sync', {
        profile: 'default',
        threads: [],
        started_at: '2026-12-02T10:00:00Z',
        ended_at: '2026-12-02T10:30:00Z',
      }),
      call(cOtherProf, 'Confidential Client X sync', {
        profile: 'client-x',
        threads: [],
        started_at: '2026-12-02T11:00:00Z',
        ended_at: '2026-12-02T11:30:00Z',
      }),
    ],
  })

  // Connecting/creating the very first vault in app mode (`terminal: false`) auto-sets `prefs.json.default`
  const v1 = await w.vault('Primary Twin', { minutes: 'auto' })
  const v2 = await w.vault('Secondary Vault', { minutes: 'ask' })

  // One twin per person: the second vault made from the twin preset took the mark from the first.
  assert.deepEqual(v2.unmarked, [{ id: v1.id, name: 'Primary Twin' }])
  const sum0 = await w.ctx.run('vaults_summary', {})
  assert.equal(sum0.twinVaultId, v2.id)
  assert.equal(sum0.vaults.find((x) => x.id === v1.id).schema, 'obsidian')
  // Set back on the first from its Settings (`set {key: 'twin'}`): the second is unmarked.
  const marked = await w.ctx.run('set', { id: v1.id, key: 'twin', value: 'on' })
  assert.equal(marked.template, 'twin@2')
  assert.deepEqual(marked.unmarked, [{ id: v2.id, name: 'Secondary Vault' }])

  const sum1 = await w.ctx.run('vaults_summary', {})
  assert.equal(sum1.twinVaultId, v1.id)
  assert.equal(sum1.vaults.find((x) => x.id === v2.id).schema, 'obsidian')
  assert.equal(sum1.defaultVaultId, v1.id, 'first vault auto-selected as default in app mode')
  assert.equal(sum1.vaults.length, 2)
  const sv1 = sum1.vaults.find((x) => x.id === v1.id)
  assert.equal(sv1.name, 'Primary Twin')
  assert.equal(sv1.available, true)
  assert.equal(sv1.schema, 'twin@2')
  assert.equal(sv1.minutesMode, 'auto')
  assert.equal(sv1.transcriptMode, 'raw_link')
  assert.equal(sv1.compileTopics, false)
  assert.equal(sv1.isDefault, true)

  // Switch default via set_default_vault and switch back
  await w.ctx.run('set_default_vault', { id: v2.id })
  assert.equal((await w.ctx.run('vaults_summary', {})).defaultVaultId, v2.id)
  await w.ctx.run('set_default_vault', { id: '' })
  assert.equal((await w.ctx.run('vaults_summary', {})).defaultVaultId, null)
  await assert.rejects(w.ctx.run('set_default_vault', { id: 'missing-vault' }), /no such vault/)
  await w.ctx.run('set_default_vault', { id: v1.id })

  // Unrouted call (`threads: [], client: null`) with `profile: 'default'` routes to default vault v1
  const ck = await w.ctx.run('call_knowledge', {
    call: { name: cDefault, threads: [], client: null, profile: 'default', notes: false },
  })
  assert.equal(ck.defaultVaultId, v1.id)
  assert.deepEqual(ck.targets.map((t) => t.id), [v1.id])

  // Firing minutes_written with profile: 'default', threads: [], client: null auto-saves to v1
  const payloadDefault = { ...w.data.payload(cDefault), threads: [], client: null, profile: 'default' }
  await w.ctx.fire('minutes_written', payloadDefault)
  assert.equal(exists(v1.root, 'knowledge/notes/2026-12-02-unrouted-platform-sync.md'), true)

  // Explicit distinct non-default profile ('client-x') is still isolated and NOT auto-saved
  await w.ctx.fire('minutes_written', w.data.payload(cOtherProf))
  assert.equal(exists(v1.root, 'knowledge/notes/2026-12-02-confidential-client-x-sync.md'), false)
})

test('(b) queue_call arms and disarms calls before minutes_written, surfaces in call_knowledge + Echo UI slots, and auto-saves on minutes_written', async () => {
  const cArmed = '2026-12-02_140000-armed-call'
  const cSkipped = '2026-12-02_150000-skipped-call'
  const vttSample = 'WEBVTT\n\n00:00:01.000 --> 00:00:05.000\n<v Alex Doe>Let us route LightLLM budgets cleanly.</v>\n'

  const w = world({
    calls: [
      call(cArmed, 'Armed <script> sync', {
        notes: null,
        transcript: vttSample,
        started_at: '2026-12-02T14:00:00Z',
        ended_at: '2026-12-02T14:30:00Z',
      }),
      call(cSkipped, 'Skipped sync', {
        notes: null,
        started_at: '2026-12-02T15:00:00Z',
        ended_at: '2026-12-02T15:20:00Z',
      }),
    ],
  })

  const vAuto = await w.vault('Default Auto', { minutes: 'auto' })
  const vAsk = await w.vault('Selected <Vault>', { minutes: 'ask' })
  await w.ctx.run('set_default_vault', { id: vAuto.id })

  // Before queueing: pre-minutes chip shows Auto -> Default Auto
  const kInitial = await w.ctx.run('call_knowledge', { call: { name: cArmed, notes: false } })
  assert.equal(kInitial.queued, null)
  assert.equal(kInitial.defaultVaultId, vAuto.id)
  assert.deepEqual(knChipState(kInitial, { beforeMinutes: true }), {
    state: 'will',
    label: 'Auto → Default Auto',
    vault: vAuto.id,
  })

  // Arm cArmed into vAsk (whose mode is 'ask'!) BEFORE minutes exist, passing object `{ id, folder }`
  const qArmed = await w.ctx.run('queue_call', {
    call: { id: 'meeting:abc-1', folder: `/tmp/meetings/${cArmed}` },
    vaultId: vAsk.id,
    transcriptMode: 'raw_link',
    compileTopics: false,
  })
  assert.equal(qArmed.queued.vaultId, vAsk.id)
  assert.equal(qArmed.queued.transcriptMode, 'raw_link')

  const kArmed = await w.ctx.run('call_knowledge', { call: { name: cArmed, notes: false } })
  assert.ok(kArmed.queued)
  assert.equal(kArmed.queued.vaultId, vAsk.id)
  assert.deepEqual(kArmed.queued.vaultIds, [vAsk.id])
  assert.equal(kArmed.queued.transcriptMode, 'raw_link')

  // Verify Echo UI view.js slots (callChip, countdownLine, callMenu) before minutes exist + XSS escaping!
  const unloads = []
  let kv = null
  const clientCtx = {
    ui: {
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      patch: () => {},
      notice: () => {},
    },
    where: () => ({ view: 'calls', recall: false }),
    onUnload: (fn) => unloads.push(fn),
    listen: () => {},
    listenWindow: () => {},
    go: () => {},
    render: () => {},
    call: (cmd, args) => w.ctx.run(cmd, args),
  }
  try {
    kv = await createKnowledge(clientCtx, {
      render: () => {},
      call: () => ({ name: cArmed, title: 'Armed <script> sync', notes: false, knowledge: kArmed }),
    })
    const chipHtml = kv.callChip({ name: cArmed, title: 'Armed <script> sync', notes: false, knowledge: kArmed })
    assert.match(chipHtml, /Will add to Selected &lt;Vault&gt; \(\+ transcript\)/)
    assert.equal(chipHtml.includes('<Vault>'), false, 'vault name must be HTML-escaped')

    const lineHtml = kv.countdownLine({ name: cArmed, notes: false, knowledge: kArmed })
    assert.match(lineHtml, /Selected &lt;Vault&gt;/)
    assert.equal(lineHtml.includes('<Vault>'), false, 'countdownLine escapes vault name')

    const menuItems = kv.callMenu({ name: cArmed, notes: false, knowledge: kArmed })
    assert.ok(menuItems.some((m) => m.id === 'save'), 'call.menu offers pre-minutes destination action')

    // Unqueued & unrouted pre-minutes call renders "Send to Knowledge…"
    const kUnrouted = { ...kInitial, targets: [], queued: null }
    const pickChip = kv.callChip({ name: '2026-12-02_160000-other', notes: false, knowledge: kUnrouted })
    assert.match(pickChip, /Send to Knowledge…/)
  } finally {
    for (const fn of unloads) fn()
  }

  // Disarm cSkipped (`vaultId: null`) so even default `auto` vault vAuto does NOT auto-save it
  await w.ctx.run('queue_call', { call: cSkipped, vaultId: null })
  const kSkipped = await w.ctx.run('call_knowledge', { call: { name: cSkipped, notes: false } })
  assert.equal(kSkipped.queued.vaultId, null)
  assert.deepEqual(kSkipped.targets, [])

  // Now minutes finish for both calls!
  w.data.calls[0].notes = '# Armed sync\n\n## Summary\n\nAgreed to enforce LightLLM budgets.\n\n## Decisions\n\n- Enforce LightLLM daily cap.\n'
  w.data.calls[1].notes = '# Skipped sync\n\n## Summary\n\nInternal chatter.\n'

  await w.ctx.fire('minutes_written', w.data.payload(cArmed))
  await w.ctx.fire('minutes_written', w.data.payload(cSkipped))

  // Armed call was saved to vAsk (with raw_inbox/echo/*.vtt!) and NOT vAuto; queued entry cleared!
  assert.equal(exists(vAsk.root, 'knowledge/notes/2026-12-02-armed-script-sync.md'), true)
  assert.equal(exists(vAsk.root, 'raw_inbox/echo/2026-12-02-armed-script-sync.vtt'), true)
  assert.equal(exists(vAuto.root, 'knowledge/notes/2026-12-02-armed-script-sync.md'), false)
  const kAfterSave = await w.ctx.run('call_knowledge', { call: { name: cArmed, notes: true } })
  assert.equal(kAfterSave.queued, null, 'queued entry cleared once minutes_written saved')

  // Disarmed call was skipped everywhere!
  assert.equal(exists(vAuto.root, 'knowledge/notes/2026-12-02-skipped-sync.md'), false)
  assert.equal(exists(vAsk.root, 'knowledge/notes/2026-12-02-skipped-sync.md'), false)
})

test('(c) & (d) Twin v2 smart save: raw_inbox/teams/*.vtt, raw: link, summary <= 220c, taxonomy tags, related topics, kbIndexVault + registers in one git commit, and idempotent re-save', { skip: !hasGit }, async () => {
  let compiledTopics = []
  const w = world({
    git: true,
    claude: async (opts, run) => {
      if (opts.mode === 'copy' && opts.prompt.includes('finops-control-plane.md')) {
        compiledTopics.push(opts.prompt)
        const cur = run.read('knowledge/topics/finops-control-plane.md')
        run.write('knowledge/topics/finops-control-plane.md', cur.replace('as_of: 2026-11-20', 'as_of: 2026-12-02'))
        return { answer: 'Compiled topic.', model: 'claude-sonnet-4-6' }
      }
      return { answer: '{}' }
    },
  })

  const dir = npath.join(w.base, 'smart-twin')
  seedTwinV2ForAutomation(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  gitOut(root, 'init', '-q', '--initial-branch=main')
  gitOut(root, 'add', '-A')
  gitOut(root, 'commit', '-q', '-m', 'Initial twin@2 vault')

  const added = await w.ctx.run('add', { root, name: 'Smart Twin', minutes: 'auto', commit: true, anyway: true, wait: false })

  // Laid out as a twin: set as the user's twin (the vault's Settings → Your twin) before Echo writes its index.

  await w.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })
  await w.ctx.run('kb_index', { id: added.id })

  const overlongSummary =
    'Aligned on AI FinOps unit economics, LightLLM gateway routing budgets, and multi-region Kubernetes architecture boundaries across every product engineering stream while deferring legacy billing migration until Q1 after security sign-off and load testing.'
  assert.ok(overlongSummary.length > 220)

  const vttContent = [
    'WEBVTT',
    '',
    '00:00:02.000 --> 00:00:09.000',
    '<v Dana Reyes>We need AI FinOps unit economics and LightLLM gateway budgets enforced per team.</v>',
    '',
    '00:00:10.000 --> 00:00:18.000',
    '<v Alex Rivera>Agreed. Let us lock the gateway architecture cap and track the security review question.</v>',
    '',
  ].join('\n')

  const teamsCall = {
    id: 'meeting:teams-q4-finops',
    folder: '2026-12-02_111000-finops-gateway-review',
    channel: 'teams',
    title: 'FinOps & Gateway Architecture Review',
    date: '2026-12-02',
    started_at: '2026-12-02T11:10:00Z',
    ended_at: '2026-12-02T11:49:00Z',
    duration_min: 39,
    participants: ['Dana Reyes', 'Alex Rivera'],
    notes: [
      '# FinOps & Gateway Architecture Review',
      '',
      '## Summary',
      '',
      overlongSummary,
      '',
      '## Decisions',
      '',
      '- Enforce per-team LightLLM gateway budgets starting December 15.',
      '',
      '## Open Questions',
      '',
      '- Should sandbox egress grants share the same gateway policy store?',
      '',
    ].join('\n'),
  }

  const commitsBefore = Number(gitOut(root, 'rev-list', '--count', 'HEAD').trim())
  const res = await w.ctx.run('save_call_smart', {
    call: teamsCall,
    vaultId: added.id,
    vttText: vttContent,
  })

  const expectedNote = 'knowledge/notes/2026-12-02-finops-gateway-architecture-review.md'
  const expectedRaw = 'raw_inbox/teams/2026-12-02-finops-gateway-architecture-review.vtt'
  assert.equal(res.state, 'saved')
  assert.equal(res.path, expectedNote)
  assert.equal(res.rawPath, expectedRaw)

  // 1. Verbatim .vtt written to raw_inbox/teams/
  assert.equal(exists(root, expectedRaw), true)
  assert.equal(read(root, expectedRaw), vttContent)

  // 2. Meeting note frontmatter: raw: link, summary <= 220, taxonomy domain tags, related topic, ZERO inline ## Transcript!
  const noteMd = read(root, expectedNote)
  assert.equal(noteMd.includes('## Transcript'), false, 'verbatim transcript must NOT be pasted inline in raw_link mode')
  assert.equal(noteMd.includes('WEBVTT'), false)

  const [rawFm] = obs.fmSplit(noteMd)
  const props = obs.fmParse(rawFm)
  const savedSummary = obs.propText(obs.fmGet(props, 'summary'))
  assert.ok([...savedSummary].length > 0 && [...savedSummary].length <= 220, `summary must be <= 220 chars, got ${[...savedSummary].length}`)

  const savedRaw = obs.propItems(obs.fmGet(props, 'raw'))
  assert.deepEqual(savedRaw, [expectedRaw])

  const savedTags = obs.propItems(obs.fmGet(props, 'tags'))
  assert.equal(savedTags[0], 'meeting')
  for (const domTag of ['finops', 'gateway', 'architecture']) {
    assert.ok(savedTags.includes(domTag), `expected inferred domain tag ${domTag} in ${JSON.stringify(savedTags)}`)
  }

  const savedRelated = obs.propItems(obs.fmGet(props, 'related'))
  assert.ok(savedRelated.includes('topics/finops-control-plane.md'), `expected related topic in ${JSON.stringify(savedRelated)}`)

  // 3. Deterministic kbIndexVault updated INDEX.md, notes/INDEX.md, LOG.md, DECISIONS.md, OPEN_QUESTIONS.md in ONE git commit!
  const commitsAfter = Number(gitOut(root, 'rev-list', '--count', 'HEAD').trim())
  assert.equal(commitsAfter, commitsBefore + 1, 'raw file, note, indexes and registers committed in one atomic git commit')
  const headFiles = gitOut(root, 'show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort()
  for (const mustBeCommitted of [
    expectedRaw,
    expectedNote,
    'knowledge/INDEX.md',
    'knowledge/LOG.md',
    'knowledge/notes/INDEX.md',
    'knowledge/registers/DECISIONS.md',
    'knowledge/registers/OPEN_QUESTIONS.md',
  ]) {
    assert.ok(headFiles.includes(mustBeCommitted), `expected ${mustBeCommitted} in HEAD commit: ${headFiles.join(', ')}`)
  }

  assert.match(read(root, 'knowledge/notes/INDEX.md'), /\[FinOps & Gateway Architecture Review\]\(2026-12-02-finops-gateway-architecture-review\.md\)/)
  assert.match(read(root, 'knowledge/registers/DECISIONS.md'), /Enforce per-team LightLLM gateway budgets starting December 15\./)
  assert.match(read(root, 'knowledge/registers/OPEN_QUESTIONS.md'), /Should sandbox egress grants share the same gateway policy store\?/)

  // 4. Health check: 0 not_in_index, 0 summary_too_long, 0 missing_raw, 0 unknown_tag, and 1 topic_behind!
  const h = await w.ctx.run('health', { id: added.id })
  for (const zeroKind of ['not_in_index', 'summary_too_long', 'missing_raw', 'unknown_tag']) {
    assert.deepEqual(
      h.findings.filter((f) => f.kind === zeroKind),
      [],
      `expected zero ${zeroKind} findings, got ${JSON.stringify(h.findings)}`
    )
  }
  assert.equal(h.findings.filter((f) => f.kind === 'topic_behind').length, 1, 'matched topic flagged as topic_behind with 0 tokens spent')
  assert.equal(compiledTopics.length, 0, 'compileTopics defaults to false (0 tokens)')

  // 5. (d) Idempotent re-save: calling save_minutes again with identical data adds nothing, creates NO ` (2).vtt` and NO duplicate index rows!
  const notesIdx1 = read(root, 'knowledge/notes/INDEX.md')
  const dec1 = read(root, 'knowledge/registers/DECISIONS.md')
  const res2 = await w.ctx.run('save_minutes', {
    call: teamsCall,
    vaultId: added.id,
    vttText: vttContent,
  })
  assert.equal(res2.state, 'unchanged')
  assert.deepEqual(nfs.readdirSync(npath.join(root, 'raw_inbox/teams')), ['2026-12-02-finops-gateway-architecture-review.vtt'])
  assert.equal(read(root, 'knowledge/notes/INDEX.md'), notesIdx1)
  assert.equal(read(root, 'knowledge/registers/DECISIONS.md'), dec1)
  assert.equal(Number(gitOut(root, 'rev-list', '--count', 'HEAD').trim()), commitsAfter, 'no extra commit on idempotent re-save')

  // Even when minutes are rewritten (`replace: true`) AND `compileTopics: true` is passed:
  // raw file is still reused without ` (2)` and `compile_topic` triggers non-blockingly!
  const updatedCall = {
    ...teamsCall,
    notes: teamsCall.notes.replace('December 15', 'December 20'),
  }
  const res3 = await w.ctx.run('save_minutes', {
    call: updatedCall,
    vaultId: added.id,
    vttText: vttContent,
    replace: true,
    compileTopics: true,
  })
  assert.equal(res3.state, 'updated')
  assert.equal(res3.rawPath, expectedRaw)
  assert.deepEqual(nfs.readdirSync(npath.join(root, 'raw_inbox/teams')), ['2026-12-02-finops-gateway-architecture-review.vtt'])
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(compiledTopics.length, 1, 'compileTopics: true triggered background compile_topic on matched topic')

  // Seam action check for new UI commands
  assert.deepEqual(knActionOf('kn_set_default_vault', { id: 'v1' }), { command: 'set_default_vault', args: { id: 'v1' } })
  assert.deepEqual(knActionOf('kn_queue_call', { call: 'c1', vaultId: 'v1' }), { command: 'queue_call', args: { call: 'c1', vaultId: 'v1' } })
})

test('(e) speaker-attributed .md raw_inbox fallback, write-once immutability disambiguation (2), and unified Settings card UI', async () => {
  const w = world({ terminal: false })
  const v = await w.vault('Echo Twin', { minutes: 'auto' })

  // Pre-seed an existing raw file from an earlier manual/different source at the same path -> must NEVER be overwritten!
  const collisionPath = 'raw_inbox/echo/2026-12-02-architecture-chat.md'
  const userOriginalRaw = '# Hand-dropped notes\n\nNever overwrite existing raw_inbox files.\n'
  write(v.root, collisionPath, userOriginalRaw)

  const echoCall = {
    folder: '2026-12-02_160000-architecture-chat',
    title: 'Architecture Chat',
    date: '2026-12-02',
    duration_min: 25,
    participants: [{ name: 'Alex Doe', person: null }, { name: 'Sam Rivera', person: null }],
    segments: [
      { at: '00:12', speaker: 'Alex Doe', text: 'Should we keep transcripts out of note bodies?' },
      { at: '00:25', speaker: 'Sam Rivera', text: 'Yes, store them once in raw_inbox and link via raw: frontmatter.' },
    ],
    notes: '# Architecture Chat\n\n## Summary\n\nAgreed on raw_inbox transcript storage.\n',
  }

  const saved = await w.ctx.run('save_minutes', { call: echoCall, vaultId: v.id })
  assert.equal(saved.state, 'saved')
  assert.equal(saved.rawPath, 'raw_inbox/echo/2026-12-02-architecture-chat (2).md')
  assert.equal(read(v.root, collisionPath), userOriginalRaw, 'existing raw_inbox file preserved byte-for-byte')

  const formattedMd = read(v.root, saved.rawPath)
  assert.match(formattedMd, /^# Transcript — Architecture Chat/)
  assert.match(formattedMd, /Alex Doe/)
  assert.match(formattedMd, /Sam Rivera/)
  assert.match(formattedMd, /store them once in raw_inbox/)

  // Re-saving the same call reuses ` (2).md` without creating ` (3).md`!
  const savedAgain = await w.ctx.run('save_minutes', { call: echoCall, vaultId: v.id })
  assert.equal(savedAgain.state, 'unchanged')
  assert.equal(savedAgain.rawPath, 'raw_inbox/echo/2026-12-02-architecture-chat (2).md')
  assert.equal(exists(v.root, 'raw_inbox/echo/2026-12-02-architecture-chat (3).md'), false)

  // Verify unified Settings card in view.js renders Default vault, Save mode, Transcript storage, and Index/Topics controls
  const unloads = []
  let kv = null
  const clientCtx = {
    ui: {
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      patch: () => {},
      notice: () => {},
    },
    where: () => ({ view: 'obsidian:knowledge', recall: false }),
    onUnload: (fn) => unloads.push(fn),
    listen: () => {},
    listenWindow: () => {},
    go: () => {},
    render: () => {},
    call: (cmd, args) => w.ctx.run(cmd, args),
  }
  try {
    kv = await createKnowledge(clientCtx, { render: () => {} })
    kv.route({ vault: v.id, tab: 'settings', path: '' })
    await kv.load()
    const html = kv.view()
    assert.match(html, /Default for meetings ✓/)
    assert.match(html, /Verbatim in raw_inbox\/ \+ raw: link/)
    assert.match(html, /Update INDEX\.md &amp; Registers \+ flag behind topics/)
  } finally {
    for (const fn of unloads) fn()
  }
})

test('(f) Round 1 review regressions: empty-paths git.status + new-note dirtyOf, Connect mayLead sheet ordering, Settings transcript sync + vaults[] on minutes=off, ISO date sanitization + intra-vault raw_inbox symlink guard', { skip: !hasGit }, async () => {
  const w = world({ git: true, terminal: false })
  const dir = npath.join(w.base, 'review-r1-twin')
  seedTwinV2ForAutomation(dir)
  // Seed a committed note that the user then deletes without committing (`D` in git status)
  const preDeletedNote = 'knowledge/notes/2026-12-02-uncommitted-deleted-note.md'
  write(dir, preDeletedNote, '---\ntitle: "Old"\ndate: 2026-12-02\ntags: [meeting]\nsummary: "Old."\n---\n\n# Old\n')
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  gitOut(root, 'init', '-q', '--initial-branch=main')
  gitOut(root, 'add', '-A')
  gitOut(root, 'commit', '-q', '-m', 'Initial commit')

  // Enforce CodeMie Connect's Rust `vault_git.rs` contract: `paths` must have 1..=1000 items!
  const origGitStatus = w.ctx.git.status.bind(w.ctx.git)
  w.ctx.git.status = async (r, opts = {}) => {
    if (!opts || !Array.isArray(opts.paths) || opts.paths.length < 1 || opts.paths.length > 1000) {
      throw new Error('this needs 1 to 1,000 paths')
    }
    return origGitStatus(r, opts)
  }

  // Simulate stale prefs.default pointing to a deleted vault before connecting the first vault
  w.ctx.store.write('prefs.json', JSON.stringify({ default: 'ghost-removed-vault' }))
  const added = await w.ctx.run('add', { root, name: 'Review Twin', minutes: 'off', commit: true, anyway: true, wait: false })
  // Laid out as a twin: set as the user's twin (the vault's Settings → Your twin) before Echo writes its index.
  await w.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })
  assert.equal((await w.ctx.run('vaults_summary', {})).defaultVaultId, added.id, 'heals stale default on first vault add')

  // 1 & 3 & 4a: `minutes: 'off'`, `vaults: [added.id]`, ISO timestamp `date: '2026-12-02T11:10:00Z'`, Base64 `/` Graph id, strict `git.status`!
  const graphId = 'meeting:AAMkAG1/2b+3c=='
  await w.ctx.run('queue_call', { call: { id: graphId, title: 'ISO Date Sync' }, vaultId: added.id })
  const ckQueued = await w.ctx.run('call_knowledge', { call: { id: graphId, notes: false } })
  assert.equal(ckQueued.queued?.vaultId, added.id, 'Base64 slash Graph ID preserved in queued-calls')

  const vttText = 'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n<v Alex Rivera>Testing strict git status and ISO dates.</v>\n'
  const resIso = await w.ctx.run('save_call_smart', {
    call: {
      id: graphId,
      channel: 'teams',
      title: 'ISO Date Sync',
      date: '2026-12-02T11:10:00Z',
      notes: '# ISO Date Sync\n\n## Summary\n\nClean ISO date normalization.\n',
    },
    vaults: [added.id],
    vttText,
  })
  assert.equal(resIso.state, 'saved')
  assert.equal(resIso.path, 'knowledge/notes/2026-12-02-iso-date-sync.md')
  assert.equal(resIso.rawPath, 'raw_inbox/teams/2026-12-02-iso-date-sync.vtt', 'vaults:[id] on minutes=off still writes raw_link vtt')
  assert.match(resIso.commit, /^[0-9a-f]{40}$/, 'strict git.status never failed on empty paths')
  const isoNoteText = read(root, resIso.path)
  assert.match(isoNoteText, /\ndate: 2026-12-02\n/, 'frontmatter date sanitized to YYYY-MM-DD')

  // 1b: Delete `preDeletedNote` without committing (`D` in git status), then save a new call that lands on `preDeletedNote`:
  // `dirtyOf(v, [rel])` must exclude `preDeletedNote` from Echo's commit!
  nfs.unlinkSync(npath.join(root, preDeletedNote))
  assert.match(gitOut(root, 'status', '--porcelain', '--', preDeletedNote), /^ D /)
  const resDirtyRel = await w.ctx.run('save_minutes', {
    call: {
      id: 'meeting:dirty-rel-check',
      title: 'Uncommitted Deleted Note',
      date: '2026-12-02',
      notes: '# Uncommitted Deleted Note\n\n## Summary\n\nShould not sweep uncommitted deletion into git commit.\n',
    },
    vaultId: added.id,
    transcriptMode: 'none',
  })
  assert.equal(resDirtyRel.path, preDeletedNote)
  assert.equal(
    gitOut(root, 'show', '--name-only', '--format=', 'HEAD').split('\n').includes(preDeletedNote),
    false,
    'dirty rel with uncommitted git deletion must NOT be committed by Echo'
  )
  // Restore clean git state on preDeletedNote for subsequent checks
  gitOut(root, 'add', preDeletedNote)
  gitOut(root, 'commit', '-q', '-m', 'Commit user note')

  // 3b: Settings `Transcript` checkbox reflects `trMode !== 'none'` (`checked` on twin@2) and toggling `transcript` off/on syncs `transcript_mode`
  const afterOff = await w.ctx.run('set', { id: added.id, key: 'transcript', value: 'false' })
  assert.equal(afterOff.minutes.transcript_mode, 'none')
  assert.equal((await w.ctx.run('vaults_summary', {})).vaults[0].transcriptMode, 'none')
  const afterOn = await w.ctx.run('set', { id: added.id, key: 'transcript', value: 'true' })
  assert.equal(afterOn.minutes.transcript, true)
  assert.equal((await w.ctx.run('vaults_summary', {})).vaults[0].transcriptMode, 'raw_link')

  // 2: CodeMie Connect `mayLead` ordering: `go` on `queue-settings` and `notice` on `queue-go` MUST fire while `kv.sheetKind() === 'queue'`!
  const unloads = []
  const listeners = new Map()
  const leadEvents = []
  let kv = null
  const kForUi = await w.ctx.run('call_knowledge', { call: { name: '2026-12-02_170000-ui-call', notes: false } })
  const clientCtx = {
    ui: {
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      patch: () => {},
      notice: (msg) => { if (msg) leadEvents.push({ op: 'notice', msg, sheetKind: kv ? kv.sheetKind() : null }) },
    },
    where: () => ({ view: 'calls', recall: false }),
    onUnload: (fn) => unloads.push(fn),
    listen: (ev, fn) => { listeners.set(ev, fn) },
    listenWindow: () => {},
    go: (hash) => { leadEvents.push({ op: 'go', hash, sheetKind: kv ? kv.sheetKind() : null }) },
    render: () => {},
    call: (cmd, args) => w.ctx.run(cmd, args),
  }
  try {
    kv = await createKnowledge(clientCtx, {
      render: () => {},
      call: () => ({ name: '2026-12-02_170000-ui-call', title: 'UI Call', notes: false, knowledge: kForUi }),
    })
    kv.route({ vault: added.id, tab: 'settings', path: '' })
    await kv.load()
    await kv.loadVault()
    const settingsHtml = kv.view()
    assert.match(settingsHtml, /data-kn-set="transcript" checked/, 'Twin v2 Settings Transcript checkbox renders checked when raw_link is active')

    const click = listeners.get('click')
    const fakeEl = (dataset) => ({
      dataset,
      hasAttribute: () => false,
      matches: () => false,
      closest: (sel) => (sel === '[data-kn]' ? { dataset, closest: () => null } : null),
    })

    // Open queue sheet via pre-minutes chip click
    await click({ target: fakeEl({ kn: 'chip', knCall: '2026-12-02_170000-ui-call' }), preventDefault: () => {} })
    assert.equal(kv.sheetKind(), 'queue')

    // Click queue-settings -> `go` MUST see `sheetKind === 'queue'` before the sheet closes!
    await click({ target: fakeEl({ kn: 'queue-settings', id: added.id }), preventDefault: () => {} })
    const goEv = leadEvents.find((e) => e.op === 'go')
    assert.ok(goEv, 'expected ctx.go on queue-settings')
    assert.equal(goEv.sheetKind, 'queue', 'ctx.go must run while queue sheet is still open so Connect mayLead allows navigation')
    assert.equal(kv.sheetKind(), null)

    // Re-open queue sheet and click queue-go -> `notice` MUST see `sheetKind === 'queue'` before the sheet closes!
    await click({ target: fakeEl({ kn: 'chip', knCall: '2026-12-02_170000-ui-call' }), preventDefault: () => {} })
    assert.equal(kv.sheetKind(), 'queue')
    await click({ target: fakeEl({ kn: 'queue-go' }), preventDefault: () => {} })
    const noticeEv = leadEvents.find((e) => e.op === 'notice')
    assert.ok(noticeEv, 'expected ctx.ui.notice on queue-go')
    assert.equal(noticeEv.sheetKind, 'queue', 'ctx.ui.notice must run while queue sheet is still open so Connect mayLead shows toast')
    assert.equal(kv.sheetKind(), null)
  } finally {
    for (const fn of unloads) fn()
  }

  // 4b: Intra-vault directory symlink `raw_inbox/echo -> ../knowledge/topics` MUST be rejected!
  const echoRawDir = npath.join(root, 'raw_inbox/echo')
  if (nfs.existsSync(echoRawDir)) nfs.rmSync(echoRawDir, { recursive: true, force: true })
  nfs.symlinkSync('../knowledge/topics', echoRawDir)
  await assert.rejects(
    w.ctx.run('save_call_smart', {
      call: {
        id: 'call:symlink-attack',
        channel: 'echo',
        title: 'Symlink Escape Attempt',
        date: '2026-12-02',
        notes: '# Symlink Escape\n\n## Summary\n\nBlocked.\n',
      },
      vaultId: added.id,
      vttText,
    }),
    /not a regular folder|link/i
  )
  assert.equal(exists(root, 'knowledge/topics/2026-12-02-symlink-escape-attempt.vtt'), false, 'never wrote through intra-vault directory symlink')
})

test('C1 & C3: pagesDir deep-link normalization (checkedPage, openSavedNote, loadPage) and save_minutes setChoice vault isolation', async () => {
  const CALL_A = '2026-12-02_140000-client-sync'
  const CALL_B = '2026-12-02_150000-private-off'
  const CALL_C = '2026-12-02_160000-multi-vault'
  const w = world({
    git: false,
    calls: [
      call(CALL_A, 'Philips Sync'),
      call(CALL_B, 'Private 1:1'),
      call(CALL_C, 'Joint Architecture Sync'),
    ],
  })

  // Vault 1: default Automatic Twin v2 vault (`ai-twin-knowledge`)
  const defDir = npath.join(w.base, 'ai-twin-knowledge')
  seedTwinV2ForAutomation(defDir)
  const defRoot = nfs.realpathSync(defDir)
  w.folders.push(defRoot)
  const defVault = await w.ctx.run('add', { root: defRoot, name: 'AI Twin Knowledge', minutes: 'auto', commit: false, anyway: true, wait: false })
  await w.ctx.run('set_default_vault', { id: defVault.id })

  // Vault 2 & Vault 3: client vaults (`ask` mode)
  const clientDir = npath.join(w.base, 'client-engagements')
  seedTwinV2ForAutomation(clientDir)
  const clientRoot = nfs.realpathSync(clientDir)
  w.folders.push(clientRoot)
  const clientVault = await w.ctx.run('add', { root: clientRoot, name: 'Client Engagements', minutes: 'ask', commit: false, anyway: true, wait: false })

  const partnerDir = npath.join(w.base, 'partner-hub')
  seedTwinV2ForAutomation(partnerDir)
  const partnerRoot = nfs.realpathSync(partnerDir)
  w.folders.push(partnerRoot)
  const partnerVault = await w.ctx.run('add', { root: partnerRoot, name: 'Partner Hub', minutes: 'ask', commit: false, anyway: true, wait: false })

  // C1a: vaults_summary and call_knowledge expose `pagesDir: 'knowledge'`
  const summary = await w.ctx.run('vaults_summary', {})
  for (const v of summary.vaults) assert.equal(v.pagesDir, 'knowledge')
  const ckInitial = await w.ctx.run('call_knowledge', { call: { name: CALL_A, notes: true } })
  for (const v of ckInitial.vaults) assert.equal(v.pagesDir, 'knowledge')

  // C3a: Connect routes CALL_A to `clientVault` via `save_minutes(..., setChoice: true)` and then `minutes_written` fires:
  // `onMinutes` must NOT double-save into `prefs.default` (`defVault`)!
  const savedA = await w.ctx.run('save_minutes', {
    call: CALL_A,
    vaults: [clientVault.id],
    setChoice: true,
    transcriptMode: 'none',
  })
  assert.equal(savedA.choice, clientVault.id)
  assert.equal(savedA.path, 'knowledge/notes/2026-11-05-philips-sync.md')
  assert.equal(exists(clientRoot, savedA.path), true)

  const onMinA = await w.ctx.fire('minutes_written', w.data.payload(CALL_A))
  assert.equal(exists(defRoot, 'knowledge/notes/2026-11-05-philips-sync.md'), false, 'must NOT leak into default auto vault when setChoice locked call to clientVault')
  assert.equal((onMinA && onMinA.saved ? onMinA.saved : []).length, 0)

  // C3b: Connect explicit `"off"` rule (`vaults: [], setChoice: true`) clears queued call, sets `choice: 'none'`, and suppresses `minutes_written`
  await w.ctx.run('queue_call', { call: CALL_B, vaultId: defVault.id })
  const savedOff = await w.ctx.run('save_minutes', {
    call: CALL_B,
    vaults: [],
    setChoice: true,
  })
  assert.deepEqual(savedOff, { saved: [], choice: 'none' })
  assert.equal((await w.ctx.run('call_knowledge', { call: { name: CALL_B, notes: true } })).queued, null)
  await w.ctx.fire('minutes_written', w.data.payload(CALL_B))
  assert.equal(exists(defRoot, 'knowledge/notes/2026-11-05-private-1-1.md'), false, 'explicit vaults:[] with setChoice:true suppresses auto default vault')

  // C3c: Multi-vault `vaults: [clientVault.id, partnerVault.id], setChoice: true` isolates to those two vaults
  const savedMulti = await w.ctx.run('save_minutes', {
    call: CALL_C,
    vaults: [clientVault.id, partnerVault.id],
    setChoice: true,
    transcriptMode: 'none',
  })
  assert.deepEqual(savedMulti.choice, [clientVault.id, partnerVault.id])
  await w.ctx.fire('minutes_written', w.data.payload(CALL_C))
  assert.equal(exists(clientRoot, 'knowledge/notes/2026-11-05-joint-architecture-sync.md'), true)
  assert.equal(exists(partnerRoot, 'knowledge/notes/2026-11-05-joint-architecture-sync.md'), true)
  assert.equal(exists(defRoot, 'knowledge/notes/2026-11-05-joint-architecture-sync.md'), false)

  // C1b: `page` (`checkedPage`) accepts vault-relative `"knowledge/notes/..."` and normalizes returned `path` to `"notes/..."`
  const pageRes = await w.ctx.run('page', { id: clientVault.id, path: savedA.path })
  assert.equal(pageRes.path, 'notes/2026-11-05-philips-sync.md')
  assert.equal(pageRes.title, 'Philips Sync')

  // C1c: `view.js` `openSavedNote` (before `load()` has populated `st().data`, using `call_knowledge.vaults[].pagesDir`)
  // strips `"knowledge/"` AND `loadPage()` normalizes `#obsidian:knowledge/<vault>/pages/knowledge/notes/...` without hanging on skeleton!
  const ckAfterA = await w.ctx.run('call_knowledge', { call: { name: CALL_A, notes: true } })
  const unloads = []
  const listeners = new Map()
  const goEvents = []
  let currentView = 'calls'
  let kv = null
  const clientCtx = {
    ui: {
      esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      patch: () => {},
      notice: () => {},
    },
    where: () => ({ view: currentView, recall: false }),
    onUnload: (fn) => unloads.push(fn),
    listen: (ev, fn) => listeners.set(ev, fn),
    listenWindow: () => {},
    go: (hash, opts) => goEvents.push({ hash, opts }),
    render: () => {},
    call: (cmd, args) => w.ctx.run(cmd, args),
  }
  const prevWin = globalThis.window
  globalThis.window = { innerWidth: 1280 }
  try {
    kv = await createKnowledge(clientCtx, {
      render: () => {},
      call: () => ({ name: CALL_A, title: 'Philips Sync', notes: true, knowledge: ckAfterA }),
    })
    const click = listeners.get('click')
    const fakeEl = (dataset) => ({
      dataset,
      hasAttribute: () => false,
      matches: () => false,
      closest: (sel) => (sel === '[data-kn]' ? { dataset, closest: () => null } : null),
    })

    // Click saved chip on Call page before `kv.load()` -> must strip `knowledge/` via `pagesDir`!
    await click({ target: fakeEl({ kn: 'chip', knCall: CALL_A }), preventDefault: () => {} })
    assert.equal(
      goEvents[0]?.hash,
      `obsidian:knowledge/${clientVault.id}/pages/${encodeURIComponent('notes/2026-11-05-philips-sync.md')}`,
      'openSavedNote strips target vault pagesDir prefix'
    )

    // Direct navigation to vault-relative `#obsidian:knowledge/<vault>/pages/knowledge/notes/...`:
    // `loadPage()` normalizes `s.path` + replaces hash + renders `<article class="kn-doc">` (never stuck on skeleton)!
    goEvents.length = 0
    currentView = 'obsidian:knowledge'
    kv.route({ vault: clientVault.id, tab: 'pages', path: 'knowledge/notes/2026-11-05-philips-sync.md' })
    await kv.load()
    const html = kv.view()
    assert.doesNotMatch(html, /class="skeleton"/, 'readerView must not hang on skeleton when deep-linked with knowledge/ prefix')
    assert.match(html, /class="kn-doc selectable"/, 'readerView renders resolved note body')
    assert.ok(
      goEvents.some((e) => e.hash === `obsidian:knowledge/${clientVault.id}/pages/${encodeURIComponent('notes/2026-11-05-philips-sync.md')}` && e.opts?.replace === true),
      'loadPage replaces unnormalized vault-relative route in place'
    )
  } finally {
    for (const fn of unloads) fn()
    if (prevWin === undefined) delete globalThis.window
    else globalThis.window = prevWin
  }
})
