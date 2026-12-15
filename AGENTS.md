# AGENTS.md

Instructions for AI agents working in this repository.

## Git workflow

- `main` is protected: only the maintainer pushes to `main`. Agents never push, merge or commit to `main`.
- Work happens on a branch: `dev` for integration, or `feat/<topic>`, `fix/<topic>`, `chore/<topic>`, `docs/<topic>`, `ref/<topic>`.
- Branch from `dev` (or `main` when `dev` does not exist yet) and push your branch to `origin`.
- Commit messages follow Conventional Commits: `feat: …`, `fix: …`, `chore: …`, `docs: …`, `refactor: …`, `test: …`.
- Before committing: `bun run lint`, `bun run typecheck`, `bun run test`.
- When a feature branch is finished and merged into `dev` (or its work is fully done), delete it yourself: locally with `git branch -d <branch>` and remotely with `git push origin --delete <branch>`. Never delete `main` or `dev`.

## Versioning

- Releases are git tags `vMAJOR.MINOR.PATCH`, starting at `v0.1.0`.
- Patch (`v0.1.1`): small fixes, typos, tweaks, dependency bumps.
- Minor (`v0.2.0`): new features or larger changes.
- Major (`v1.0.0`): breaking or very large changes — only when the maintainer decides.
- The version lives in `package.json` and must match the tag. Bump it on a `chore/release-vX.Y.Z` branch before tagging.
- Tag the commit that is merged to `main`, then push the tag: `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`.

## Runtime and tooling

- Use **bun** as runtime and package manager: `bun install`, `bun run dev`, `bun run build`, `bun test`.
- Never add a `package-lock.json` or `pnpm-lock.yaml`; `bun.lock` is the only lockfile.
- Node.js is only needed by Nuxt internals; run everything through `bun`.
- Lint with `bun run lint`, typecheck with `bun run typecheck`, tests with `bun run test`.

## Architecture

- `shared/types.ts` holds the types shared between UI, API and CLI. Change them once there.
- `server/utils/` is the domain layer. Every function is plain TypeScript and testable without Nitro:
  - `agents.ts`: agent registry (paths, ids, validation, slugify)
  - `skill-file.ts`: SKILL.md parsing/serialising (YAML frontmatter + markdown body)
  - `skill-store.ts`: read-only listing and detail views
  - `skill-ops.ts`: write operations (save, place, sync, remove)
  - `skill-install.ts`: git clone, SKILL.md discovery, external installs
  - `sources.ts`: skills.sh + agenticskills.io search and resolution
  - `skill-transfer.ts`: export/import bundles and zips
  - `runtime-state.ts`: heartbeat lifecycle for `skillmgr open`
- `server/api/` routes are thin: validate input, call one utility, return the result.
- `app/` is the Nuxt UI (Nuxt 4 structure: pages/components/composables under `app/`).
  - Data access goes through `useSkills()`, `useAgents()`, `useHeartbeat()`.
  - `SkillEditor`, `SkillSyncDialog`, `SkillCard`, `AgentBadge` are the reusable pieces.
- `server/cli/index.ts` is the CLI (`bin/skillmgr`). It starts the server, opens the browser and
  relies on page heartbeats to stop when the page closes.

## Filesystem is the only store

- No database. Skill metadata lives in `SKILL.md` frontmatter.
- Tags are stored under the `x-skillmgr-tags` frontmatter key; never strip it when editing.
- Global skills live in `~/.agents/skills/<id>`. Agent directories get symlinks to that folder.
- Agent directories: `.claude/skills`, `.config/opencode/skills`, `.codex/skills`, `.cursor/skills`,
  `.windsurf/skills`, `.cline/skills`, `.gemini/skills`, `.copilot/skills` (all under `$HOME`).
- Writing a skill must never destroy extra files (scripts, references, assets) in its folder.
- Always validate ids with `assertSkillId` and agents with `assertAgentId` before touching paths.

## Conventions

- No semicolons, single quotes, 2-space indent, `1tbs` braces, no trailing commas (see eslint config).
- UI copy is English, concise, no emojis; icons come from Lucide via `UIcon` (`i-lucide-*`).
- Prefer small composables and components over large pages; extract shared logic to `server/utils` or `app/composables`.
- Errors from the API use `createError({ statusCode, statusMessage })`.
- Tests live in `tests/` and run against a temporary `$HOME` (see `tests/skill-ops.test.ts`).

## Known dependency patches

`scripts/patch-deps.mjs` runs in `postinstall`. It patches `mlly` (file URL resolution under bun)
and `nuxt` (component unimport map). Do not remove it; keep the patches idempotent.

## Commands

```bash
bun run dev          # Nuxt dev server on http://localhost:4321
bun run cli -- open  # start the managed session (closes when the tab closes)
bun run cli -- list  # list skills in the terminal
bun run build        # production build into .output
bun run test         # vitest
bun run lint         # eslint
bun run typecheck    # nuxt typecheck
```
