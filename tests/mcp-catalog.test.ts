import { describe, expect, it } from 'vitest'
import { extractCatalogArray, parseConfigs } from '../server/utils/mcp-catalog'

describe('mcp catalog snippet parsing', () => {
  it('extracts the server array from the JS chunk', () => {
    const chunk = `...s=[{slug:"notion",name:"Notion",isOfficial:!0,author:{name:"Notion"},tags:["a","b"]},{slug:"demo",name:"Demo",trustLevel:'verified',description:'It\\'s a demo',isOfficial:!1}],47163)...`
    const servers = extractCatalogArray(chunk) as Array<{ slug: string, isOfficial: boolean, trustLevel?: string, description?: string }>
    expect(servers).toHaveLength(2)
    expect(servers[0]).toMatchObject({ slug: 'notion', isOfficial: true })
    expect(servers[1]).toMatchObject({ slug: 'demo', trustLevel: 'verified', description: 'It\'s a demo', isOfficial: false })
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
