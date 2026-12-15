#!/usr/bin/env bun
/**
 * Captures README screenshots from a running instance.
 * Usage: bun scripts/screenshot.mjs [baseUrl]
 * Uses the locally installed Playwright Chromium or Google Chrome.
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://127.0.0.1:4321'
const token = process.argv[3] ?? ''
const pages = [
  ['/', 'skills.png', null],
  ['/discover', 'discover.png', 'frontend'],
  ['/transfer', 'transfer.png', null],
  ['/settings', 'settings.png', null]
]

function findBrowser() {
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  if (existsSync(cache)) {
    for (const dir of ['chromium-1255', 'chromium-1248']) {
      const path = join(cache, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')
      if (existsSync(path)) return path
    }
  }
  for (const path of ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
    if (existsSync(path)) return path
  }
  return undefined
}

const browser = await chromium.launch({ executablePath: findBrowser() })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' })
// Skip the intro splash and make sure the default dark theme is used.
await context.addInitScript(() => {
  sessionStorage.setItem('skillmgr-intro-played', '1')
  localStorage.removeItem('skillmgr-color-mode')
})
const page = await context.newPage()
for (const [path, file, query] of pages) {
  const url = `${base}${path}${token ? `${path.includes('?') ? '&' : '?'}token=${token}` : ''}`
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  if (query) {
    await page.fill('input[placeholder*="Search e.g."]', query)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(4000)
  }
  await page.screenshot({ path: `docs/assets/${file}` })
  console.log(`saved docs/assets/${file}`)
}
await browser.close()
