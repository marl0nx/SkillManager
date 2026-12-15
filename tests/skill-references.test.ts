import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applySkillFiles, saveSkill } from '../server/utils/skill-ops'
import { extractReferences, normalizeReference, resolveReferences } from '../server/utils/skill-references'
import { readSkillDetail } from '../server/utils/skill-store'

describe('skill references', () => {
  it('extracts relative paths from markdown', () => {
    const content = 'See `references/guide.md` and [scripts](scripts/run.sh) plus ./references/shared/a.md and (references/other.md).'
    expect(extractReferences(content)).toEqual(['references/guide.md', 'scripts/run.sh', 'references/shared/a.md', 'references/other.md'])
  })

  it('keeps bare file names out of the reference list', () => {
    expect(extractReferences('Update SKILL.md and ../outside.md and references/../x.md')).toEqual([])
  })

  it('rejects traversal and absolute paths', () => {
    expect(normalizeReference('../secret.txt')).toBeNull()
    expect(normalizeReference('references/../../etc/passwd')).toBeNull()
    expect(normalizeReference('/etc/passwd')).toBeNull()
    expect(normalizeReference('references/guide.md')).toBe('references/guide.md')
  })

  it('resolves references against the skill folder and flags missing ones', () => {
    const dir = mkdtempSync(join(tmpdir(), 'skillmgr-refs-'))
    mkdirSync(join(dir, 'references'), { recursive: true })
    writeFileSync(join(dir, 'references', 'guide.md'), '# Guide')
    const refs = resolveReferences('Use `references/guide.md` and `references/missing.md`.', dir)
    expect(refs).toEqual([
      { path: 'references/guide.md', exists: true, sizeBytes: 7 },
      { path: 'references/missing.md', exists: false, sizeBytes: 0 }
    ])
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('skill files', () => {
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

  it('saves supporting files with the skill and exposes them as references', () => {
    saveSkill({
      name: 'Ref Demo',
      description: 'Has references',
      content: 'Read `references/guide.md` first.',
      targets: ['global', 'claude'],
      files: [{ path: 'references/guide.md', content: '# Guide' }]
    })

    const detail = readSkillDetail('claude', 'ref-demo')!
    expect(detail.references).toEqual([{ path: 'references/guide.md', exists: true, sizeBytes: 7 }])
    expect(detail.files).toContain('references/guide.md')
    expect(readFileSync(join(fakeHome, '.agents/skills/ref-demo/references/guide.md'), 'utf8')).toBe('# Guide')
  })

  it('updates and deletes supporting files without touching SKILL.md', () => {
    saveSkill({
      name: 'Ref Demo',
      description: 'Has references',
      content: 'Read `references/guide.md` first.',
      targets: ['global'],
      files: [{ path: 'references/guide.md', content: '# Guide v2' }, { path: 'scripts/run.sh', content: 'echo hi' }]
    })
    const dir = join(fakeHome, '.agents/skills/ref-demo')
    expect(readFileSync(join(dir, 'references/guide.md'), 'utf8')).toBe('# Guide v2')
    expect(existsSync(join(dir, 'scripts/run.sh'))).toBe(true)

    applySkillFiles(dir, [{ path: 'scripts/run.sh' }])
    expect(existsSync(join(dir, 'scripts/run.sh'))).toBe(false)
    expect(existsSync(join(dir, 'scripts'))).toBe(false)
    expect(existsSync(join(dir, 'SKILL.md'))).toBe(true)
  })
})
