/**
 * Types shared between the Nuxt UI, the API routes and the CLI.
 */

/** Every agent Skill Manager knows about. `global` is the cross-agent target. */
export type AgentId
  = | 'global'
    | 'claude'
    | 'opencode'
    | 'codex'
    | 'cursor'
    | 'windsurf'
    | 'cline'
    | 'gemini'
    | 'copilot'

export interface AgentInfo {
  id: AgentId
  name: string
  /** Path relative to the home directory. `null` for the global target (computed at runtime). */
  dir: string | null
  /** Whether the directory exists on disk right now. */
  installed: boolean
  /** Whether the directory is the canonical store symlinked by the agents. */
  canonical?: boolean
}

export type InstallMode = 'copy' | 'symlink'

export interface SkillFrontmatter {
  name?: string
  description?: string
  license?: string
  compatibility?: string
  [key: string]: unknown
}

export interface SkillSummary {
  /** Directory name, the stable identifier inside a location. */
  id: string
  name: string
  description: string
  license?: string
  /** Where the skill lives: a specific agent, or the global store. */
  agent: AgentId
  /** Absolute path of the skill directory (symlinks resolved). */
  path: string
  /** True when the entry is a symlink. */
  isSymlink: boolean
  /** Where the symlink points to, relative to the agents root, if it points into the store. */
  linkedTo?: string
  tags: string[]
  fileCount: number
  /** Number of files referenced from SKILL.md (e.g. references/*.md). */
  referenceCount: number
  /** Referenced files that do not exist in the skill folder. */
  missingReferences: number
  sizeBytes: number
  updatedAt: string
  /** Agents that currently have this skill installed (by id). */
  installedIn: AgentId[]
  /** Agents that have a *different* skill with the same id. */
  conflictsIn: AgentId[]
  source?: string
}

export interface SkillDetail extends SkillSummary {
  frontmatter: SkillFrontmatter
  content: string
  /** Every file in the skill folder, relative to it. */
  files: string[]
  /** Files referenced from SKILL.md that exist in the folder (e.g. references/…, scripts/…). */
  references: SkillReference[]
}

export interface SkillReference {
  /** Path relative to the skill folder, e.g. `references/shared/checklist.md`. */
  path: string
  /** Whether the target exists on disk. */
  exists: boolean
  sizeBytes: number
}

/** A supporting file (reference, script, asset) stored inside a skill folder. */
export interface SkillFile {
  /** Path relative to the skill folder, e.g. `references/guide.md`. */
  path: string
  content: string
}

export interface SkillFileWrite {
  path: string
  /** Omit to delete the file. */
  content?: string
}

export interface SkillInput {
  id?: string
  name: string
  description: string
  content: string
  tags?: string[]
  targets: AgentId[]
  /** Extra frontmatter fields to preserve, e.g. license. */
  frontmatter?: Record<string, unknown>
  /** Supporting files to create or update inside the skill folder. */
  files?: SkillFileWrite[]
}

export interface SyncInput {
  /** Skill id to sync. */
  id: string
  /** Agent whose copy is the source of truth. */
  from: AgentId
  targets: AgentId[]
  mode?: InstallMode
  /** Overwrite conflicting skills in target agents. */
  overwrite?: boolean
}

export interface SourceSkill {
  /** e.g. `anthropics/skills@frontend-design` for git, or an agenticskills slug. */
  ref: string
  name: string
  description: string
  author?: string
  repo?: string
  /** Directory inside the repo, when known. */
  subdir?: string
  /** Link to the skill page. */
  url?: string
  /** Popularity hint from the directory. */
  stars?: string
  category?: string
  source: 'skills.sh' | 'agenticskills' | 'git'
}

export interface InstallInput {
  ref: string
  source?: SourceSkill['source']
  /** Optional subdirectory inside the repository. */
  subdir?: string
  targets: AgentId[]
  mode?: InstallMode
  overwrite?: boolean
}

export interface ExportBundle {
  version: 1
  exportedAt: string
  skills: Array<{
    id: string
    name: string
    description: string
    frontmatter: SkillFrontmatter
    content: string
    files?: Record<string, string>
    tags: string[]
  }>
}

export interface ApiError {
  statusCode: number
  statusMessage: string
  message: string
}
