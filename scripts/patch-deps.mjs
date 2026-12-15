#!/usr/bin/env bun
/**
 * Bun's package manager hoists `unimport@7` and `mlly@1.8.2` differently than
 * npm/pnpm expect. With those versions, Nuxt's component auto-import fails with
 * `[unimport] failed to find "LazyIcon" imported from "#components"`.
 *
 * The patches are idempotent and run from `postinstall`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url).pathname

function patch(file, transform) {
  const path = ROOT + file
  if (!existsSync(path)) return
  const before = readFileSync(path, 'utf8')
  const after = transform(before)
  if (after !== before) writeFileSync(path, after)
  console.log(after !== before ? `patched ${file}` : `ok ${file}`)
}

// 1. mlly: do not crash when resolving from a file URL (ENOTDIR on .../file.mjs/package.json)
const mllyPatch = (s) => {
  s = s.replace(
    /let packageJSONUrl = new URL\('package\.json', [^\n]+;/,
    'let packageJSONUrl = new URL(\'package.json\', new URL(\'file://\' + (resolved.pathname.endsWith(\'/\') ? resolved.pathname : resolved.pathname + \'/\')));'
  )
  s = s.replace(
    /(if \(packageJSONPath\.endsWith\('node_modules\/package\.json'\)\) \{\n\s*break\n\s*\})/,
    '$1\n    if (/\\.(mjs|js|cjs|ts)\\/package\\.json$/.test(packageJSONPath)) {\n      packageJSONUrl = new URL(\'../../package.json\', packageJSONUrl);\n      continue\n    }'
  )
  s = s.replace(
    /new URL\(ufo\.joinURL\(url\.pathname, "_index\.js"\), url\),/,
    'new URL(ufo.joinURL(url.pathname, "_index.js"), new URL(url.href + "/")),'
  )
  return s
}
patch('node_modules/mlly/dist/index.cjs', mllyPatch)
patch('node_modules/mlly/dist/index.mjs', mllyPatch)

// 2. nuxt: the unimport instance used for `#components` reads its import map
// before dynamic imports are populated, so the first transform misses them.
patch('node_modules/nuxt/dist/index.mjs', (s) => {
  const marker = 'imports.push(...getComponentsImports());'
  if (!s.includes(marker)) return s
  return s.replace(
    /(componentUnimport\.modifyDynamicImports\(\(imports\) => \{\s*imports\.length = 0;\s*imports\.push\(\.\.\.getComponentsImports\(\)\);\s*return imports;\s*\}\);)(\s*await componentUnimport\.getImports\(\);)*/,
    '$1\n\t\t\t\tawait componentUnimport.getImports();'
  )
})
