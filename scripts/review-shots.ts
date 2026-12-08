/**
 * Before/after evidence for a pull request, taken by a real browser.
 *
 * A static site fails in ways the test suite cannot see: a count that disagrees
 * with the grid, a timeline that renders a line nobody wanted, a page that
 * renders but overflows at 375px. All three of those happened in this repository
 * and none of them is visible in `vitest run`. The review of a PR is the moment
 * they have to be seen, so this script produces the pictures and the report that
 * make the difference reviewable instead of described.
 *
 * Two sides are captured:
 *
 * - **after** — `dist/` served from this machine, so it is the branch's build.
 * - **before** — the deployed site, which is main, so it is what a reader sees
 *   today. A route that does not exist yet answers 404 there, and that response
 *   is evidence: it proves the route is new. The before-side home page must still
 *   be reachable, or the comparison has no baseline.
 *
 * Every run also records the console errors and the failed requests of the page.
 * A screenshot shows what rendered; it never shows a hydration mismatch or a
 * chunk that 404'd, and those are the failure modes of a prerendered site.
 *
 * Usage:
 *   npm run review:shots -- --label pr-27
 *   npm run review:shots -- --label pr-27 --before https://palco.dev.br
 *
 * Exits non-zero when an `after` page or request fails, the before-side baseline
 * is unreachable, or capture aborts. `before` 404s on individual new routes are
 * recorded, not failed: the old site is expected not to have them.
 */

import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')

/** Stable representatives; other top-level prerendered pages are discovered from dist/. */
const BASE_ROUTES: Route[] = [
  { path: '/' },
  { path: '/events/2026/hack-brasil-2026/' },
]
const NON_PAGE_DIRS = new Set(['_nuxt', 'assets', 'events'])

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'mobile', width: 375, height: 812 },
]

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.ics': 'text/calendar; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

interface Route {
  path: string
}

interface Args {
  label: string
  before: string
  outDir: string
  routes: Route[]
}

function parseArgs(argv: string[]): Args {
  const get = (flag: string): string | undefined => {
    const at = argv.indexOf(flag)
    return at === -1 ? undefined : argv[at + 1]
  }
  const label = get('--label') ?? new Date().toISOString().slice(0, 10)
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(label) || label === '.' || label === '..') {
    throw new Error('--label must be a simple name, not a path')
  }
  const before = (get('--before') ?? 'https://palco.dev.br').replace(/\/$/, '')
  const routes: Route[] = []
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] !== '--route') continue
    const path = argv[index + 1]
    if (!path || !path.startsWith('/') || path.startsWith('//') || /[?#]/.test(path)) {
      throw new Error('--route must be an absolute site path, e.g. /about/')
    }
    if (!routes.some(route => route.path === path)) {
      routes.push({ path })
    }
    index++
  }
  return { label, before, outDir: join(ROOT, 'reports', 'review', label), routes }
}

/**
 * Include every static top-level page added by this branch, so a new route is
 * captured without requiring the author to remember to edit this script. Deep
 * dynamic pages still need an explicit `--route`, with one stable representative
 * kept in BASE_ROUTES.
 */
function discoverRoutes(extra: Route[]): Route[] {
  const routes = [...BASE_ROUTES]
  for (const entry of readdirSync(DIST, { withFileTypes: true })) {
    if (!entry.isDirectory() || NON_PAGE_DIRS.has(entry.name)) continue
    if (existsSync(join(DIST, entry.name, 'index.html'))) {
      routes.push({ path: `/${entry.name}/` })
    }
  }
  for (const route of extra) {
    if (!routes.some(existing => existing.path === route.path)) routes.push(route)
  }
  return routes
}

/**
 * `dist/` is a static directory: `/conferencias/` is `conferencias/index.html`.
 * A missing path answers 404 with the site's own page when it exists, because a
 * screenshot of the real thing is better evidence than a blank response.
 */
function serveStatic(): Promise<{ base: string, stop: () => void }> {
  const server = createServer((req, res) => {
    let path: string
    try {
      path = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')
    }
    catch {
      res.writeHead(400, { 'content-type': 'text/plain' })
      res.end('bad path')
      return
    }

    const normalized = resolve(DIST, `.${path}`)
    if (normalized !== DIST && !normalized.startsWith(`${DIST}${sep}`)) {
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('not found')
      return
    }

    const candidates = [normalized, join(normalized, 'index.html'), `${normalized}.html`]
    const file = candidates.find(candidate => existsSync(candidate) && statSync(candidate).isFile())
      ?? join(DIST, '404.html')

    if (!existsSync(file)) {
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('not found')
      return
    }
    res.writeHead(file.endsWith('404.html') ? 404 : 200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    })
    res.end(readFileSync(file))
  })

  return new Promise((done, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject)
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error('static server did not bind a TCP port'))
        return
      }
      done({
        base: `http://127.0.0.1:${address.port}`,
        stop: () => server.close(),
      })
    })
  })
}

interface Shot {
  side: 'before' | 'after'
  route: string
  viewport: string
  file: string
  status: number | null
  title: string
  consoleErrors: string[]
  failedRequests: string[]
  overflowX: boolean
}

async function capture(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  base: string,
  route: string,
  viewport: { name: string, width: number, height: number },
  side: 'before' | 'after',
  outDir: string,
): Promise<Shot> {
  const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } })
  const consoleErrors: string[] = []
  const failedRequests: string[] = []

  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('response', (response) => {
    if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`)
  })
  page.on('requestfailed', (request) => {
    failedRequests.push(`${request.failure()?.errorText ?? 'request failed'} ${request.url()}`)
  })

  let status: number | null = null
  let title = ''
  try {
    const response = await page.goto(`${base}${route}`, { waitUntil: 'networkidle', timeout: 30_000 })
    status = response?.status() ?? null
    title = await page.title()
  }
  catch (error) {
    consoleErrors.push(`navigation failed: ${(error as Error).message}`)
  }

  // A horizontal scrollbar on a phone is a real defect that a screenshot taken at
  // the viewport width hides, so it is measured rather than eyeballed.
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)

  const file = join(outDir, `${side}-${route.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'}-${viewport.name}.png`)
  await page.screenshot({ path: file, fullPage: true })
  await page.close()

  return { side, route, viewport: viewport.name, file, status, title, consoleErrors, failedRequests, overflowX }
}

function relative(from: string, to: string): string {
  return to.startsWith(from) ? to.slice(from.length + 1) : to
}

function renderReport(args: Args, shots: Shot[], failures: string[]): string {
  const cell = (shot: Shot | undefined): string => {
    if (!shot) return '—'
    const status = shot.status === null ? 'sem resposta' : String(shot.status)
    const bad = shot.status === null || shot.status >= 400
    return bad ? `**${status}**` : status
  }
  const find = (side: 'before' | 'after', route: string, viewport: string): Shot | undefined =>
    shots.find(shot => shot.side === side && shot.route === route && shot.viewport === viewport)

  const lines: string[] = [
    `# Review shots — ${args.label}`,
    '',
    `Taken ${new Date().toISOString()} by \`npm run review:shots\`.`,
    `**before** is the deployed site at ${args.before}. **after** is \`dist/\` from this branch, served locally.`,
    '',
    '## Before and after',
    '',
    '| route | viewport | before | after |',
    '| --- | --- | --- | --- |',
  ]

  for (const route of args.routes) {
    for (const viewport of VIEWPORTS) {
      lines.push(`| \`${route.path}\` | ${viewport.name} | ${cell(find('before', route.path, viewport.name))} | ${cell(find('after', route.path, viewport.name))} |`)
    }
  }

  lines.push('', '## Screenshots', '')
  for (const shot of shots) {
    lines.push(`### ${shot.side} · \`${shot.route}\` · ${shot.viewport} — ${shot.status ?? 'sem resposta'} · ${shot.title || 'sem título'}`, '')
    lines.push(`![${shot.side} ${shot.route} ${shot.viewport}](${relative(args.outDir, shot.file)})`, '')
  }

  const noisy = shots.filter(shot => shot.consoleErrors.length || shot.failedRequests.length)
  lines.push('## Console errors and failed requests', '')
  if (!noisy.length) {
    lines.push('None recorded.')
  }
  else {
    for (const shot of noisy) {
      lines.push(`- \`${shot.side} ${shot.route} (${shot.viewport})\` — ${shot.consoleErrors.length} console error(s), ${shot.failedRequests.length} failed request(s)`)
      for (const error of shot.consoleErrors.slice(0, 5)) lines.push(`  - \`${error}\``)
      for (const request of shot.failedRequests.slice(0, 5)) lines.push(`  - \`${request}\``)
    }
  }

  const overflow = shots.filter(shot => shot.viewport === 'mobile' && shot.overflowX)
  lines.push('', '## Horizontal overflow at 375px', '')
  lines.push(overflow.length
    ? overflow.map(shot => `- \`${shot.side} ${shot.route}\`: content wider than the viewport`).join('\n')
    : 'None.')

  lines.push('', '## What this cannot prove', '')
  lines.push('- Accessibility: no axe run and no keyboard walk. `frontend-verify` covers that.')
  lines.push('- Interaction: no click, filter or menu is exercised; only the initial render.')
  lines.push('- Data correctness: a page can render perfectly and state the wrong date.')

  if (failures.length) {
    lines.push('', '## Failures', '')
    for (const failure of failures) lines.push(`- ${failure}`)
  }

  return `${lines.join('\n')}\n`
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  mkdirSync(args.outDir, { recursive: true })
  const shots: Shot[] = []
  const failures: string[] = []

  if (!existsSync(DIST)) {
    failures.push('dist/ is missing: run `npm run generate` first')
    writeFileSync(join(args.outDir, 'REPORT.md'), renderReport(args, shots, failures))
    process.exit(2)
  }
  args.routes = discoverRoutes(args.routes)

  let stop: (() => void) | undefined
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
  try {
    const server = await serveStatic()
    stop = server.stop
    browser = await chromium.launch()
    for (const route of args.routes) {
      for (const viewport of VIEWPORTS) {
        const after = await capture(browser, server.base, route.path, viewport, 'after', args.outDir)
        shots.push(after)
        if (after.status === null || after.status >= 400) failures.push(`after ${route.path} (${viewport.name}) answered ${after.status ?? 'nothing'}`)
        if (after.consoleErrors.length) failures.push(`after ${route.path} (${viewport.name}) logged ${after.consoleErrors.length} console error(s)`)
        if (after.failedRequests.length) failures.push(`after ${route.path} (${viewport.name}) had ${after.failedRequests.length} failed request(s)`)

        const before = await capture(browser, args.before, route.path, viewport, 'before', args.outDir)
        shots.push(before)
      }
    }
  }
  catch (error) {
    failures.push(`capture aborted: ${(error as Error).message}`)
  }
  finally {
    if (browser) await browser.close().catch((error: unknown) => failures.push(`browser close failed: ${String(error)}`))
    stop?.()
    // Written even when install, launch or a page capture fails: a broken run
    // leaves its evidence and reason in the artifact instead of an empty folder.
    writeFileSync(join(args.outDir, 'REPORT.md'), renderReport(args, shots, failures))
  }

  const baseline = shots.find(shot => shot.side === 'before' && shot.route === '/' && shot.viewport === 'desktop')
  if (!baseline || baseline.status === null || baseline.status >= 400) {
    failures.push(`before baseline ${args.before}/ did not return a successful response`)
  }

  console.log(`wrote ${shots.length} screenshots and REPORT.md to ${relative(ROOT, args.outDir)}`)

  if (failures.length) {
    writeFileSync(join(args.outDir, 'REPORT.md'), renderReport(args, shots, failures))
    for (const failure of failures) console.error(`- ${failure}`)
    process.exit(1)
  }
}

await main()
