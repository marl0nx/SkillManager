import { describe, expect, it } from 'vitest'
import { extractConfigs, parseConfigs } from '../server/utils/mcp-catalog'

describe('mcp catalog snippet parsing', () => {
  it('extracts config blocks from the flight payload', () => {
    const payload = '{"label":"Claude Code · local (npx)","code":"claude mcp add demo -- npx -y demo-mcp"}'
    const html = '...\\"slug\\":\\"demo\\",\\"config\\":[' + payload.replace(/"/g, '\\"').replace(/\\/g, '\\\\') + ']\\"related\\":[]'
    const blocks = extractConfigs(html)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]!.label).toContain('local')
    expect(blocks[0]!.code).toBe('claude mcp add demo -- npx -y demo-mcp')
  })

  it('parses a JSON mcpServers block', () => {
    const blocks = [{ label: 'Claude', file: 'claude_desktop_config.json', code: '"mcpServers": { "demo": { "command": "npx", "args": ["-y", "demo-mcp"] } }' }]
    expect(parseConfigs('demo', blocks)).toEqual({ name: 'demo', transport: 'stdio', command: 'npx', args: ['-y', 'demo-mcp'] })
  })

  it('parses remote entries with headers and prefers local blocks', () => {
    const blocks = [
      { label: 'Claude Code · remote', code: 'claude mcp add --header "Authorization: Bearer KEY" --transport http demo https://example.com/mcp' },
      { label: 'Claude Code · local (npx)', code: 'claude mcp add --scope user demo -- npx -y demo-mcp --api-key KEY' }
    ]
    expect(parseConfigs('demo', blocks)).toEqual({ name: 'demo', transport: 'stdio', command: 'npx', args: ['-y', 'demo-mcp', '--api-key', 'KEY'] })
    expect(parseConfigs('demo', [blocks[0]!])).toEqual({ name: 'demo', transport: 'http', url: 'https://example.com/mcp', headers: { Authorization: 'Bearer KEY' } })
  })

  it('ignores snippets that are not server configs', () => {
    expect(parseConfigs('demo', [{ label: 'Setup CLI', code: 'npx ctx7 setup' }])).toBeUndefined()
  })
})
