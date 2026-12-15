import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { assertSkillId } from '../server/utils/agents'
import { importBundle, importZip } from '../server/utils/skill-transfer'
import { readSkillDetail } from '../server/utils/skill-store'

let fakeHome: string
let realHome: string

beforeAll(() => {
  realHome = process.env.HOME!
  fakeHome = mkdtempSync(join(tmpdir(), 'skillmgr-home-'))
  process.env.HOME = fakeHome
})
afterAll(() => {
  process.env.HOME = realHome
  rmSync(fakeHome, { recursive: true, force: true })
})

/** Builds a zip entry with the Unix symlink mode bit set. */
function symlinkEntry(name: string, target: string): Uint8Array {
  const data = strToU8(target)
  const zip = zipSync({ [name]: data })
  // Patch the central directory's external attributes: Unix host + S_IFLNK.
  const view = new DataView(zip.buffer)
  for (let i = 0; i < zip.length - 4; i++) {
    if (view.getUint32(i, true) === 0x02014b50) {
      view.setUint16(i + 4, 3 << 8, true) // version made by: Unix
      view.setUint32(i + 38, (0o120777 << 16) >>> 0, true)
    }
  }
  return zip
}

describe('input validation', () => {
  it('rejects path-like skill ids', () => {
    expect(() => assertSkillId('../x')).toThrow()
    expect(() => assertSkillId('a/b')).toThrow()
    expect(() => assertSkillId('a..b')).toThrow()
    expect(() => assertSkillId('trailing.')).toThrow()
    expect(() => assertSkillId('x'.repeat(65))).toThrow()
    expect(assertSkillId('valid-id_1.2')).toBe('valid-id_1.2')
  })
})

describe('import safety', () => {
  it('rejects archives containing symlinks', () => {
    const zip = symlinkEntry('evil/notes.md', '/etc/passwd')
    expect(() => importZip(zip, ['global'], true)).toThrow(/Symlinks/)
    expect(existsSync(join(fakeHome, '.agents/skills/evil'))).toBe(false)
  })

  it('rejects archives that expand too far', () => {
    const zip = zipSync({ 'bomb/SKILL.md': strToU8('---\nname: bomb\n---\n'), 'bomb/big.bin': new Uint8Array(101 * 1024 * 1024) }, { level: 1 })
    expect(() => importZip(zip, ['global'], true)).toThrow(/too much data/)
  })

  it('keeps tags and extra frontmatter when importing a JSON bundle', () => {
    importBundle({
      version: 1,
      exportedAt: new Date().toISOString(),
      skills: [{
        id: 'json-import',
        name: 'JSON Import',
        description: 'from json',
        frontmatter: { name: 'JSON Import', description: 'from json', license: 'MIT', compatibility: 'claude' },
        content: 'Body',
        tags: ['one', 'two']
      }]
    }, ['global'], true)

    const detail = readSkillDetail('global', 'json-import')!
    expect(detail.tags).toEqual(['one', 'two'])
    expect(detail.license).toBe('MIT')
    expect(detail.frontmatter.compatibility).toBe('claude')
    expect(readFileSync(join(detail.path, 'SKILL.md'), 'utf8')).toContain('x-skillmgr-tags')
  })
})
