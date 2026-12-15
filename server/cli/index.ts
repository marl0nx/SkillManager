#!/usr/bin/env bun
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { log, outro, progress, spinner } from '@clack/prompts'

/**
 * skillmgr CLI
 *
 *   skillmgr open [--port 4321] [--no-open]   start the local UI for this session
 *   skillmgr close                             stop a running instance
 *   skillmgr list [--agent claude]             print skills from the terminal
 *   skillmgr update                            pull the latest version, rebuild, restart
 *   skillmgr --help
 *
 * `open` starts the Nuxt server, opens the browser and exits as soon as the
 * page is closed (the page sends heartbeats, see server/plugins/heartbeat.ts).
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const STATE_DIR = process.env.XDG_RUNTIME_DIR || join(homedir(), '.cache')
const STATE_FILE = join(STATE_DIR, `skillmgr-${process.getuid?.() ?? 'user'}.json`)

interface CliOptions {
  port: number
  open: boolean
  agent?: string
}

function parseArgs(argv: string[]): { command: string, options: CliOptions } {
  const [command = 'help', ...rest] = argv
  const options: CliOptions = { port: 4321, open: true }
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!
    if (arg === '--no-open') options.open = false
    else if (arg === '--port' || arg === '-p') options.port = Number(rest[++i]) || 4321
    else if (arg === '--agent' || arg === '-a') options.agent = rest[++i]
  }
  return { command, options }
}

function help(): void {
  console.log(`
  skillmgr — manage AI agent skills from a local web UI

  Usage
    skillmgr open [--port 4321] [--no-open]   Start the UI. Closes when the page closes.
    skillmgr close                            Stop a running instance.
    skillmgr list [--agent <id>]              List skills in the terminal.
    skillmgr update                           Pull the latest version, rebuild and restart.
    skillmgr --help                           Show this help.

  Agents
    global, claude, opencode, codex, cursor, windsurf, cline, gemini, copilot
`)
}

async function findFreePort(start: number): Promise<number> {
  for (let port = start; port < start + 50; port++) {
    const free = await new Promise<boolean>((resolvePort) => {
      const server = createServer()
      server.once('error', () => resolvePort(false))
      server.once('listening', () => server.close(() => resolvePort(true)))
      server.listen(port, '127.0.0.1')
    })
    if (free) return port
  }
  throw new Error('No free port found')
}

function openBrowser(url: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  spawn(cmd, args, { stdio: 'ignore', detached: true }).unref()
}

async function waitForServer(url: string, token: string, timeoutMs = 60_000): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/system/info`, {
        headers: { cookie: `skillmgr_token=${token}` },
        signal: AbortSignal.timeout(1000)
      })
      if (res.ok) return true
    } catch {
      // not up yet
    }
    await Bun.sleep(250)
  }
  return false
}

/** Checks that the URL is a live Skill Manager instance (401 also counts: it is our server). */
async function isOurServer(url: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/api/system/info`, { signal: AbortSignal.timeout(1500) })
    if (res.status === 401) return true
    if (!res.ok) return false
    const info = await res.json() as { version?: string }
    return typeof info.version === 'string'
  } catch {
    return false
  }
}

async function cmdOpen(options: CliOptions): Promise<void> {
  const port = await findFreePort(options.port)
  const url = `http://127.0.0.1:${port}`
  // A fresh random key per session: the page gets it once via ?token= and the
  // API requires it as an httpOnly cookie, so other local programs cannot call it.
  const token = randomBytes(32).toString('hex')
  const pageUrl = `${url}/?token=${token}`
  const s = spinner()
  s.start('Starting Skill Manager')

  // Prefer the production build; fall back to the Nuxt dev server in a checkout.
  const hasBuild = existsSync(join(ROOT, '.output/server/index.mjs'))
  const child = hasBuild
    ? spawn(process.execPath, [join(ROOT, '.output/server/index.mjs')], {
        // HOME is passed explicitly so the server resolves the same skills as the CLI.
        env: { ...process.env, HOME: homedir(), NITRO_HOST: '127.0.0.1', NITRO_PORT: String(port), SKILLMGR_MANAGED: '1', SKILLMGR_TOKEN: token },
        stdio: 'ignore'
      })
    : spawn(process.execPath, ['x', 'nuxt', 'dev', '--host', '127.0.0.1', '--port', String(port)], {
        cwd: ROOT,
        env: { ...process.env, HOME: homedir(), SKILLMGR_MANAGED: '1', SKILLMGR_TOKEN: token },
        stdio: 'ignore'
      })

  const ready = await waitForServer(url, token)
  if (!ready) {
    s.stop('Server did not start in time')
    child.kill()
    process.exit(1)
  }
  s.stop(`Skill Manager running at ${url}`)

  // Private state file (0600) so another local user cannot pre-create a symlink.
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 })
  writeFileSync(STATE_FILE, JSON.stringify({ pid: process.pid, childPid: child.pid, port, url }), { mode: 0o600 })

  if (options.open) openBrowser(pageUrl)

  log.info('Close the browser tab or press Ctrl+C to stop.')

  const cleanup = () => {
    child.kill()
    removeStateFile()
    process.exit(0)
  }

  process.on('SIGINT', cleanup)
  process.on('SIGTERM', cleanup)
  child.on('exit', () => {
    removeStateFile()
    process.exit(0)
  })
}

async function cmdClose(): Promise<void> {
  if (!existsSync(STATE_FILE)) {
    log.warn('No running Skill Manager instance found.')
    return
  }
  const state = JSON.parse(await Bun.file(STATE_FILE).text()) as { pid: number, childPid?: number, url?: string }
  // Only signal processes that still answer as Skill Manager on the recorded port.
  const alive = state.url ? await isOurServer(state.url) : false
  if (alive) {
    for (const pid of [state.childPid, state.pid]) {
      if (!pid) continue
      try {
        process.kill(pid, 'SIGTERM')
      } catch {
        // already stopped
      }
    }
  }
  removeStateFile()
  log.success('Stopped Skill Manager.')
}

function removeStateFile(): void {
  try {
    rmSync(STATE_FILE, { force: true })
  } catch {
    // best effort
  }
}

/**
 * Updates the checkout this command runs from: git pull (when it is a git
 * repo), bun install, bun run build. A running instance is stopped first and
 * the browser is reopened afterwards.
 */
async function cmdUpdate(): Promise<void> {
  const run = (args: string[]) => {
    const result = spawnSync(args[0]!, args.slice(1), { cwd: ROOT, encoding: 'utf8' })
    if (result.status !== 0) {
      throw new Error(`${args.join(' ')} failed: ${(result.stderr || result.stdout).trim().split('\n').pop()}`)
    }
    return result.stdout
  }

  const wasRunning = existsSync(STATE_FILE)
  if (wasRunning) await cmdClose()

  // Four steps: stop, pull, install, build.
  const bar = progress({ style: 'block', max: 4, size: 30 })
  const step = (label: string) => bar.advance(1, label)

  try {
    bar.start('Updating Skill Manager')
    await Bun.sleep(120) // let the bar paint before the first blocking step
    if (wasRunning) step('Stopped the running instance')
    else step('Ready')
    await Bun.sleep(50)

    if (existsSync(join(ROOT, '.git'))) {
      // Feature branches may not exist on origin; fall back to the dev branch.
      const branch = run(['git', 'rev-parse', '--abbrev-ref', 'HEAD']).trim()
      const pull = (ref: string) => run(['git', 'pull', '--ff-only', 'origin', ref])
      try {
        pull(branch === 'HEAD' ? 'dev' : branch)
      } catch {
        pull('dev')
      }
      step('Pulled latest changes')
      await Bun.sleep(50)
    } else {
      step('Skipped pull (not a git checkout)')
    }

    bar.advance(0, 'Installing dependencies')
    await Bun.sleep(50)
    run([process.execPath, 'install'])
    step('Dependencies installed')
    await Bun.sleep(50)

    bar.advance(0, 'Building the app')
    await Bun.sleep(50)
    run([process.execPath, 'run', 'build'])
    step('App built')
    await Bun.sleep(50)
    bar.stop('Skill Manager updated')
  } catch (error) {
    bar.error(`Update failed: ${(error as Error).message}`)
    process.exit(1)
  }

  if (wasRunning) await cmdOpen({ port: 4321, open: true })
}

async function cmdList(options: CliOptions): Promise<void> {
  const { listAllSkills, listSkills } = await import('../utils/skill-store')
  const { assertAgentId } = await import('../utils/agents')
  const skills = options.agent ? listSkills(assertAgentId(options.agent)) : listAllSkills()
  if (!skills.length) {
    log.info('No skills found.')
    return
  }
  for (const skill of skills) {
    console.log(`${skill.id.padEnd(36)} ${skill.installedIn.join(', ')}`)
  }
  outro(`${skills.length} skill${skills.length === 1 ? '' : 's'}`)
}

const { command, options } = parseArgs(process.argv.slice(2))
switch (command) {
  case 'open':
    await cmdOpen(options)
    break
  case 'close':
    await cmdClose()
    break
  case 'list':
    await cmdList(options)
    break
  case 'update':
    await cmdUpdate()
    break
  case 'help':
  case '--help':
  case '-h':
    help()
    break
  default:
    log.error(`Unknown command: ${command}`)
    help()
    process.exit(1)
}
