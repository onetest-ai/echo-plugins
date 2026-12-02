import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as nfs from 'node:fs'
import * as npath from 'node:path'
import { execFileSync } from 'node:child_process'
import * as obs from '../../plugins/obsidian/main.js'
import { knTwinInstall, knTwinRemove } from '../../plugins/obsidian/model.js'
import { knReadOf } from '../../plugins/obsidian/seam.js'
import { createKnowledge } from '../../plugins/obsidian/view.js'
import { SKILL_KEYS, hiddenOk, inSkills, skillMdProblem } from '../helpers/echo-rules.mjs'
import { world, read, write, exists, PKG, hasGit, gitOut } from './world.mjs'

const walkFiles = (dir, base = '') => {
  const out = []
  for (const e of nfs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git') continue
    const rel = base ? `${base}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...walkFiles(npath.join(dir, e.name), rel))
    else out.push(rel)
  }
  return out.sort()
}

const EXPECTED_TWIN_V2_FILES = [
  '.claude/skills/kb-health/SKILL.md',
  '.claude/skills/kb-health/new-topic-page.md',
  '.claude/skills/process-inbox/SKILL.md',
  '.claude/skills/process-inbox/meeting-note-writer.md',
  '.claude/skills/process-inbox/topic-compiler.md',
  '.claude/skills/twin-capture/SKILL.md',
  '.claude/skills/twin/SKILL.md',
  'AGENTS.md',
  'CLAUDE.md',
  'README.md',
  'gitignore',
  'knowledge/.obsidian/app.json',
  'knowledge/.obsidian/templates.json',
  'knowledge/GUIDE.md',
  'knowledge/INDEX.md',
  'knowledge/LOG.md',
  'knowledge/TAG_TAXONOMY.md',
  'knowledge/TERMS_TAXONOMY.md',
  'knowledge/activities/INDEX.md',
  'knowledge/clients/INDEX.md',
  'knowledge/media/INDEX.md',
  'knowledge/notes/INDEX.md',
  'knowledge/people/INDEX.md',
  'knowledge/profile/DIGITAL_PROFILE.md',
  'knowledge/profile/INDEX.md',
  'knowledge/registers/DECISIONS.md',
  'knowledge/registers/OPEN_QUESTIONS.md',
  'knowledge/templates/meeting-note.md',
  'knowledge/templates/page.md',
  'knowledge/templates/topic-page.md',
  'knowledge/topics/INDEX.md',
  'raw_inbox/README.md',
].sort()

const FORBIDDEN_TERMS = [
  /\bvadym\b/i,
  /\bvlasenko\b/i,
  /\bepam\b/i,
  /\bcodemie\b/i,
  /\borion180\b/i,
  /\bhyperfactory\b/i,
  /\bmeetily\b/i,
  /\btovpeko\b/i,
  /\blevyankov\b/i,
  /\bshandrokha\b/i,
]

test('TWIN is twin@2, echo-plugin.json is 1.3.0, and starter/twin ships exact Compiled Twin v2 file set', async () => {
  assert.equal(obs.TWIN, 'twin@2')
  assert.ok(Array.isArray(obs.STARTER_FILES), 'STARTER_FILES exported')
  assert.deepEqual([...obs.STARTER_FILES].sort(), EXPECTED_TWIN_V2_FILES)

  const manifest = JSON.parse(nfs.readFileSync(npath.join(PKG, 'echo-plugin.json'), 'utf8'))
  assert.equal(manifest.version, '1.3.0')
  assert.equal(manifest.echo, '>=0.10.7')

  const onDisk = walkFiles(npath.join(PKG, 'starter/twin'))
  assert.deepEqual(onDisk, EXPECTED_TWIN_V2_FILES)

  const w = world()
  const listed = (await w.ctx.run('starter_files')).slice().sort()
  assert.deepEqual(listed, EXPECTED_TWIN_V2_FILES)
})

test('starter/twin has zero personal/EPAM terms, valid hiddenOk paths, and SKILL_KEYS-only scalar frontmatter', () => {
  const starterRoot = npath.join(PKG, 'starter/twin')
  const files = walkFiles(starterRoot)

  for (const rel of files) {
    const target = obs.twinTarget(rel)
    assert.equal(hiddenOk(target, false), true, `hiddenOk file: ${target}`)
    const parts = target.split('/')
    for (let i = 1; i < parts.length; i++) {
      const dir = parts.slice(0, i).join('/')
      if (dir.split('/').some((c) => c.startsWith('.'))) {
        assert.equal(hiddenOk(dir, true), true, `hiddenOk folder: ${dir}`)
      }
    }

    const text = nfs.readFileSync(npath.join(starterRoot, rel), 'utf8')
    for (const re of FORBIDDEN_TERMS) {
      assert.equal(re.test(text), false, `${rel} must not match ${re}`)
    }

    if (inSkills(target)) {
      assert.equal(skillMdProblem(text), null, `${target} must pass Echo skillMdProblem`)
    }

    if (target.startsWith('.claude/skills/') && target.endsWith('/SKILL.md')) {
      const [raw] = obs.fmSplit(text)
      assert.notEqual(raw, null, `${target} must have YAML frontmatter`)
      for (const line of raw.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        assert.equal(/^[ \t]/.test(line), false, `${target} frontmatter line must be scalar: ${line}`)
        const idx = line.indexOf(':')
        assert.ok(idx > 0, `${target} invalid frontmatter line: ${line}`)
        const key = line.slice(0, idx)
        const val = line.slice(idx + 1).trim()
        assert.ok(SKILL_KEYS.includes(key), `${target} disallowed frontmatter key: ${key}`)
        assert.equal(val.startsWith('['), false, `${target} inline list forbidden on ${key}`)
        assert.equal(val.startsWith('{'), false, `${target} inline map forbidden on ${key}`)
      }
    }
  }

  const topicTpl = nfs.readFileSync(npath.join(starterRoot, 'knowledge/templates/topic-page.md'), 'utf8')
  assert.match(topicTpl, /^## Position$/m, 'topic-page.md uses generic ## Position heading')
})

test('new_vault (preset: twin) writes twin@2 tree, substitutes placeholders, detects INDEX.md & LOG.md, and scores 100 on Health', async () => {
  const w = world({ me: { name: 'Alex Morgan', email: 'alex@example.org' } })
  const dir = npath.join(w.base, 'compiled-twin')
  nfs.mkdirSync(dir, { recursive: true })
  w.folders.push(dir)

  const r = await w.ctx.run('new_vault', {
    name: 'Alex Twin',
    folder: nfs.realpathSync(dir),
    preset: 'twin',
    git: false,
    minutes: 'auto',
  })

  assert.equal(r.written, EXPECTED_TWIN_V2_FILES.length)
  assert.deepEqual(r.left_out, [])

  const writtenFiles = walkFiles(dir)
  assert.deepEqual(
    writtenFiles,
    EXPECTED_TWIN_V2_FILES.map((p) => (p === 'gitignore' ? '.gitignore' : p)).sort()
  )

  // Obsolete twin@1 files are absent
  for (const old of ['log.md', 'knowledge/CATALOG.md', 'knowledge/action-items/README.md', 'knowledge/notes/README.md', 'knowledge/people/README.md']) {
    assert.equal(exists(dir, old), false, `${old} must not exist in twin@2`)
  }

  // Placeholders substituted everywhere; Obsidian {{title}} / {{date:...}} preserved in templates
  for (const rel of writtenFiles) {
    assert.equal(read(dir, rel).includes('{{vault.'), false, `${rel} still contains {{vault.*}}`)
  }
  assert.ok(read(dir, 'README.md').startsWith('# Alex Twin\n'))
  assert.ok(read(dir, 'knowledge/profile/DIGITAL_PROFILE.md').includes('**Name:** Alex Morgan'))
  assert.ok(read(dir, 'knowledge/INDEX.md').startsWith('<!-- Generated by kb index'))
  assert.ok(read(dir, 'knowledge/templates/topic-page.md').includes('{{title}}'))

  // Vault record and detected structure
  const rec = JSON.parse(w.ctx.files['vaults.json']).find((x) => x.id === r.id)
  assert.equal(rec.template, 'twin@2')
  assert.equal(rec.detected.pages, 'knowledge')
  assert.equal(rec.detected.index, 'knowledge/INDEX.md')
  assert.equal(rec.detected.notes, 'knowledge/notes')
  assert.equal(rec.detected.notes_count, 0)
  assert.equal(rec.detected.templates, 'knowledge/templates')
  assert.equal(rec.detected.log, 'knowledge/LOG.md')
  assert.equal(rec.detected.sources, 'raw_inbox')
  assert.deepEqual(
    rec.detected.skills.map((s) => s.name).sort(),
    ['kb-health', 'process-inbox', 'twin', 'twin-capture']
  )

  // Fresh twin@2 vault scores 100 on code health checks with zero false-positive findings
  const h = await w.ctx.run('health', { id: r.id })
  assert.deepEqual(h.findings, [])
  assert.equal(h.score.total, 100)
})

test('.gitignore tracks raw_inbox text files (.vtt, .txt, .md, .json) while ignoring binaries', { skip: !hasGit }, async () => {
  const w = world({ git: true })
  const v = await w.vault('Git twin', { git: true })
  assert.equal(v.git, 'committed')

  const gi = read(v.root, '.gitignore')
  for (const pat of ['raw_inbox/**', '!raw_inbox/**/*.vtt', '!raw_inbox/**/*.txt', '!raw_inbox/**/*.md', '!raw_inbox/**/*.json']) {
    assert.ok(gi.includes(pat), `.gitignore missing ${pat}`)
  }

  write(v.root, 'raw_inbox/teams/2026-12-02-sync.vtt', 'WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n')
  write(v.root, 'raw_inbox/echo/2026-12-02-call.txt', 'Speaker: hello\n')
  write(v.root, 'raw_inbox/manual/2026-12-02-capture.md', '# Capture\n')
  write(v.root, 'raw_inbox/teams/2026-12-02-meta.json', '{"ok":true}\n')
  write(v.root, 'raw_inbox/teams/2026-12-02-video.mp4', 'binary-mp4')
  write(v.root, 'raw_inbox/audio.m4a', 'binary-m4a')
  write(v.root, 'raw_inbox/slides.pptx', 'binary-pptx')
  write(v.root, '.claude/settings.local.json', '{}')
  write(v.root, 'knowledge/.obsidian/workspace.json', '{}')

  const isIgnored = (rel) => {
    try {
      execFileSync('git', ['check-ignore', '-q', rel], { cwd: v.root })
      return true
    } catch {
      return false
    }
  }

  for (const trackedText of [
    'raw_inbox/README.md',
    'raw_inbox/teams/2026-12-02-sync.vtt',
    'raw_inbox/echo/2026-12-02-call.txt',
    'raw_inbox/manual/2026-12-02-capture.md',
    'raw_inbox/teams/2026-12-02-meta.json',
    '.claude/skills/twin/SKILL.md',
    '.claude/skills/twin-capture/SKILL.md',
    '.claude/skills/kb-health/SKILL.md',
    '.claude/skills/kb-health/new-topic-page.md',
    '.claude/skills/process-inbox/SKILL.md',
    '.claude/skills/process-inbox/meeting-note-writer.md',
    '.claude/skills/process-inbox/topic-compiler.md',
    'knowledge/.obsidian/app.json',
    'knowledge/.obsidian/templates.json',
  ]) {
    assert.equal(isIgnored(trackedText), false, `${trackedText} must NOT be git-ignored`)
  }

  for (const ignoredBin of [
    'raw_inbox/teams/2026-12-02-video.mp4',
    'raw_inbox/audio.m4a',
    'raw_inbox/slides.pptx',
    '.claude/settings.local.json',
    'knowledge/.obsidian/workspace.json',
  ]) {
    assert.equal(isIgnored(ignoredBin), true, `${ignoredBin} MUST be git-ignored`)
  }
})

test('skill management supports all 3 Twin skills (twin, twin-capture, kb-health) plus process-inbox companion files', async () => {
  const w = world()
  const plain = npath.join(w.base, 'plain-vault')
  write(plain, 'knowledge/INDEX.md', '<!-- Generated by kb index — do not edit by hand. -->\n# Knowledge Index\n')
  write(plain, 'knowledge/notes/2026-12-01-kickoff.md', '---\ntitle: Kickoff\ndate: 2026-12-01\ntags: [meeting]\nsummary: "Kickoff."\n---\n# Kickoff\n')
  w.folders.push(plain)
  const added = await w.ctx.run('add', { root: nfs.realpathSync(plain), name: 'Plain', wait: false })

  // Add all 3 Twin skills into a vault that lacks them
  for (const sk of ['twin', 'twin-capture', 'kb-health']) {
    const res = await w.ctx.run('twin', { id: added.id, op: 'add', skill: sk })
    assert.equal(res.path, `.claude/skills/${sk}/SKILL.md`)
    assert.equal(exists(plain, `.claude/skills/${sk}/SKILL.md`), true)
    await assert.rejects(w.ctx.run('twin', { id: added.id, op: 'add', skill: sk }), new RegExp(`already has a ${sk} skill`))
  }
  assert.equal(exists(plain, '.claude/skills/kb-health/new-topic-page.md'), true, 'kb-health companion prompt written')

  // Add process-inbox and verify companion prompts are written too
  await w.ctx.run('ingest_skill', { id: added.id })
  assert.equal(exists(plain, '.claude/skills/process-inbox/SKILL.md'), true)
  assert.equal(exists(plain, '.claude/skills/process-inbox/meeting-note-writer.md'), true)
  assert.equal(exists(plain, '.claude/skills/process-inbox/topic-compiler.md'), true)

  await w.ctx.run('reread', { id: added.id })

  // Global Claude Code preview + install/remove tracking for all 3 Twin skills
  assert.deepEqual(
    knReadOf('api/kn/plain/twin-text?skill=twin-capture&name=my-capture&reserve=1'),
    { command: 'twin_text', args: { id: 'plain', skill: 'twin-capture', name: 'my-capture', reserve: true } }
  )

  const installedGlobal = new Map()
  const claude = {
    installSkill: async (name, text) => {
      assert.equal(skillMdProblem(text), null, `global ${name} passes skillMdProblem`)
      installedGlobal.set(name, text)
    },
    removeSkill: async (name) => { installedGlobal.delete(name) },
  }
  const call = (cmd, args) => w.ctx.run(cmd, args)

  for (const sk of ['twin', 'twin-capture', 'kb-health']) {
    const t = await w.ctx.run('twin_text', { id: added.id, skill: sk, reserve: true })
    assert.equal(skillMdProblem(t.text), null)
    assert.ok(t.text.includes(nfs.realpathSync(plain)), `${sk} global copy makes vault paths absolute`)
    await knTwinInstall({ claude, call, vault: added.id, skill: sk, name: t.name, text: t.text, reservedAt: t.reserved_at })
  }

  const st = await w.ctx.run('vault_settings', { id: added.id })
  assert.equal(st.global_twin, 'plain-twin')
  assert.deepEqual(
    st.twin_skills.map((x) => [x.skill, x.has_in_vault, x.global_name]),
    [
      ['twin', true, 'plain-twin'],
      ['twin-capture', true, 'twin-capture'],
      ['kb-health', true, 'kb-health'],
    ]
  )

  // Removing twin-capture leaves twin and kb-health intact
  await knTwinRemove({ claude, call, vault: added.id, skill: 'twin-capture', name: 'twin-capture' })
  const stAfter = await w.ctx.run('vault_settings', { id: added.id })
  assert.deepEqual(
    stAfter.twin_skills.map((x) => [x.skill, x.global_name]),
    [
      ['twin', 'plain-twin'],
      ['twin-capture', null],
      ['kb-health', 'kb-health'],
    ]
  )
})

test('main.js has zero import statements and view.js renders Settings → Skills rows for all 3 Twin skills', async () => {
  const mainSrc = nfs.readFileSync(npath.join(PKG, 'main.js'), 'utf8')
  assert.equal(/^\s*import\b/m.test(mainSrc), false, 'plugins/obsidian/main.js must contain zero import statements')

  const w = world()
  const v = await w.vault('My twin')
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
    call: (cmd, args) => w.ctx.run(cmd, args),
  }
  try {
    kv = await createKnowledge(clientCtx, { render: () => { html = kv.view() } })
    kv.route({ vault: v.id, tab: 'settings', path: '' })
    await kv.load()
    html = kv.view()
    assert.match(html, /Use \/twin from any Claude Code session/)
    assert.match(html, /Use \/twin-capture from any Claude Code session/)
    assert.match(html, /Use \/kb-health from any Claude Code session/)
  } finally {
    for (const fn of unloads) fn()
  }
})

