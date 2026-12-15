import { describe, expect, it } from 'vitest'
import { parseSkillFile, publicFrontmatter, serializeSkillFile } from '../server/utils/skill-file'

describe('skill file', () => {
  it('parses frontmatter, body and tags', () => {
    const raw = `---\nname: demo\ndescription: A demo skill\nx-skillmgr-tags:\n  - design\n  - ui\n---\n\n# Demo\n\nBody text.\n`
    const parsed = parseSkillFile(raw)
    expect(parsed.frontmatter.name).toBe('demo')
    expect(parsed.content).toBe('# Demo\n\nBody text.\n')
    expect(parsed.tags).toEqual(['design', 'ui'])
    expect(publicFrontmatter(parsed.frontmatter)['x-skillmgr-tags']).toBeUndefined()
  })

  it('treats a file without frontmatter as body', () => {
    const parsed = parseSkillFile('# Just markdown\n')
    expect(parsed.frontmatter).toEqual({})
    expect(parsed.content).toBe('# Just markdown\n')
  })

  it('round-trips through serialisation with name and description first', () => {
    const file = serializeSkillFile({
      frontmatter: { license: 'MIT', description: 'Desc', name: 'demo' },
      content: '# Body',
      tags: ['a', 'b']
    })
    expect(file.startsWith('---\nname: demo\ndescription: Desc\nlicense: MIT\nx-skillmgr-tags:')).toBe(true)
    const parsed = parseSkillFile(file)
    expect(parsed.frontmatter.name).toBe('demo')
    expect(parsed.tags).toEqual(['a', 'b'])
    expect(parsed.content).toBe('# Body\n')
  })
})
