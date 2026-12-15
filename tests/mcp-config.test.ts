import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listAllServers, listAgentServers } from '../server/utils/mcp-config'
import { removeServerEverywhere, saveServer, setServerDisabled, syncServer } from '../server/utils/mcp-ops'

let fakeHome: string
let realHome: string

beforeAll(() => {
  realHome = process.env.HOME!
  fakeHome = mkdtempSync(join(tmpdir(), 'skillmgr-home-'))
  process.env.HOME = fakeHome
  // Seed configs for the formats the agents use.
  writeFileSync(join(fakeHome, '.claude.json'), JSON.stringify({ mcpServers: { 'codegraph': { command: 'codegraph', args: ['serve', '--mcp'] }, 'lean-ctx': { command: '/opt/homebrew/bin/lean-ctx' } }, other: true }))
  mkdirSync(join(fakeHome, '.config/opencode'), { recursive: true })
  writeFileSync(join(fakeHome, '.config/opencode/opencode.json'), JSON.stringify({ mcp: { codegraph: { type: 'local', command: ['codegraph', 'serve', '--mcp'], enabled: true }, notion: { type: 'remote', url: 'https://mcp.notion.com/mcp' } }, model: 'x' }))
  mkdirSync(join(fakeHome, '.codex'), { recursive: true })
  writeFileSync(join(fakeHome, '.codex/config.toml'), 'model = "x"\n\n[mcp_servers.codegraph]\ncommand = "codegraph"\nargs = ["serve", "--mcp"]\n')
  mkdirSync(join(fakeHome, '.cline/data/settings'), { recursive: true })
  writeFileSync(join(fakeHome, '.cline/data/settings/cline_mcp_settings.json'), JSON.stringify({ mcpServers: { 'nuxt-mcp': { url: 'https://nuxt.com/mcp', type: 'streamableHttp', disabled: false } } }))
  mkdirSync(join(fakeHome, '.gemini'), { recursive: true })
  writeFileSync(join(fakeHome, '.gemini/settings.json'), JSON.stringify({ mcpServers: { codegraph: { command: 'codegraph', args: ['serve', '--mcp'] } } }))
})
afterAll(() => {
  process.env.HOME = realHome
  rmSync(fakeHome, { recursive: true, force: true })
})

describe('mcp config reading', () => {
  it('reads JSON, TOML and OpenCode formats', () => {
    const claude = listAgentServers('claude')
    expect(claude.map(s => s.name)).toEqual(['codegraph', 'lean-ctx'])
    expect(claude[0]).toMatchObject({ transport: 'stdio', command: 'codegraph', args: ['serve', '--mcp'] })

    const codex = listAgentServers('codex')
    expect(codex[0]).toMatchObject({ name: 'codegraph', transport: 'stdio', command: 'codegraph' })

    const opencode = listAgentServers('opencode')
    expect(opencode.find(s => s.name === 'notion')).toMatchObject({ transport: 'http', url: 'https://mcp.notion.com/mcp' })
    expect(opencode.find(s => s.name === 'codegraph')).toMatchObject({ transport: 'stdio', command: 'codegraph', args: ['serve', '--mcp'], disabled: false })

    const cline = listAgentServers('cline')
    expect(cline[0]).toMatchObject({ name: 'nuxt-mcp', transport: 'http', disabled: false, hasEnabledFlag: true })
  })

  it('aggregates servers by name across agents', () => {
    const all = listAllServers()
    const codegraph = all.find(s => s.name === 'codegraph')!
    expect(codegraph.installedIn).toEqual(['claude', 'opencode', 'codex', 'gemini'])
    expect(codegraph.conflictsIn).toEqual([])
    expect(all.find(s => s.name === 'notion')!.installedIn).toEqual(['opencode'])
  })
})

describe('mcp config writing', () => {
  it('writes a new server to multiple agents and keeps other config keys', () => {
    saveServer({ name: 'context7', transport: 'stdio', command: 'npx', args: ['-y', '@upstash/context7-mcp'], targets: ['claude', 'codex', 'opencode'] })
    const claude = JSON.parse(readFileSync(join(fakeHome, '.claude.json'), 'utf8'))
    expect(claude.other).toBe(true)
    expect(claude.mcpServers.context7.args).toEqual(['-y', '@upstash/context7-mcp'])
    const codex = readFileSync(join(fakeHome, '.codex/config.toml'), 'utf8')
    expect(codex).toContain('[mcp_servers.context7]')
    expect(codex).toContain('model = "x"')
    const opencode = JSON.parse(readFileSync(join(fakeHome, '.config/opencode/opencode.json'), 'utf8'))
    expect(opencode.model).toBe('x')
    expect(opencode.mcp.context7).toMatchObject({ type: 'local', command: ['npx', '-y', '@upstash/context7-mcp'] })
  })

  it('writes remote servers with the agent-specific URL field', () => {
    saveServer({ name: 'remote', transport: 'http', url: 'https://example.com/mcp', targets: ['windsurf', 'gemini', 'cline'] })
    const windsurf = JSON.parse(readFileSync(join(fakeHome, '.codeium/windsurf/mcp_config.json'), 'utf8'))
    expect(windsurf.mcpServers.remote.serverUrl).toBe('https://example.com/mcp')
    const gemini = JSON.parse(readFileSync(join(fakeHome, '.gemini/settings.json'), 'utf8'))
    expect(gemini.mcpServers.remote.httpUrl).toBe('https://example.com/mcp')
    const cline = JSON.parse(readFileSync(join(fakeHome, '.cline/data/settings/cline_mcp_settings.json'), 'utf8'))
    expect(cline.mcpServers.remote).toMatchObject({ url: 'https://example.com/mcp', type: 'http' })
  })

  it('toggles where a flag exists and refuses where it does not', () => {
    setServerDisabled('cline', 'nuxt-mcp', true)
    expect(listAgentServers('cline').find(s => s.name === 'nuxt-mcp')!.disabled).toBe(true)
    expect(() => setServerDisabled('claude', 'codegraph', true)).toThrow(/no enable\/disable flag/)
  })

  it('syncs entries to other agents and removes them everywhere', () => {
    const synced = syncServer('notion', 'opencode', ['cursor'])
    expect(synced).toEqual(['cursor'])
    expect(listAgentServers('cursor')[0]).toMatchObject({ name: 'notion', transport: 'http', url: 'https://mcp.notion.com/mcp' })

    const removed = removeServerEverywhere('notion')
    expect(removed).toEqual(['opencode', 'cursor'])
    expect(listAllServers().some(s => s.name === 'notion')).toBe(false)
  })

  it('refuses to overwrite an unparseable config', () => {
    writeFileSync(join(fakeHome, '.cursor/mcp.json'), '{ broken')
    expect(() => saveServer({ name: 'x', transport: 'stdio', command: 'x', targets: ['cursor'] })).toThrow(/Cannot parse/)
    expect(readFileSync(join(fakeHome, '.cursor/mcp.json'), 'utf8')).toBe('{ broken')
  })
})
