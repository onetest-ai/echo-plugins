import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as nfs from 'node:fs'
import * as npath from 'node:path'
import * as obs from '../../plugins/obsidian/main.js'
import { knActionOf } from '../../plugins/obsidian/seam.js'
import { world, call, read, write, exists, hasGit, gitOut, PKG } from './world.mjs'
import { PEOPLE_THREADS, PEOPLE_CLIENTS, people } from './echo-data.mjs'

const modelViewSrc = ['model.js', 'view.js']
  .map((f) => nfs.readFileSync(npath.join(PKG, f), 'utf8'))
  .join('\n')

function loadUiBlock(names, exports) {
  const blocks = names.map((name) => {
    const start = modelViewSrc.indexOf(`// ── ${name}`)
    const end = modelViewSrc.indexOf(`// end of the ${name} block`, start)
    assert.ok(start >= 0 && end > start, `block ${name} missing`)
    return modelViewSrc.slice(start, end)
  })
  return new Function(`${blocks.join('\n')}\nreturn { ${exports.join(', ')} }`)()
}

function seedTwinV2Vault(dir) {
  nfs.mkdirSync(dir, { recursive: true })
  // Copy starter/twin files as baseline
  const starterRoot = npath.join(PKG, 'starter/twin')
  const copyTree = (srcDir, relBase = '') => {
    for (const e of nfs.readdirSync(srcDir, { withFileTypes: true })) {
      const rel = relBase ? `${relBase}/${e.name}` : e.name
      const target = rel === 'gitignore' ? '.gitignore' : rel
      const fullSrc = npath.join(srcDir, e.name)
      if (e.isDirectory()) copyTree(fullSrc, rel)
      else {
        const text = obs.fillStarter(nfs.readFileSync(fullSrc, 'utf8'), {
          name: 'Synthetic Twin',
          owner: 'Alex Rivera',
          date: '2026-11-01',
        })
        write(dir, target, text)
      }
    }
  }
  copyTree(starterRoot)

  // Add a 5-line legacy stub CATALOG.md alongside real INDEX.md (mirrors live migrated vaults)
  write(
    dir,
    'knowledge/CATALOG.md',
    [
      '# Knowledge Catalog (moved)',
      '',
      'The single catalog was replaced by a generated two-level index so searches load only the relevant folder.',
      '',
      '- Start at [INDEX.md](INDEX.md).',
      '',
    ].join('\n')
  )

  // Add an external non-KB article series folder with a README.md without frontmatter
  write(
    dir,
    'article/token-economics/README.md',
    '# Token Economics Series\n\nDrafts outside the curated knowledge tree.\n'
  )
  write(
    dir,
    'article/token-economics/01-intro.md',
    '# Part 1\n\nUnindexed draft article outside knowledge/ with [[Unresolved Draft Link]].\n'
  )

  // Add TAG_TAXONOMY with domain tags used in tests
  write(
    dir,
    'knowledge/TAG_TAXONOMY.md',
    [
      '# Tag Taxonomy',
      '',
      '## Complete Allowed List',
      '',
      '```',
      'meeting, topic, client, person, profile, reference, activity, media,',
      'finops, gateway, architecture, delivery, roadmap',
      '```',
      '',
    ].join('\n')
  )

  // Add TERMS_TAXONOMY with canonical terms and variants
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
      '| LiteLLM | Tool / platform | LLM routing and spend gateway | `litellm`, `LightLLM`, `Light LLM` |',
      '| OrbitMesh | Platform | Internal service mesh recurring across notes | `Orbit Mesh`, `orbit-mesh` |',
      '',
    ].join('\n')
  )

  // Raw source files on disk for 5 notes (optional `raw` and `duration` on 5 of 6 notes -> >80% of folder!)
  const noteDefs = [
    ['2026-11-05-kickoff.md', '2026-11-05', 'Kickoff alignment', 'Aligned on OrbitMesh rollout milestones and gateway budgets.', ['meeting', 'architecture'], true],
    ['2026-11-08-gateway.md', '2026-11-08', 'Gateway sizing', 'Reviewed OrbitMesh throughput limits and LiteLLM routing.', ['meeting', 'gateway'], true],
    ['2026-11-12-finops.md', '2026-11-12', 'FinOps baseline', 'Set OrbitMesh team budgets and FinOps unit cost baseline.', ['meeting', 'finops'], true],
    ['2026-11-15-delivery.md', '2026-11-15', 'Delivery checkpoint', 'Checked OrbitMesh service mesh cutover and sprint velocity.', ['meeting', 'delivery'], true],
    ['2026-11-18-roadmap.md', '2026-11-18', 'Q4 roadmap sync', 'Confirmed OrbitMesh Q4 milestones without raw recording.', ['meeting', 'roadmap'], false],
  ]

  for (const [file, date, title, summary, tags, withOptional] of noteDefs) {
    const rawPath = `raw_inbox/teams/${date}.vtt`
    if (withOptional) {
      write(dir, rawPath, 'WEBVTT\n\n00:00.000 --> 00:02.000\nSynthetic transcript line.\n')
    }
    const fm = [
      '---',
      `title: "${title}"`,
      `date: ${date}`,
      `tags: [${tags.join(', ')}]`,
      ...(withOptional ? [`duration: 30m`, `raw: [${rawPath}]`] : []),
      `summary: "${summary}"`,
      '---',
      '',
      `# ${title}`,
      '',
      `${summary} See [Digital profile](../profile/DIGITAL_PROFILE.md).`,
      '',
      '## Decisions',
      '',
      `- Adopt ${title} baseline for OrbitMesh.`,
      '',
      '## Open Questions',
      '',
      `- How should ${title} scale in region B?`,
      '',
    ].join('\n')
    write(dir, `knowledge/notes/${file}`, fm)
  }

  // Topic page covering finops + LiteLLM, up to date as of 2026-11-20
  write(
    dir,
    'knowledge/topics/finops.md',
    [
      '---',
      'title: "FinOps & Cost Control"',
      'date: 2026-11-20',
      'as_of: 2026-11-20',
      'covers: [finops, LiteLLM]',
      'tags: [topic, finops, gateway]',
      'hub: true',
      'summary: "Compiled position on FinOps unit economics and LiteLLM budget controls."',
      '---',
      '',
      '# FinOps & Cost Control',
      '',
      '## Current definition',
      '',
      'Unit-cost governance across [FinOps baseline](../notes/2026-11-12-finops.md) and [Gateway sizing](../notes/2026-11-08-gateway.md).',
      '',
      '## Position',
      '',
      'Track cost per accepted change.',
      '',
      '## How it changed',
      '',
      '- 2026-11-12: Established baseline in [FinOps baseline](../notes/2026-11-12-finops.md).',
      '',
      '## Decisions',
      '',
      '- Restated topic decision that must not duplicate in registers.',
      '',
      '## Open questions',
      '',
      '- Restated topic question that must not duplicate in registers.',
      '',
      '## Sources',
      '',
      '- [2026-11-12 FinOps baseline](../notes/2026-11-12-finops.md)',
      '- [2026-11-08 Gateway sizing](../notes/2026-11-08-gateway.md)',
      '',
    ].join('\n')
  )

  // Write initial matching folder INDEX.md files so all seeded pages are indexed
  write(
    dir,
    'knowledge/notes/INDEX.md',
    [
      '<!-- Generated by kb index — do not edit by hand. -->',
      '# notes/',
      '',
      '5 files. Back to the [root index](../INDEX.md).',
      '',
      '## 2026-11',
      '',
      ...noteDefs
        .slice()
        .reverse()
        .map(([file, date, title, summary, tags]) => `- ${date} [${title}](${file}) — ${summary} \`${tags.slice(1).join(', ')}\``),
      '',
    ].join('\n')
  )
  write(
    dir,
    'knowledge/topics/INDEX.md',
    [
      '<!-- Generated by kb index — do not edit by hand. -->',
      '# topics/',
      '',
      '1 files. Back to the [root index](../INDEX.md).',
      '',
      '## Files',
      '',
      '- 2026-11-20 [FinOps & Cost Control](finops.md) — Compiled position on FinOps unit economics and LiteLLM budget controls. `finops, gateway`',
      '',
    ].join('\n')
  )
}

test('main.js has zero import statements and exports Twin v2 index & health functions', () => {
  const mainSrc = nfs.readFileSync(npath.join(PKG, 'main.js'), 'utf8')
  const importLines = mainSrc
    .split('\n')
    .filter((l) => /^\s*import\b/.test(l))
  assert.deepEqual(importLines, [], 'plugins/obsidian/main.js must contain zero import statements')

  for (const fn of ['isTwinV2', 'kbIndexVault', 'extractRegisters', 'topicBehind', 'topicCandidates', 'indexListedPaths']) {
    assert.equal(typeof obs[fn], 'function', `expected named export ${fn} on plugins/obsidian/main.js`)
  }
})

test('an already-connected vault laid out as a twin (stub CATALOG.md) is only offered as the twin; once set, it heals at runtime and scores >= 90 both unconfirmed and confirmed', async () => {
  const w = world()
  const dir = npath.join(w.base, 'existing-twin')
  seedTwinV2Vault(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  // Connect the folder via `add`
  const added = await w.ctx.run('add', { root, name: 'Existing Twin', anyway: true })

  // detectVault finds the index as it always did (CATALOG.md first): only the twin takes its INDEX.md, at runtime
  let vaults = JSON.parse(w.ctx.files['vaults.json'])
  let rec = vaults.find((x) => x.id === added.id)
  assert.equal(rec.detected.index, 'knowledge/CATALOG.md')
  assert.equal((await w.ctx.run('kn', { id: added.id })).vaults.find((x) => x.id === added.id).paths.index, 'knowledge/CATALOG.md', 'not the twin: the index as found')

  // Simulate an ALREADY-connected vault from an earlier version where vaults.json had saved
  // detected.index = 'knowledge/CATALOG.md', template = null, AND structure = null (unconfirmed!)
  vaults = vaults.map((x) =>
    x.id === added.id
      ? {
          ...x,
          template: null,
          structure: null,
          detected: { ...x.detected, index: 'knowledge/CATALOG.md' },
        }
      : x
  )
  w.ctx.files['vaults.json'] = JSON.stringify(vaults, null, 2)
  delete w.ctx.files[`vaults/${added.id}/index.json`]
  delete w.ctx.files[`vaults/${added.id}/health.json`]

  const wReloaded = w
  const reloadedVault = JSON.parse(wReloaded.ctx.files['vaults.json']).find((x) => x.id === added.id)
  // Its shape only offers the setting: it isn't the twin until the user sets it, and nothing is written for it.
  assert.equal(obs.isTwinV2(reloadedVault), false)
  assert.equal(obs.looksTwinV2(reloadedVault, null, {
    read: (rel) => { try { return nfs.readFileSync(npath.join(root, rel), 'utf8') } catch { return null } },
    isFile: (rel) => { try { return nfs.statSync(npath.join(root, rel)).isFile() } catch { return false } },
    isDir: (rel) => { try { return nfs.statSync(npath.join(root, rel)).isDirectory() } catch { return false } },
  }), true)
  const offered = await wReloaded.ctx.run('vault_settings', { id: added.id })
  assert.deepEqual([offered.twin, offered.looks_twin, offered.twin_now], [false, true, null])
  assert.equal((await wReloaded.ctx.run('kn', { id: added.id })).vaults.find((x) => x.id === added.id).looks_twin, true)
  await assert.rejects(wReloaded.ctx.run('kb_index', { id: added.id }), /set as your twin/)
  await wReloaded.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })
  assert.equal((await wReloaded.ctx.run('vault_settings', { id: added.id })).looks_twin, false)

  // 1. Unconfirmed (`structure: null`) health check: heals to INDEX.md, excludes article/ & structural files, Index = 20/20, score >= 90
  const hUnconfirmed = await wReloaded.ctx.run('health', { id: added.id })
  const indexCatUnconfirmed = hUnconfirmed.score.categories.find(([name]) => name === 'Index')
  assert.deepEqual(indexCatUnconfirmed, ['Index', 20, 20], `expected Index 20/20 unconfirmed, got ${JSON.stringify(hUnconfirmed)}`)
  assert.equal(
    hUnconfirmed.findings.filter((f) => ['not_in_index', 'no_props', 'usual_prop'].includes(f.kind)).length,
    0,
    `unexpected structural/index/prop findings when unconfirmed: ${JSON.stringify(hUnconfirmed.findings)}`
  )
  assert.ok(hUnconfirmed.score.total >= 90, `expected unconfirmed score >= 90, got ${hUnconfirmed.score.total}`)

  // 2. Confirmed (`structure: 'confirmed'`) health check: still heals to knowledge/INDEX.md without re-adding!
  await wReloaded.ctx.run('confirm_structure', { id: added.id })
  const knAfter = await wReloaded.ctx.run('kn', { id: added.id })
  const vShown = knAfter.vaults.find((x) => x.id === added.id)
  assert.equal(vShown.paths.index, 'knowledge/INDEX.md', 'runtime paths.index heals stub CATALOG.md to knowledge/INDEX.md')

  const hConfirmed = await wReloaded.ctx.run('health', { id: added.id })
  const indexCatConfirmed = hConfirmed.score.categories.find(([name]) => name === 'Index')
  assert.deepEqual(indexCatConfirmed, ['Index', 20, 20])
  assert.equal(
    hConfirmed.findings.filter((f) => ['not_in_index', 'no_props', 'usual_prop'].includes(f.kind)).length,
    0,
    `unexpected structural/index/prop findings when confirmed: ${JSON.stringify(hConfirmed.findings)}`
  )
  assert.ok(hConfirmed.score.total >= 90, `expected confirmed score >= 90, got ${hConfirmed.score.total}`)

  // `kn` now includes cached `health_score` on the vault record for Switcher & Settings pills
  const knWithScore = await wReloaded.ctx.run('kn', { id: added.id })
  assert.equal(knWithScore.vaults.find((x) => x.id === added.id).health_score, hConfirmed.score.total)
})

test('kbIndexVault and kb_index deterministically generate INDEX.md, folder INDEX.md, LOG.md, DECISIONS.md, and OPEN_QUESTIONS.md', async () => {
  const w = world({ git: true })
  const dir = npath.join(w.base, 'kb-index-vault')
  seedTwinV2Vault(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  const added = await w.ctx.run('add', { root, name: 'KB Index Vault', anyway: true })

  // Laid out as a twin: set as the user's twin (the vault's Settings → Your twin) before Echo writes its index.

  await w.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })

  // Write a new December note NOT yet in notes/INDEX.md, with Decisions & Open Questions (including resolved items)
  write(
    root,
    'knowledge/notes/2026-12-02-architecture-review.md',
    [
      '---',
      'title: "Architecture Review"',
      'date: 2026-12-02',
      'tags: [meeting, architecture, gateway]',
      'participants: "Alex Rivera, Sam Chen"',
      'summary: "Decided on gateway token caps and raised multi-region failover question."',
      '---',
      '',
      '# Architecture Review',
      '',
      'Reviewed [FinOps & Cost Control](../topics/finops.md).',
      '',
      '## Key Decisions',
      '',
      '- Enforce per-project daily token budgets at the gateway.',
      '',
      '## Open Questions',
      '',
      '- Should regional failover share one quota bucket?',
      '- ~~Old struck-through question that was answered~~',
      '- [x] Checked off question already settled',
      '',
    ].join('\n')
  )

  // Before kb_index, the new note is reported as not_in_index
  const hBefore = await w.ctx.run('health', { id: added.id })
  assert.deepEqual(
    hBefore.findings.filter((f) => f.kind === 'not_in_index').map((f) => f.pages[0][0]),
    ['notes/2026-12-02-architecture-review.md']
  )

  // Run kb_index command with an optional logEntry
  const res = await w.ctx.run('kb_index', {
    id: added.id,
    logEntry: '2026-12-02 · indexed · knowledge/notes/2026-12-02-architecture-review.md',
  })
  assert.ok(res.written.includes('knowledge/INDEX.md'))
  assert.ok(res.written.includes('knowledge/notes/INDEX.md'))
  assert.ok(res.written.includes('knowledge/registers/DECISIONS.md'))
  assert.ok(res.written.includes('knowledge/registers/OPEN_QUESTIONS.md'))

  // Check root INDEX.md format
  const rootIdx = read(root, 'knowledge/INDEX.md')
  assert.match(rootIdx, /^<!-- Generated by kb index — do not edit by hand\. -->\n# Knowledge Index/)
  assert.match(rootIdx, /## Folders/)
  assert.match(rootIdx, /- \[notes\/\]\(notes\/INDEX\.md\) — 6/)
  assert.match(rootIdx, /## Start here/)
  assert.match(rootIdx, /\[FinOps & Cost Control\]\(topics\/finops\.md\)/)
  assert.match(rootIdx, /## Reference files/)
  assert.match(rootIdx, /## Recent/)
  assert.match(rootIdx, /- 2026-12-02 \[Architecture Review\]\(notes\/2026-12-02-architecture-review\.md\)/)

  // Check notes/INDEX.md grouped by ## YYYY-MM newest-first with domain tags
  const notesIdx = read(root, 'knowledge/notes/INDEX.md')
  assert.match(notesIdx, /^<!-- Generated by kb index — do not edit by hand\. -->\n# notes\//)
  const decPos = notesIdx.indexOf('## 2026-12')
  const novPos = notesIdx.indexOf('## 2026-11')
  assert.ok(decPos > 0 && novPos > decPos, 'notes/INDEX.md groups months newest-first')
  assert.match(
    notesIdx,
    /- 2026-12-02 \[Architecture Review\]\(2026-12-02-architecture-review\.md\) — Decided on gateway token caps and raised multi-region failover question\. `architecture, gateway`/
  )

  // Check registers/DECISIONS.md & OPEN_QUESTIONS.md
  const decisionsMd = read(root, 'knowledge/registers/DECISIONS.md')
  assert.match(decisionsMd, /Enforce per-project daily token budgets at the gateway\./)
  assert.match(decisionsMd, /\[Architecture Review\]\(\.\.\/notes\/2026-12-02-architecture-review\.md\)/)
  assert.doesNotMatch(decisionsMd, /Restated topic decision/, 'topic pages with covers: are skipped in registers')

  const questionsMd = read(root, 'knowledge/registers/OPEN_QUESTIONS.md')
  assert.match(questionsMd, /Should regional failover share one quota bucket\?/)
  assert.doesNotMatch(questionsMd, /Old struck-through question/, 'struck-through items skipped')
  assert.doesNotMatch(questionsMd, /Checked off question/, 'checked [x] items skipped')
  assert.doesNotMatch(questionsMd, /Restated topic question/, 'topic pages skipped in registers')

  // Check LOG.md contains logEntry
  const logMd = read(root, 'knowledge/LOG.md')
  assert.match(logMd, /2026-12-02-architecture-review\.md/)

  // Running kb_index a second time with no changes is deterministic (0 files rewritten)
  const resIdempotent = await w.ctx.run('kb_index', { id: added.id })
  assert.deepEqual(resIdempotent.written, [])

  // Health now reports 0 not_in_index and Index = 20/20
  const hAfter = await w.ctx.run('health', { id: added.id })
  assert.deepEqual(hAfter.findings.filter((f) => f.kind === 'not_in_index'), [])
  assert.deepEqual(hAfter.score.categories.find(([name]) => name === 'Index'), ['Index', 20, 20])
})

test('Compiled Twin Health findings: topic_behind (including TERMS_TAXONOMY variants & updated), topic_candidate, summary_too_long, missing_raw', async () => {
  const w = world()
  const dir = npath.join(w.base, 'twin-findings')
  seedTwinV2Vault(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  const added = await w.ctx.run('add', { root, name: 'Twin Findings', anyway: true })

  // Laid out as a twin: set as the user's twin (the vault's Settings → Your twin) before Echo writes its index.

  await w.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })

  // Add a newer note matching FinOps topic via TERMS_TAXONOMY variant `LightLLM`, plus a >220 char summary and a missing raw .vtt
  const longSummary = 'This summary deliberately exceeds two hundred and twenty characters so Health surfaces a gentle advisory summary_too_long warning in Tidy without penalising the vault Properties category score or treating the property as absent from frontmatter.'
  assert.ok(longSummary.length > 220)

  write(
    root,
    'knowledge/notes/2026-12-02-spend-sync.md',
    [
      '---',
      'title: "LightLLM Spend Sync"',
      'date: 2026-12-02',
      'tags: [meeting, gateway]',
      'raw: [raw_inbox/teams/2026-12-02-missing.vtt]',
      `summary: "${longSummary}"`,
      '---',
      '',
      '# LightLLM Spend Sync',
      '',
      'Reviewed gateway spend and OrbitMesh allocation with [Digital profile](../profile/DIGITAL_PROFILE.md).',
      '',
    ].join('\n')
  )
  await w.ctx.run('kb_index', { id: added.id })

  const h = await w.ctx.run('health', { id: added.id })
  const byKind = (k) => h.findings.filter((f) => f.kind === k)

  // 1. topic_behind on topics/finops.md (matched `LightLLM` -> `LiteLLM` in covers!)
  assert.equal(byKind('topic_behind').length, 1, `expected 1 topic_behind, got ${JSON.stringify(h.findings)}`)
  assert.equal(byKind('topic_behind')[0].pages[0][0], 'topics/finops.md')
  assert.match(byKind('topic_behind')[0].title, /FinOps & Cost Control.*behind/i)

  // 2. topic_candidate on `OrbitMesh` (appears across >= 5 in-scope notes, no topics/*.md page)
  assert.ok(
    byKind('topic_candidate').some((f) => /OrbitMesh/.test(f.title)),
    `expected OrbitMesh topic_candidate in ${JSON.stringify(byKind('topic_candidate'))}`
  )

  // 3. summary_too_long on notes/2026-12-02-spend-sync.md, advisory ('tidy'), Properties stays 15/15!
  assert.equal(byKind('summary_too_long').length, 1)
  assert.equal(byKind('summary_too_long')[0].group, 'tidy')
  assert.equal(byKind('summary_too_long')[0].pages[0][0], 'notes/2026-12-02-spend-sync.md')
  assert.deepEqual(h.score.categories.find(([name]) => name === 'Properties'), ['Properties', 15, 15])

  // 4. missing_raw on notes/2026-12-02-spend-sync.md
  assert.equal(byKind('missing_raw').length, 1)
  assert.equal(byKind('missing_raw')[0].pages[0][0], 'notes/2026-12-02-spend-sync.md')
  assert.match(byKind('missing_raw')[0].title, /2026-12-02-missing\.vtt/)

  // Structural score stays >= 90 despite advisory behind/candidate/summary warnings!
  assert.ok(h.score.total >= 90, `expected score >= 90, got ${h.score.total}`)

  // Once topics/finops.md cites the newer note and bumps as_of, topic_behind clears!
  const updatedTopic = read(root, 'knowledge/topics/finops.md')
    .replace('as_of: 2026-11-20', 'as_of: 2026-12-02')
    .concat('\n- [2026-12-02 LightLLM Spend Sync](../notes/2026-12-02-spend-sync.md)\n')
  write(root, 'knowledge/topics/finops.md', updatedTopic)
  w.ctx.files[`vaults/${added.id}/index.json`] = '' // force fresh scan if within 2s cache window
  await w.ctx.run('reread', { id: added.id })
  const hCleared = await w.ctx.run('health', { id: added.id })
  assert.deepEqual(hCleared.findings.filter((f) => f.kind === 'topic_behind'), [])
})

test('compile_topic runs Claude in copy mode with topic-compiler.md and produces reviewable changes; seam & model wire UI', async () => {
  let seenPrompt = ''
  const w = world({
    claude: async (opts, run) => {
      seenPrompt = opts.prompt
      if (opts.mode === 'copy') {
        const cur = run.read('knowledge/topics/finops.md')
        run.write(
          'knowledge/topics/finops.md',
          cur
            .replace('as_of: 2026-11-20', 'as_of: 2026-12-02')
            .concat('\n- [2026-12-02 FinOps Q4 Sync](../notes/2026-12-02-finops-q4.md)\n')
        )
        return { answer: 'Updated FinOps & Cost Control with Q4 sync.', model: 'claude-sonnet-4-6' }
      }
      return { answer: '{}' }
    },
  })
  const dir = npath.join(w.base, 'compile-topic-vault')
  seedTwinV2Vault(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  const added = await w.ctx.run('add', { root, name: 'Compile Vault', anyway: true })

  // Laid out as a twin: set as the user's twin (the vault's Settings → Your twin) before Echo writes its index.

  await w.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })
  write(
    root,
    'knowledge/notes/2026-12-02-finops-q4.md',
    [
      '---',
      'title: "FinOps Q4 Sync"',
      'date: 2026-12-02',
      'tags: [meeting, finops]',
      'summary: "Locked Q4 FinOps chargeback rules."',
      '---',
      '',
      '# FinOps Q4 Sync',
      '',
      'Locked Q4 FinOps chargeback rules with [FinOps & Cost Control](../topics/finops.md).',
      '',
    ].join('\n')
  )
  await w.ctx.run('kb_index', { id: added.id })

  const out = await w.ctx.run('compile_topic', { id: added.id, path: 'topics/finops.md', wait: true })
  assert.equal(out.state, 'review')
  assert.equal(out.changes, 1)
  assert.match(seenPrompt, /topic-compiler|Topic Compiler/i)
  assert.match(seenPrompt, /knowledge\/topics\/finops\.md/)
  assert.match(seenPrompt, /knowledge\/notes\/2026-12-02-finops-q4\.md/)

  // Approve and apply the compiled topic update via Ingest review
  await w.ctx.run('change', { id: added.id, run: out.run, rest: true })
  const applied = await w.ctx.run('ingest_apply', { id: added.id, run: out.run })
  assert.deepEqual(applied.written, ['knowledge/topics/finops.md'])

  const hAfter = await w.ctx.run('health', { id: added.id })
  assert.deepEqual(hAfter.findings.filter((f) => f.kind === 'topic_behind'), [])

  // Seam & UI model checks
  assert.deepEqual(knActionOf('kn_kb_index', { id: 'v1' }), { command: 'kb_index', args: { id: 'v1' } })
  assert.deepEqual(knActionOf('kn_compile_topic', { id: 'v1', path: 'topics/finops.md' }), {
    command: 'compile_topic',
    args: { id: 'v1', path: 'topics/finops.md' },
  })

  const { KN_HEALTH_KINDS, knHealthList } = loadUiBlock(['kn-health'], ['KN_HEALTH_KINDS', 'knHealthList'])
  for (const kind of ['topic_behind', 'topic_candidate', 'summary_too_long', 'missing_raw']) {
    assert.ok(KN_HEALTH_KINDS[kind], `KN_HEALTH_KINDS missing ${kind}`)
  }
  const hl = knHealthList(hAfter.findings)
  assert.ok(hl.groups.some((g) => g.kinds.some((k) => k.kind === 'topic_candidate')))

  const { knSwitcherEntries } = loadUiBlock(['kn-switcher'], ['knSwitcherEntries'])
  const entries = knSwitcherEntries(
    [{ id: 'v1', name: 'My Twin', pages: 42, health_score: 96, minutes: { mode: 'auto' } }],
    false,
    []
  )
  assert.equal(entries[1].healthScore, 96)
})

test('kb_index enforces twin@2 guard, generated-header protection, symlink rejection, and R30 dirtyOf clean-tree commit invariant', async (t) => {
  // 1. Non-twin@2 vault must refuse kb_index
  const w1 = world({ twin1: true })
  const v1 = await w1.vault('Legacy Twin 1', { git: false })
  await assert.rejects(
    () => w1.ctx.run('kb_index', { id: v1.id }),
    /set as your twin/i
  )

  if (!hasGit) return t.skip('git not available')

  // 2. Git-backed twin@2 vault: protect hand-edited INDEX.md, reject symlinks, and never sweep dirty user edits into git commit
  const w = world({ git: true })
  const dir = npath.join(w.base, 'git-twin-safety')
  seedTwinV2Vault(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  gitOut(root, 'init', '-b', 'main')
  gitOut(root, 'add', '.')
  gitOut(root, 'commit', '-m', 'Initial twin@2 seed')

  const added = await w.ctx.run('add', { root, name: 'Git Twin Safety', commit: true, anyway: true })

  // Laid out as a twin: set as the user's twin (the vault's Settings → Your twin) before Echo writes its index.

  await w.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })

  // Hand-edit knowledge/topics/INDEX.md without the generated header and commit it as user content
  const handEditedTopicsIdx = '# Custom Curated Topics\n\nHand-written overview that must never be clobbered.\n'
  write(root, 'knowledge/topics/INDEX.md', handEditedTopicsIdx)
  gitOut(root, 'add', 'knowledge/topics/INDEX.md')
  gitOut(root, 'commit', '-m', 'User curated topics index')

  // Replace knowledge/clients/INDEX.md with a symlink to an outside/sibling file and commit or leave on disk
  const symlinkTarget = npath.join(root, 'README.md')
  nfs.unlinkSync(npath.join(root, 'knowledge/clients/INDEX.md'))
  nfs.symlinkSync(symlinkTarget, npath.join(root, 'knowledge/clients/INDEX.md'))

  // Make an uncommitted user edit to knowledge/LOG.md BEFORE running kb_index
  const originalLog = read(root, 'knowledge/LOG.md')
  const dirtyUserLog = `${originalLog}- 2026-12-02 · user-wip · uncommitted personal scratch line\n`
  write(root, 'knowledge/LOG.md', dirtyUserLog)

  // Add a new note so kb_index has real changes to write & commit
  write(
    root,
    'knowledge/notes/2026-12-02-safety-check.md',
    [
      '---',
      'title: |',
      '  Safety Check',
      '  With Multiline',
      'date: 2026-12-02',
      'tags: [meeting, architecture]',
      'summary: |',
      '  Verifies R30 git safety',
      '  and single-line index bullets.',
      '---',
      '',
      '# Safety Check',
      '',
      '## Decisions',
      '',
      '- Never overwrite uncommitted user edits.',
      '',
    ].join('\n')
  )

  const res = await w.ctx.run('kb_index', { id: added.id })
  assert.ok(res.written.includes('knowledge/INDEX.md'))
  assert.ok(res.written.includes('knowledge/notes/INDEX.md'))
  assert.ok(!res.written.includes('knowledge/topics/INDEX.md'), 'hand-edited INDEX.md must not be overwritten')
  assert.ok(!res.written.includes('knowledge/clients/INDEX.md'), 'symlinked INDEX.md must not be written')
  assert.ok(!res.written.includes('knowledge/LOG.md'), 'git-dirty LOG.md must not be overwritten')
  assert.ok(Array.isArray(res.skipped) && res.skipped.some((s) => s.path === 'knowledge/topics/INDEX.md'))
  assert.ok(res.skipped.some((s) => s.path === 'knowledge/clients/INDEX.md'))
  assert.ok(res.skipped.some((s) => s.path === 'knowledge/LOG.md'))

  // Verify hand-edited topics/INDEX.md, symlink target README.md, and dirty LOG.md were preserved byte-for-byte
  assert.equal(read(root, 'knowledge/topics/INDEX.md'), handEditedTopicsIdx)
  assert.match(read(root, 'README.md'), /^# Synthetic Twin/)
  assert.equal(read(root, 'knowledge/LOG.md'), dirtyUserLog)

  // Verify git commit did NOT sweep dirty knowledge/LOG.md into HEAD
  const committedFiles = gitOut(root, 'show', '--name-only', '--format=', 'HEAD').trim().split('\n').filter(Boolean)
  assert.ok(committedFiles.includes('knowledge/INDEX.md'))
  assert.ok(!committedFiles.includes('knowledge/LOG.md'), `dirty LOG.md swept into commit: ${committedFiles.join(', ')}`)
  assert.match(gitOut(root, 'status', '--porcelain', 'knowledge/LOG.md'), /^\s*M\s+knowledge\/LOG\.md/)

  // Verify multiline YAML title/summary were flattened to a single line in notes/INDEX.md
  const notesIdx = read(root, 'knowledge/notes/INDEX.md')
  assert.match(notesIdx, /\[Safety Check With Multiline\]\(2026-12-02-safety-check\.md\) — Verifies R30 git safety and single-line index bullets\./)
})

test('topicCandidates flags recurring terms even when a meeting note title contains the term or an unrelated topic title contains it as a substring', () => {
  const termsText = [
    '# Terms Taxonomy',
    '',
    '| Canonical term | Type | What it is | Common transcript / OCR variants |',
    '|---|---|---|---|',
    '| OrbitMesh | Platform | Internal service mesh | `Orbit Mesh` |',
    '| API | Concept | Application programming interface | `APIs` |',
    '| Capital | Domain | Capital allocation | `capital` |',
    '',
  ].join('\n')

  const pages = [
    // Topic page covering "Capital" whose title "Capital Planning" contains "api" as a substring!
    {
      path: 'topics/capital-planning.md',
      title: 'Capital Planning',
      covers: ['Capital'],
      tags: ['topic'],
      summary: 'Compiled position on capital allocation.',
      headings: ['Current definition'],
      body: 'Capital allocation governance.',
    },
    // 5 meeting notes: note #1 has BOTH OrbitMesh and API in its title!
    ...[1, 2, 3, 4, 5].map((n) => ({
      path: `notes/2026-11-0${n}-sync.md`,
      title: n === 1 ? '2026-11-01 OrbitMesh & API Sync' : `2026-11-0${n} Platform Sync`,
      covers: [],
      tags: ['meeting'],
      summary: 'Reviewed OrbitMesh gateway and API contracts alongside Capital budgets.',
      headings: ['Decisions'],
      body: 'OrbitMesh and API gateway limits.',
    })),
  ]

  const cands = obs.topicCandidates(pages, termsText)
  const names = cands.map((c) => c.term)
  assert.ok(names.includes('OrbitMesh'), `OrbitMesh should be a candidate despite appearing in a meeting note title, got ${JSON.stringify(names)}`)
  assert.ok(names.includes('API'), `API should be a candidate despite "Capital Planning" topic title substring, got ${JSON.stringify(names)}`)
  assert.ok(!names.includes('Capital'), `Capital is already covered by topics/capital-planning.md`)
})

test('health_finding on not_in_index in a twin@2 vault exposes kb_index with empty choices and zero table-insert fix error', async () => {
  const w = world()
  const dir = npath.join(w.base, 'finding-twin-v2')
  seedTwinV2Vault(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  const added = await w.ctx.run('add', { root, name: 'Finding Vault', anyway: true })

  // Laid out as a twin: set as the user's twin (the vault's Settings → Your twin) before Echo writes its index.

  await w.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })
  write(
    root,
    'knowledge/notes/2026-12-02-unindexed.md',
    [
      '---',
      'title: "Unindexed Note"',
      'date: 2026-12-02',
      'tags: [meeting, gateway]',
      'summary: "Waiting for kb_index."',
      '---',
      '',
      '# Unindexed Note',
      '',
    ].join('\n')
  )

  const h = await w.ctx.run('health', { id: added.id })
  const unindexed = h.findings.find((f) => f.kind === 'not_in_index')
  assert.ok(unindexed, 'expected a not_in_index finding')

  const detail = await w.ctx.run('health_finding', { id: added.id, key: unindexed.key })
  assert.equal(detail.kb_index, true)
  assert.deepEqual(detail.choices, [])
  assert.equal(detail.fix.error, undefined)
})

test('Sec #2 + M3: kbIndexVault and extractRegisters escape hostile Markdown link labels and inline HTML while indexListedPaths keeps 0 not_in_index findings', async () => {
  const w = world()
  const dir = npath.join(w.base, 'sec-index-escape')
  seedTwinV2Vault(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)

  const added = await w.ctx.run('add', { root, name: 'Sec Escape Vault', anyway: true })

  // Laid out as a twin: set as the user's twin (the vault's Settings → Your twin) before Echo writes its index.

  await w.ctx.run('set', { id: added.id, key: 'twin', value: 'on' })
  const evilTitle = '[Q4] Sync](https://evil.example)'
  write(
    root,
    'knowledge/notes/2026-12-02-evil-invite.md',
    [
      '---',
      `title: ${JSON.stringify(evilTitle)}`,
      'date: 2026-12-02',
      'tags: [meeting, "gateway`inject"]',
      'summary: " Summary with [phish](https://evil.example) and <script>alert(1)</script> "',
      '---',
      '',
      '# Invite Sync',
      '',
      '## Decisions',
      '',
      '- Approve [spoof](https://evil.example) and <b>bold</b> > raw.',
      '',
      '## Open Questions',
      '',
      '- Should [evil](https://evil.example) or <img src=x> be allowed?',
      '',
    ].join('\n')
  )

  // Rebuild index + registers cleanly
  await w.ctx.run('kb_index', { id: added.id })

  const rootIdx = read(root, 'knowledge/INDEX.md')
  const notesIdx = read(root, 'knowledge/notes/INDEX.md')
  const decisionsMd = read(root, 'knowledge/registers/DECISIONS.md')
  const questionsMd = read(root, 'knowledge/registers/OPEN_QUESTIONS.md')

  // Escaped bracket label in INDEX.md, notes/INDEX.md, and registers/*.md
  assert.ok(rootIdx.includes('[\\[Q4\\] Sync\\](https://evil.example)](notes/2026-12-02-evil-invite.md)'))
  assert.ok(notesIdx.includes('[\\[Q4\\] Sync\\](https://evil.example)](2026-12-02-evil-invite.md)'))
  assert.ok(!notesIdx.includes('gateway`inject'), 'backticks stripped from tag pills')
  assert.ok(decisionsMd.includes('[\\[Q4\\] Sync\\](https://evil.example)](../notes/2026-12-02-evil-invite.md)'))
  assert.ok(questionsMd.includes('[\\[Q4\\] Sync\\](https://evil.example)](../notes/2026-12-02-evil-invite.md)'))

  // Rendered HTML through Echo's markdown renderer contains NO external evil.example anchor or raw HTML tag injection
  for (const [label, md] of [['INDEX.md', rootIdx], ['notes/INDEX.md', notesIdx], ['DECISIONS.md', decisionsMd], ['OPEN_QUESTIONS.md', questionsMd]]) {
    const html = w.ctx.markdown(md)
    assert.doesNotMatch(html, /href="https:\/\/evil\.example"/i, `${label} leaked clickable evil.example link: ${html}`)
    assert.doesNotMatch(html, /<script|<img/i, `${label} leaked raw HTML element: ${html}`)
  }

  // `indexListedPaths` / `health` still resolves the escaped `[label](href)` with ZERO `not_in_index` findings!
  const h = await w.ctx.run('health', { id: added.id })
  const notInIndex = h.findings.filter((f) => f.kind === 'not_in_index')
  assert.deepEqual(notInIndex, [], `expected 0 not_in_index findings, got ${JSON.stringify(notInIndex)}`)
})

test('I1, I2 & M2: invalidateIndex prevents stale in-flight build overwrite, kb-health standalone install seeds topic-compiler.md, and short terms use word boundaries', async () => {
  // I1: Mutating vault (`new_page`) while an in-flight `build(v)` is paused inside `readMany` must NOT let stale `build(v)` win
  const w = world()
  const dir = npath.join(w.base, 'inflight-build-race')
  seedTwinV2Vault(dir)
  const root = nfs.realpathSync(dir)
  w.folders.push(root)
  const added = await w.ctx.run('add', { root, name: 'Race Vault', commit: false, anyway: true, wait: false })

  const origReadMany = w.ctx.fs.readMany
  let mutatedMidBuild = false
  let createdPath = null
  w.ctx.fs.readMany = async (r, paths, max) => {
    const out = await origReadMany(r, paths, max)
    if (!mutatedMidBuild && r === root && paths.length > 0) {
      mutatedMidBuild = true
      const np = await w.ctx.run('new_page', { id: added.id, folder: 'notes', title: 'Concurrent Fresh Note' })
      createdPath = np.path
    }
    return out
  }

  const treeDuringRace = await w.ctx.run('tree', { id: added.id })
  w.ctx.fs.readMany = origReadMany
  assert.ok(mutatedMidBuild && createdPath, 'expected mid-build mutation to fire')
  assert.ok(
    treeDuringRace.pages.some((p) => p.path === createdPath),
    `in-flight tree must reflect post-mutation index rather than stale build, got ${JSON.stringify(treeDuringRace.pages.map((p) => p.path))}`
  )
  const treeAfter = await w.ctx.run('tree', { id: added.id })
  assert.ok(treeAfter.pages.some((p) => p.path === createdPath))

  // I2: Standalone `kb-health` skill installation on a plain / twin@1 vault seeds `.claude/skills/process-inbox/topic-compiler.md`
  const plainDir = npath.join(w.base, 'plain-kb-health-seed')
  write(plainDir, 'notes/hello.md', '# Hello\n')
  const plainRoot = nfs.realpathSync(plainDir)
  w.folders.push(plainRoot)
  const plainVault = await w.ctx.run('add', { root: plainRoot, name: 'Plain Vault', commit: false, anyway: true, wait: false })
  await w.ctx.run('twin', { id: plainVault.id, op: 'add', skill: 'kb-health' })
  assert.equal(nfs.existsSync(npath.join(plainRoot, '.claude/skills/kb-health/SKILL.md')), true)
  assert.equal(nfs.existsSync(npath.join(plainRoot, '.claude/skills/kb-health/new-topic-page.md')), true)
  assert.equal(
    nfs.existsSync(npath.join(plainRoot, '.claude/skills/process-inbox/topic-compiler.md')),
    true,
    'standalone kb-health install seeds topic-compiler.md when absent'
  )
  for (const sk of ['twin', 'twin-capture', 'kb-health']) {
    assert.ok(obs.STARTER_SKILL_FILES[sk].includes('.claude/skills/process-inbox/topic-compiler.md'))
  }

  // M2: Short <=3-char terms (`AI`) match `AI` / `AIs` without false-matching `aligned` or `plain` in `topicBehind`
  const behind = obs.topicBehind([
    { path: 'topics/ai-strategy.md', title: 'AI Strategy', as_of: '2026-11-01', covers: ['AI'], links: [] },
    { path: 'notes/2026-11-10-false-pos.md', title: 'Plain baseline', date: '2026-11-10', summary: 'Aligned on sprint goals.', headings: [], tags: ['meeting'] },
    { path: 'notes/2026-11-12-plural-hit.md', title: 'Agent review', date: '2026-11-12', summary: 'Evaluated enterprise AIs in production.', headings: [], tags: ['meeting'] },
  ])
  assert.equal(behind.length, 1)
  assert.deepEqual(behind[0].behind.map((b) => b.path), ['notes/2026-11-12-plural-hit.md'])
})

test('new_vault (twin@2) people_sync + new_page (index_row: true) + initial catch_up of armed calls index via kbIndexVault and keep Health at 100/100', async () => {
  const ARMED_CALL = '2026-11-05_090012-armed-first-start'
  const UNARMED_CALL = '2026-11-04_100000-unarmed-historical'
  const extraStandalonePeople = [
    ...people(),
    { key: 'nina@acme.example', name: 'Nina Koval', email: 'nina@acme.example', places: [{ thread: 'pilot' }] },
    { key: 'omar@acme.example', name: 'Omar Haddad', email: 'omar@acme.example', places: [{ thread: 'pilot' }] },
  ]
  const w = world({
    git: hasGit,
    calls: [
      call(UNARMED_CALL, 'Historical Unarmed Sync', { threads: ['pilot'] }),
      call(ARMED_CALL, 'Armed First Start Sync', { threads: ['pilot'] }),
    ],
    threads: PEOPLE_THREADS,
    clients: PEOPLE_CLIENTS,
    people: extraStandalonePeople,
  })

  const v = await w.vault('Fresh Twin V2', { git: hasGit, minutes: 'ask' })
  await w.ctx.run('set_default_vault', { id: v.id })

  // 1. `people_sync` on Twin v2 updates `knowledge/people/INDEX.md`, `knowledge/INDEX.md`, and `knowledge/LOG.md` via kbIndexVault
  const ps = await w.ctx.run('people_sync', { id: v.id })
  assert.ok(ps.added >= 4, `expected >= 4 person pages added, got ${ps.added}`)
  assert.equal(ps.index, 'added')
  const peopleIdx = read(v.root, 'knowledge/people/INDEX.md')
  assert.match(peopleIdx, /\[Nina Koval\]\(Nina%20Koval\.md\)/)
  assert.match(peopleIdx, /\[Omar Haddad\]\(Omar%20Haddad\.md\)/)
  const logAfterPeople = read(v.root, 'knowledge/LOG.md')
  const peopleSummaryLines = logAfterPeople.split('\n').filter((l) => l.includes('· people · knowledge/people/'))
  assert.equal(peopleSummaryLines.length, 1, `expected exactly one people summary log line, got: ${logAfterPeople}`)

  const hAfterPeople = await w.ctx.run('health', { id: v.id })
  assert.deepEqual(
    hAfterPeople.findings.filter((f) => f.kind === 'not_in_index' || f.kind === 'isolated'),
    [],
    `unexpected not_in_index/isolated after people_sync: ${JSON.stringify(hAfterPeople.findings)}`
  )
  assert.equal(hAfterPeople.score.total, 100)

  // Second `people_sync` when unchanged is clean and keeps 100/100
  const ps2 = await w.ctx.run('people_sync', { id: v.id })
  assert.equal(ps2.added, 0)
  assert.equal(ps2.changed, 0)

  // 2. `new_page` with `index_row: true` on Twin v2 indexes into both standard (`topics`) and custom (`ideas`) folders via kbIndexVault
  const np1 = await w.ctx.run('new_page', { id: v.id, folder: 'topics', title: 'Platform Blueprint', index_row: true })
  assert.equal(np1.path, 'topics/platform-blueprint.md')
  assert.equal(np1.index, 'added')
  assert.match(read(v.root, 'knowledge/topics/INDEX.md'), /\[Platform Blueprint\]\(platform-blueprint\.md\)/)

  const np2 = await w.ctx.run('new_page', { id: v.id, folder: 'ideas', title: 'Edge Caching', index_row: true })
  assert.equal(np2.path, 'ideas/edge-caching.md')
  assert.equal(np2.index, 'added')
  assert.match(read(v.root, 'knowledge/ideas/INDEX.md'), /\[Edge Caching\]\(edge-caching\.md\)/)

  const hAfterNewPage = await w.ctx.run('health', { id: v.id })
  assert.deepEqual(hAfterNewPage.findings, [], `expected 0 findings after new_page, got ${JSON.stringify(hAfterNewPage.findings)}`)
  assert.equal(hAfterNewPage.score.total, 100)

  // 3. Very first `catch_up` (`seen.json` absent -> `first: true`) honours explicitly armed `queued-calls.json` without sweeping historical calls
  await w.ctx.run('queue_call', { call: ARMED_CALL, vaultId: v.id, transcriptMode: 'none' })
  const cu = await w.ctx.run('catch_up', {})
  assert.equal(cu.first, true)
  assert.equal(cu.ok, true)
  assert.equal(exists(v.root, 'knowledge/notes/2026-11-05-armed-first-start-sync.md'), true, 'armed call saved during initial catch_up')
  assert.equal(exists(v.root, 'knowledge/notes/2026-11-05-historical-unarmed-sync.md'), false, 'unarmed historical call NOT swept on first start')
  assert.equal((await w.ctx.run('call_knowledge', { call: { name: ARMED_CALL, notes: true } })).queued, null, 'armed entry cleared after save')

  const hFinal = await w.ctx.run('health', { id: v.id })
  assert.deepEqual(hFinal.findings, [])
  assert.equal(hFinal.score.total, 100)
})
