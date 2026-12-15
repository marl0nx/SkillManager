import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, existsSync, lstatSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listAllSkills, readSkillDetail } from '../server/utils/skill-store'
import { removeSkill, saveSkill, syncSkill } from '../server/utils/skill-ops'

/**
 * The store resolves paths from the home directory at call time, so we point
 * HOME at a temp folder for the duration of the suite.
 */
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

describe('skill store', () => {
  it('creates a global skill and symlinks it into agents', () => {
    saveSkill({
      name: 'Design Review',
      description: 'Review UI',
      content: '# Design',
      tags: ['design'],
      targets: ['global', 'claude', 'codex']
    })

    const detail = readSkillDetail('claude', 'design-review')!
    expect(detail.name).toBe('Design Review')
    expect(detail.isSymlink).toBe(true)
    expect(detail.linkedTo).toBe('design-review')
    expect(detail.tags).toEqual(['design'])
    expect(detail.installedIn).toEqual(['global', 'claude', 'codex'])

    const codexLink = join(fakeHome, '.codex/skills/design-review')
    expect(lstatSync(codexLink).isSymbolicLink()).toBe(true)
  })

  it('lists one entry per skill id and flags conflicts', () => {
    saveSkill({
      name: 'Solo',
      description: 'Claude only',
      content: 'v1',
      targets: ['claude']
    })
    // Same id, different content in another agent
    const other = join(fakeHome, '.cursor/skills/solo')
    mkdirSync(other, { recursive: true })
    writeFileSync(join(other, 'SKILL.md'), '---\nname: Solo\ndescription: Cursor only\n---\n\nv2\n')

    const skills = listAllSkills()
    const solo = skills.find(s => s.id === 'solo')!
    expect(solo.conflictsIn).toContain('cursor')
    expect(skills.filter(s => s.id === 'design-review')).toHaveLength(1)
  })

  it('syncs a skill to another agent and removes it', () => {
    const synced = syncSkill('solo', 'claude', ['gemini'])
    expect(synced).toEqual(['gemini'])
    expect(existsSync(join(fakeHome, '.gemini/skills/solo/SKILL.md'))).toBe(true)

    expect(removeSkill('gemini', 'solo')).toBe(true)
    expect(existsSync(join(fakeHome, '.gemini/skills/solo'))).toBe(false)
  })
})
