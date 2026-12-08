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
 *   today. A route that does not exist yet answers 404 there, and that failure
 *   is the evidence: the screenshot of a 404 is what proves the route is new.
 *
 * Every run also records the console errors and the failed requests of the page.
 * A screenshot shows what rendered; it never shows a hydration mismatch or a
 * chunk that 404'd, and those are the failure modes of a prerendered site.
 *
 * Usage:
 *   npm run review:shots -- --label pr-27
 *   npm run review:shots -- --label pr-27 --before https://palco.dev.br
 *
 * Exits non-zero when an `after` capture fails, or when a page logs a console
 * error, so a CI job can gate on it. `before` failures only get recorded: the
 * whole point of a new route is that the old site does not have it.
 */

import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')

/** The capture list: the routes a reader is being asked to judge. */
const ROUTES = [
  { path: '/', name: 'agenda' },
  { path: '/conferencias/', name: 'conferencias' },
  { path: '/meetups/', name: 'meetups' },
  { path: '/hackathons/', name: 'hackathons' },
  { path: '/selo/', name: 'selo' },
  { path: '/events/2026/hack-brasil-2026/', name: 'hack-brasil-2026' },
]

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

interface Args {
  label: string
  before: string
  outDir: string
}

function parseArgs(argv: string[]): Args {
  const get = (flag: string): string | undefined => {
    const at = argv.indexOf(flag)
    return at === -1 ? undefined : argv[at + 1]
  }
  const label = get('--label') ?? new Date().toISOString().slice(0, 10)
  const before = (get('--before') ?? 'https://palco.dev.br').replace(/\/$/, '')
  return { label, before, outDir: join(ROOT, 'reports', 'review', label) }
}

/**
 * `dist/` is a static directory: `/conferencias/` is `conferencias/index.html`.
 * A missing path answers 404 with the site's own page when it exists, because a
 * screenshot of the real thing is better evidence than a blank response.
 */
function serveStatic(port: number): Promise<() => void> {
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/')
    const candidates = [join(DIST, path), join(DIST, path, 'index.html'), join(DIST, `${path}.html`)]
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

  return new Promise((done) => {
    server.listen(port, '127.0.0.1', () => {
      done(() => server.close())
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
    `**before** is ${args.before} (main, deployed). **after** is \`dist/\` from this branch, served locally.`,
    '',
    '## Before and after',
    '',
    '| route | viewport | before | after |',
    '| --- | --- | --- | --- |',
  ]

  for (const route of ROUTES) {
    for (const viewport of VIEWPORTS) {
      lines.push(`| \`${route.path}\` | ${viewport.name} | ${cell(find('before', route.path, viewport.name))} | ${cell(find('after', route.path, viewport.name))} |`)
    }
  }

  lines.push('', '## Screenshots', '')
  for (const shot of shots) {
    lines.push(`### ${shot.side} · \`${shot.route}\` · ${shot.viewport} — ${shot.status ?? 'sem resposta'}`, '')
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
  if (!existsSync(DIST)) {
    console.error('dist/ is missing: run `npm run generate` first.')
    process.exit(2)
  }
  mkdirSync(args.outDir, { recursive: true })

  const port = 4174
  const stop = await serveStatic(port)
  const browser = await chromium.launch()
  const shots: Shot[] = []
  const failures: string[] = []

  try {
    for (const route of ROUTES) {
      for (const viewport of VIEWPORTS) {
        const after = await capture(browser, `http://127.0.0.1:${port}`, route.path, viewport, 'after', args.outDir)
        shots.push(after)
        if (after.status === null || after.status >= 400) failures.push(`after ${route.path} (${viewport.name}) answered ${after.status ?? 'nothing'}`)
        if (after.consoleErrors.length) failures.push(`after ${route.path} (${viewport.name}) logged ${after.consoleErrors.length} console error(s)`)

        const before = await capture(browser, args.before, route.path, viewport, 'before', args.outDir)
        shots.push(before)
      }
    }
  }
  finally {
    await browser.close()
    stop()
  }

  writeFileSync(join(args.outDir, 'REPORT.md'), renderReport(args, shots, failures))
  console.log(`wrote ${shots.length} screenshots and REPORT.md to ${relative(ROOT, args.outDir)}`)

  if (failures.length) {
    for (const failure of failures) console.error(`- ${failure}`)
    process.exit(1)
  }
}

await main()
