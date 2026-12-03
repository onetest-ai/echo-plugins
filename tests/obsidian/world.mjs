// The Knowledge plugin's step-4 tests' world: the plugin over made-up Echo data (echo-data.mjs) in Echo's shapes, vaults
// made from the twin preset in temp folders, git isolated from the user's settings.
import * as nfs from 'node:fs'
import * as npath from 'node:path'
import * as os from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { apply } from '../../plugins/obsidian/main.js'
import { fakeCtx } from '../helpers/fake-ctx.mjs'
import { echoData, MINUTES } from './echo-data.mjs'

export const PKG = fileURLToPath(new URL('../../plugins/obsidian', import.meta.url))
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' }
export const hasGit = (() => { try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true } catch { return false } })()
export const gitOut = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Sam Rivera', '-c', 'user.email=sam@acme.example', '-c', 'commit.gpgsign=false', ...args], { cwd, env: GIT_ENV, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf8')
export const tmp = () => nfs.realpathSync(nfs.mkdtempSync(npath.join(os.tmpdir(), 'kn-min-')))
export const write = (root, rel, text) => { const p = npath.join(root, rel); nfs.mkdirSync(npath.dirname(p), { recursive: true }); nfs.writeFileSync(p, text) }
export const read = (root, rel) => nfs.readFileSync(npath.join(root, rel), 'utf8')
export const exists = (root, rel) => nfs.existsSync(npath.join(root, rel))

export const PROFILES = { default: 'system', profiles: [{ id: 'system', name: 'Claude Code (as configured)' }, { id: 'client-x', name: 'Client X' }] }

const TWIN1_CATALOG = `# Knowledge Catalog

> Last update: 2026-01-01

## Profile

| File | Description |
|------|-------------|
| [DIGITAL_PROFILE.md](profile/DIGITAL_PROFILE.md) | Digital profile |

## Topics

| File | Description | Date Added |
|------|-------------|------------|

## Activities

| File | Description | Date Added |
|------|-------------|------------|

## Clients

| File | Description | Date Added |
|------|-------------|------------|

## People

| File | Description | Date Added |
|------|-------------|------------|

## Notes

| File | Description | Date Added |
|------|-------------|------------|

## Media

| File | Description | Date Added |
|------|-------------|------------|

## Action Items

| File | Description | Date Added |
|------|-------------|------------|
`

function writeTwin1Fixture(dir, name) {
  write(dir, '.gitignore', '.DS_Store\nThumbs.db\nknowledge/.obsidian/workspace*.json\nknowledge/.obsidian/cache\nknowledge/.trash/\n.staging/\n')
  write(dir, 'AGENTS.md', `# AGENTS.md — ${name}\n`)
  write(dir, 'CLAUDE.md', '# CLAUDE.md\n\n@AGENTS.md\n')
  write(dir, 'README.md', `# ${name}\n`)
  write(dir, 'log.md', '# Log\n\n- 2026-01-01 · created · the vault\n')
  write(dir, 'raw_inbox/README.md', '# raw_inbox\n')
  write(dir, 'knowledge/.obsidian/app.json', '{"alwaysUpdateLinks":true,"newLinkFormat":"relative","useMarkdownLinks":true,"newFileLocation":"current"}\n')
  write(dir, 'knowledge/.obsidian/templates.json', '{"folder":"templates"}\n')
  write(dir, 'knowledge/CATALOG.md', TWIN1_CATALOG)
  write(dir, 'knowledge/TAG_TAXONOMY.md', '# Tag Taxonomy\n\n```\nmeeting, concept, reference, analysis, client, media, task\n```\n')
  write(dir, 'knowledge/TERMS_TAXONOMY.md', '# Terms Taxonomy\n')
  write(dir, 'knowledge/profile/DIGITAL_PROFILE.md', '---\ntitle: Digital profile\ndate: 2026-01-01\ntags: [reference]\nsummary: "Profile"\n---\n\n# Digital profile\n')
  write(dir, 'knowledge/notes/README.md', '# Notes\n')
  write(dir, 'knowledge/people/README.md', '# People\n')
  write(dir, 'knowledge/templates/meeting-note.md', '# Meeting\n')
  write(dir, 'knowledge/templates/page.md', '# Page\n')
}

/** The plugin over made-up Echo data; `vault(name, {git, minutes, commit})` makes one from the twin preset in a folder
 *  of its own (as the picker would give it), or seeds a synthetic `twin@1` (`CATALOG.md` + `log.md`) fixture when `twin1` is true. */
export function world({ calls = [], threads = [], clients = [], people = [], mail = [], threadValues = {}, clientValues = {}, git = false, terminal = true, m365, web, settings = {}, me, claude, twin1 = false } = {}) {
  const base = tmp()
  const data = echoData({ calls, threads, clients, people, mail, me })
  const folders = []
  let next = null
  const ctx = fakeCtx({ id: 'obsidian', terminal, folders, disk: true, git, markdown: true, echo: data.read, threads: threadValues, clientValues, profiles: PROFILES, inbox: true, agent: true, sessions: true, hints: true, events: ['minutes_written', 'sources_changed'], pkg: PKG, pickFolder: () => next, m365, web, settings, claude })
  apply(ctx)
  const vault = async (name, { minutes = 'auto', git: g = false, commit } = {}) => {
    next = npath.join(base, name.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
    nfs.mkdirSync(next, { recursive: true })
    if (twin1) {
      const real = nfs.realpathSync(next)
      folders.push(real)
      writeTwin1Fixture(real, name)
      let gitState = 'off'
      if (g && hasGit) {
        gitOut(real, 'init', '-q', '--initial-branch=main')
        gitOut(real, 'add', '-A')
        gitOut(real, 'commit', '-q', '-m', 'Start the vault from Echo\'s twin starter')
        gitState = 'committed'
      }
      const r = await ctx.run('add', { root: real, name, minutes, commit: commit !== undefined ? !!commit : gitState === 'committed', anyway: true, wait: false })
      return { ...r, root: real, git: gitState }
    }
    const r = await ctx.run('new_vault', { name, git: g, minutes })
    if (commit !== undefined) await ctx.run('set', { id: r.id, key: 'commit', value: String(commit) })
    return { ...r, root: nfs.realpathSync(next) }
  }
  return { ctx, data, base, vault, folders }
}
export const call = (folder, title, { profile = 'system', notes = MINUTES, threads = [], ...rest } = {}) => ({ folder, title, profile, notes, threads, ...rest })

