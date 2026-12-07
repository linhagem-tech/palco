/**
 * `npx jiti scripts/classify-events.ts [--write]`
 *
 * Writes `kind: conference | meetup | hackathon` into every event that does not
 * have one, using `deriveEventKind` in `shared/event-kind.ts`.
 *
 * The write is surgical on purpose: one line is inserted right after `status:`,
 * and the rest of the file — key order, quoting, the body, the trailing
 * newline — is left byte for byte. A re-render through the ingest's renderer
 * would be tidier and would rewrite comments and formatting across 1.247 files,
 * which is not what this change is about.
 *
 * Dry run is the default. Records where the derivation rests on the fallback are
 * listed separately: those are the ones a curator should look at, and the same
 * list `events-validate` warns about.
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parse } from 'yaml'

import { deriveEventKind, type EventKind } from '../shared/event-kind'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EVENTS_DIR = join(ROOT, 'content', 'events')

interface Record_ {
  path: string
  kind: EventKind
  reason: string
  confident: boolean
}

function eventFiles(): string[] {
  const files: string[] = []
  for (const year of readdirSync(EVENTS_DIR).filter(entry => /^\d{4}$/.test(entry)).sort()) {
    for (const file of readdirSync(join(EVENTS_DIR, year)).sort()) {
      if (file.endsWith('.md')) files.push(join(EVENTS_DIR, year, file))
    }
  }
  return files
}

/** The YAML block between the fences, plus the offsets that make an insertion possible. */
function frontmatter(source: string): { data: Record<string, unknown>, fenceEnd: number } | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)
  if (!match) return null
  const data = parse(match[1] ?? '') as Record<string, unknown> | null
  if (!data || typeof data !== 'object') return null
  return { data, fenceEnd: match[0].length }
}

/** Insert `kind:` after the `status:` line, keeping everything else untouched. */
function withKind(source: string, kind: EventKind): string {
  const statusLine = /^status:[^\n]*\n/m.exec(source)
  const line = `kind: ${kind}\n`
  if (!statusLine) {
    // No status line: append at the end of the frontmatter block instead.
    return source.replace(/\n---/, `\n${line}---`)
  }
  const at = (statusLine.index ?? 0) + statusLine[0].length
  return `${source.slice(0, at)}${line}${source.slice(at)}`
}

function main(): number {
  const write = process.argv.includes('--write')

  const missing: Record_[] = []
  const present = new Map<EventKind, number>()

  for (const path of eventFiles()) {
    const source = readFileSync(path, 'utf8')
    const front = frontmatter(source)
    if (!front) {
      console.error(`sem frontmatter: ${path}`)
      continue
    }
    const existing = front.data.kind
    if (typeof existing === 'string' && existing.trim()) {
      const kind = existing.trim() as EventKind
      present.set(kind, (present.get(kind) ?? 0) + 1)
      continue
    }
    const derived = deriveEventKind({
      name: front.data.name as string | undefined,
      startDate: front.data.startDate as string | undefined,
      endDate: front.data.endDate as string | undefined,
      format: front.data.format as never,
      c4p: front.data.c4p as never,
      sources: front.data.sources as never,
      links: front.data.links as never,
    })
    missing.push({ path: path.slice(ROOT.length + 1), ...derived })
    if (write) writeFileSync(path, withKind(source, derived.kind), 'utf8')
  }

  const counts = new Map<EventKind, number>(present)
  for (const record of missing) counts.set(record.kind, (counts.get(record.kind) ?? 0) + 1)

  console.log(`arquivos: ${missing.length + [...present.values()].reduce((a, b) => a + b, 0)}`)
  console.log(`sem kind (a escrever): ${missing.length}`)
  for (const kind of ['conference', 'meetup', 'hackathon'] as EventKind[]) {
    console.log(`  ${kind}: ${counts.get(kind) ?? 0}`)
  }

  const unsure = missing.filter(record => !record.confident)
  console.log(`\npartiram do fallback (revisar): ${unsure.length}`)
  for (const record of unsure) console.log(`  - ${record.path}: ${record.kind} (${record.reason})`)

  const byReason = new Map<string, number>()
  for (const record of missing.filter(entry => entry.confident)) {
    byReason.set(record.reason, (byReason.get(record.reason) ?? 0) + 1)
  }
  console.log('\nmotivos:')
  for (const [reason, count] of [...byReason].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(count).padStart(5)}  ${reason}`)
  }

  console.log(write ? '\nescrito' : '\ndry-run: nada foi escrito, use --write')
  return 0
}

process.exit(main())
