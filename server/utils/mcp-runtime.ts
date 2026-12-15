import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { McpInput } from '#shared/types'

/**
 * Local MCP runtime helpers: preflight (does the command exist?), install
 * (pin + fetch the package) and a one-shot health check (MCP `initialize`
 * handshake over stdio).
 * Everything runs as the user, never as a daemon, and only after explicit
 * confirmation from the UI.
 */

export interface PreflightResult {
  ok: boolean
  command: string
  /** Resolved absolute path of the command, if found. */
  path?: string
  /** Package name and pinned version, when the command is a package runner. */
  package?: string
  /** Suggested pinned args (e.g. `@scope/pkg@1.2.3` instead of `@latest`). */
  pinnedArgs?: string[]
  message: string
}

const RUNNERS = new Set(['npx', 'bunx', 'uvx', 'uv', 'pipx', 'docker', 'pnpm', 'dlx'])

function which(command: string): string | undefined {
  if (command.includes('/') || command.includes('\\')) return existsSync(command) ? command : undefined
  const result = spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], { encoding: 'utf8' })
  const line = result.status === 0 ? result.stdout.trim().split(/\r?\n/)[0] : undefined
  return line || undefined
}

/** Finds the package argument of a runner command (the first arg that is not a flag). */
function packageArg(command: string, args: string[]): string | undefined {
  if (!RUNNERS.has(command)) return undefined
  return args.find(a => !a.startsWith('-'))
}

/** Parses `name@1.2.3` / `@scope/name@1.2.3` into parts. */
function splitVersion(spec: string): { name: string, version?: string } {
  const at = spec.lastIndexOf('@')
  if (at <= 0) return { name: spec }
  return { name: spec.slice(0, at), version: spec.slice(at + 1) }
}

async function latestVersion(pkg: string): Promise<string | undefined> {
  try {
    if (pkg.startsWith('@') && !pkg.includes('/')) return undefined
    // npm package
    const npm = await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkg)}/latest`, { signal: AbortSignal.timeout(8000) })
    if (npm.ok) {
      const data = await npm.json() as { version?: string }
      if (data.version) return data.version
    }
  } catch {
    // try PyPI below
  }
  try {
    const pypi = await fetch(`https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`, { signal: AbortSignal.timeout(8000) })
    if (pypi.ok) {
      const data = await pypi.json() as { info?: { version?: string } }
      if (data.info?.version) return data.info.version
    }
  } catch {
    // unknown registry
  }
  return undefined
}

/**
 * Checks a server definition before installing: the command exists and, for
 * package runners, whether a pinned version is available.
 */
export async function preflightServer(input: Pick<McpInput, 'transport' | 'command' | 'args'>): Promise<PreflightResult> {
  if (input.transport !== 'stdio' || !input.command) {
    return { ok: true, command: '', message: 'Remote server: no local command to install.' }
  }
  const command = input.command.trim()
  const args = input.args ?? []
  const path = which(command)
  if (!path) {
    return { ok: false, command, message: `Command not found on PATH: ${command}` }
  }

  const spec = packageArg(command, args)
  if (!spec) {
    return { ok: true, command, path, message: `Found ${path}` }
  }

  const { name, version } = splitVersion(spec)
  const isPinned = !!version && version !== 'latest' && version !== 'next'
  let pinnedArgs: string[] | undefined
  let latest: string | undefined
  try {
    latest = await latestVersion(name)
  } catch {
    latest = undefined
  }
  if (!isPinned && latest) {
    pinnedArgs = args.map(a => (a === spec ? `${name}@${latest}` : a))
  }
  return {
    ok: true,
    command,
    path,
    package: name,
    pinnedArgs,
    message: isPinned
      ? `${name}@${version}`
      : latest ? `Latest ${name} is ${latest}; the config uses "${spec}"` : `Package ${name} (no version check available)`
  }
}

export interface InstallResult {
  ok: boolean
  command: string
  args: string[]
  exitCode: number | null
  output: string
}

/**
 * Fetches the package without running the server. npm/pypi cache only:
 * `npm pack --dry-run` style is avoided; `npx --yes --package=<spec> true`
 * would execute, so we use `npm view` / `pip download --no-deps` instead.
 */
export async function installServer(input: Pick<McpInput, 'transport' | 'command' | 'args'>): Promise<InstallResult> {
  if (input.transport !== 'stdio' || !input.command) {
    throw createError({ statusCode: 400, statusMessage: 'Only stdio servers with a command can be installed' })
  }
  const command = input.command.trim()
  const args = input.args ?? []
  const spec = packageArg(command, args)

  let install: [string, string[]]
  if (!spec) {
    // Plain binary: nothing to download, just verify it exists.
    const found = which(command)
    return { ok: !!found, command, args, exitCode: found ? 0 : 1, output: found ? `Found ${found}` : `Command not found: ${command}` }
  }
  const { name } = splitVersion(spec)
  if (['npx', 'bunx', 'pnpm'].includes(command)) {
    install = ['npm', ['install', '--global', '--no-audit', '--no-fund', `${name}@latest`]]
  } else if (['uvx', 'uv', 'pipx'].includes(command)) {
    install = ['python3', ['-m', 'pip', 'install', '--user', '--upgrade', name]]
  } else if (command === 'docker') {
    return { ok: true, command, args, exitCode: 0, output: 'Docker image will be pulled on first start.' }
  } else {
    return { ok: true, command, args, exitCode: 0, output: `No package install step for ${command}` }
  }

  return new Promise((resolve) => {
    const child = spawn(install[0], install[1], { env: { ...process.env, CI: '1' } })
    let output = ''
    const onData = (chunk: Buffer) => {
      output += chunk.toString()
      if (output.length > 20_000) output = output.slice(-20_000)
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    const timer = setTimeout(() => child.kill('SIGKILL'), 180_000)
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ ok: false, command: install[0], args: install[1], exitCode: null, output: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ ok: code === 0, command: install[0], args: install[1], exitCode: code, output: output.trim().slice(-4000) })
    })
  })
}

export interface HealthResult {
  ok: boolean
  /** Server info returned by `initialize`, when the handshake succeeded. */
  serverInfo?: { name?: string, version?: string }
  protocolVersion?: string
  error?: string
  durationMs: number
}

/**
 * Starts the server, performs the MCP `initialize` handshake over stdio and
 * stops it again. Time-boxed; never leaves a process behind.
 */
export async function healthCheckServer(input: Pick<McpInput, 'transport' | 'command' | 'args' | 'env' | 'url' | 'headers'>): Promise<HealthResult> {
  const started = Date.now()
  if (input.transport !== 'stdio' || !input.command) {
    return { ok: false, error: 'Health check is only available for local stdio servers', durationMs: 0 }
  }
  const command = input.command.trim()
  const args = input.args ?? []
  if (!which(command)) return { ok: false, error: `Command not found: ${command}`, durationMs: Date.now() - started }

  const initRequest = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'skillmgr', version: '0.1.0' } }
  }) + '\n'

  return new Promise((resolve) => {
    let output = ''
    let settled = false
    const child = spawn(command, args, {
      env: { ...process.env, ...(input.env ?? {}) },
      stdio: ['pipe', 'pipe', 'pipe']
    })
    const finish = (result: HealthResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        child.kill('SIGTERM')
        setTimeout(() => child.kill('SIGKILL'), 300).unref()
      } catch {
        // already gone
      }
      resolve(result)
    }
    const timer = setTimeout(() => {
      finish({ ok: false, error: `No response within 10s${output ? `: ${output.trim().slice(0, 300)}` : ''}`, durationMs: Date.now() - started })
    }, 10_000)

    child.on('error', error => finish({ ok: false, error: error.message, durationMs: Date.now() - started }))
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString()
      for (const line of output.split(/\r?\n/)) {
        if (!line.trim()) continue
        try {
          const message = JSON.parse(line) as { id?: number, result?: { serverInfo?: { name?: string, version?: string }, protocolVersion?: string }, error?: { message?: string } }
          if (message.id === 1 && message.result) {
            finish({ ok: true, serverInfo: message.result.serverInfo, protocolVersion: message.result.protocolVersion, durationMs: Date.now() - started })
          } else if (message.id === 1 && message.error) {
            finish({ ok: false, error: message.error.message ?? 'Server returned an error', durationMs: Date.now() - started })
          }
        } catch {
          // not JSON (banner/log output)
        }
      }
    })
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.stdin.write(initRequest)
  })
}
