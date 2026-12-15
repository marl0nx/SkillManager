# Skill Manager

Local-first manager for AI agent skills. One place for the global skill store and every agent directory, with a CLI that opens a web UI for a single session and closes it again when the tab closes.

![Skills overview](docs/assets/skills.png)

Skills stay plain files: a folder with a `SKILL.md` (YAML frontmatter + Markdown). There is no database, no cloud and no lock-in.

## Features

- **All agents at a glance** – global store (`~/.agents/skills`) plus Claude Code, OpenCode, Codex, Cursor, Windsurf, Cline, Gemini CLI and GitHub Copilot.
- **Create and edit** skills with frontmatter, tags, license and a Markdown body. Extra files in the folder are kept.
- **Sync between agents** as copy or symlink, with conflict detection when copies differ.
- **Discover** from [skills.sh](https://skills.sh) and [agenticskills.io](https://agenticskills.io), or install from any git repository (`owner/repo`, `owner/repo@skill`, URL, local path).
- **Import / Export** as zip archive or JSON bundle.
- **Tags, search, filters** by agent, tag and recency.
- **Session lifecycle** – `skillmgr open` starts the UI and stops the server when the page closes.

## Install

Requires [Bun](https://bun.sh) (v1.1+) and `git`. The `skillmgr` command is a single executable script (`bin/skillmgr`) that runs on macOS, Linux and Windows.

### macOS / Linux

```bash
git clone https://github.com/marl0nx/SkillManager.git
cd SkillManager
bun install
bun run build

# Put `skillmgr` on your PATH:
ln -s "$PWD/bin/skillmgr" /usr/local/bin/skillmgr
# or, without sudo, anywhere on PATH:
ln -s "$PWD/bin/skillmgr" ~/.local/bin/skillmgr
```

### Windows (PowerShell)

```powershell
git clone https://github.com/marl0nx/SkillManager.git
cd SkillManager
bun install
bun run build

# Add the bin folder to your user PATH (once):
$bin = "$PWD\bin"
[Environment]::SetEnvironmentVariable(
  "Path",
  [Environment]::GetEnvironmentVariable("Path", "User") + ";$bin",
  "User"
)
```

Open a new terminal and run `skillmgr`. If PowerShell blocks the script, use `bun bin\skillmgr` or `skillmgr.cmd`.

### npm link (all platforms)

If you already have Bun's global bin folder on your PATH (`bun pm bin -g`):

```bash
bun link          # registers the `skillmgr` command from package.json "bin"
```

### From source without installing

```bash
bun bin/skillmgr open
```

### Verify

```bash
skillmgr --help
```

## Usage

```bash
skillmgr open                    # start the UI, opens http://127.0.0.1:4321
skillmgr open --port 4400        # pick a port
skillmgr open --no-open          # do not launch the browser
skillmgr close                   # stop a running instance
skillmgr list                    # list skills in the terminal
skillmgr list --agent claude     # list only one agent
skillmgr update                  # pull the latest version, rebuild, restart
```

`skillmgr update` pulls the latest code from the repository the command was installed from, runs `bun install` and `bun run build`, and restarts a running instance with the new build.

While the page is open it sends a heartbeat. Close the tab (or press `Ctrl+C`) and the server exits on its own.

### How skills are stored

| Location | Path |
| --- | --- |
| Global (canonical) | `~/.agents/skills/<id>` |
| Claude Code | `~/.claude/skills` |
| OpenCode | `~/.config/opencode/skills` |
| Codex | `~/.codex/skills` |
| Cursor | `~/.cursor/skills` |
| Windsurf | `~/.windsurf/skills` |
| Cline | `~/.cline/skills` |
| Gemini CLI | `~/.gemini/skills` |
| GitHub Copilot | `~/.copilot/skills` |

When a skill is saved with the **Global** target, one copy lives in `~/.agents/skills` and the selected agent directories get a symlink to it. Saving to agents only copies the folder into each agent.

Tags are stored in the `SKILL.md` frontmatter under `x-skillmgr-tags` so the filesystem stays the single source of truth.

## Screens

| Discover | Import / Export |
| --- | --- |
| ![Discover](docs/assets/discover.png) | ![Transfer](docs/assets/transfer.png) |

![Settings](docs/assets/settings.png)

## Development

```bash
bun run dev          # Nuxt dev server
bun run test         # unit tests
bun run lint         # eslint
bun run typecheck    # nuxt typecheck
bun run build        # production build
```

See [AGENTS.md](AGENTS.md) for architecture, conventions and the dependency patch script.

## License

MIT
