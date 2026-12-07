/**
 * dev.events: the Brazilian conference listing, read from its own JSON-LD.
 *
 * `https://dev.events/SA/BR` is the server-rendered country page (`/BR` answers
 * 302 to the home). Every conference on it carries one
 * `<script type="application/ld+json">` block of `@type: EducationEvent` with
 * `name`, `startDate`, `endDate`, `url`, `image` and
 * `location.address.addressLocality`. There is no `addressCountry`: Brazil is
 * the route, and `addressRegion` publishes the country again ("Brazil") rather
 * than a UF — so `state` stays null instead of being invented.
 *
 * Measured 2026-12-07 (`docs/research/source-map-plataformas.md`): 15 blocks for
 * 13 unique events. DevOpsDays Recife is listed twice, under two spellings and
 * two URLs, so URL dedupe alone does not collapse it; the second key is the
 * normalised name with a trailing edition year dropped (the start day already
 * carries the year) plus the start day.
 *
 * `robots.txt` is `Allow: /`, but the RSS declares all rights reserved: this
 * adapter keeps facts and the link, and never the block's `description` prose.
 * The global `https://dev.events/rss.xml` has no country filter and is unused.
 *
 * Dates carry no time-of-day that matters (`T00:00:00.000+00:00` on every
 * block), so the event is the whole day(s) `startDate..endDate` publishes.
 *
 * Budget: one request per run — the country page is the whole listing.
 */

import { inferCategories } from '../normalize'
import {
  type AdapterOptions,
  type AdapterResult,
  type CandidateEvent,
  type CandidateSource,
  type FilteredRecord,
  clock,
  http,
  stamp,
} from '../types'
import { extractJsonLdBlocks } from './meetup'

const PROVIDER = 'dev.events'
/** The country listing. One page, so the request budget is one page. */
const LISTING_URLS: readonly string[] = ['https://dev.events/SA/BR']
/**
 * Hard cap on HTTP requests per run. The country page is the whole listing, so
 * one request covers Brazil; a second listing URL has to raise this on purpose.
 */
const MAX_REQUESTS = 1
const MAX_CANDIDATES = 40

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** `@type` may be a string or a list; only the exact type is an event block. */
function hasType(node: Record<string, unknown>, type: string): boolean {
  const value = node['@type']
  const types = Array.isArray(value) ? value : [value]
  return types.some(entry => entry === type)
}

function httpUrl(raw: unknown): string | null {
  const value = str(raw)
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  }
  catch {
    return null
  }
}

/**
 * `2027-05-20T00:00:00.000+00:00` -> `2027-05-20`: the day as published, with no
 * timezone shift, because the source has no time-of-day worth keeping. A day that
 * does not exist on the calendar is rejected rather than rolled into the next month.
 */
export function dayOf(value: unknown): string | null {
  const raw = str(value)
  if (!raw) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(raw)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return null
  }
  return `${match[1]}-${match[2]}-${match[3]}`
}

/**
 * `eventAttendanceMode` -> format. The listing is conferences, so a block that
 * says nothing is in-person; a mode the vocabulary does not know is reported
 * instead of silently becoming one.
 */
export function formatOf(raw: unknown): CandidateEvent['format'] | null {
  const mode = str(raw)
  if (!mode) return null
  if (/OnlineEventAttendanceMode$/i.test(mode)) return 'online'
  if (/MixedEventAttendanceMode$/i.test(mode)) return 'hybrid'
  if (/OfflineEventAttendanceMode$/i.test(mode)) return 'in-person'
  return null
}

/** `EventCancelled`/`EventPostponed` are the only two the listing can contradict. */
export function statusOf(raw: unknown): NonNullable<CandidateEvent['status']> {
  const value = str(raw) ?? ''
  if (/EventCancelled$/i.test(value)) return 'cancelled'
  if (/EventPostponed$/i.test(value)) return 'postponed'
  return 'confirmed'
}

/** `location` may be a list; the first entry that publishes a locality names the city. */
function cityOf(location: unknown): string | null {
  const places = Array.isArray(location) ? location : [location]
  for (const entry of places) {
    const place = asRecord(entry)
    const address = asRecord(place?.address)
    const city = str(address?.addressLocality)
    if (city) return city
  }
  return null
}

/** `image` is a one-element array on every measured block; the first http(s) URL wins. */
function imageOf(raw: unknown): string | null {
  const entries = Array.isArray(raw) ? raw : [raw]
  for (const entry of entries) {
    const url = httpUrl(entry)
    if (url) return url
  }
  return null
}

/**
 * Comparison form of a name: accents and case folded, punctuation collapsed, and a
 * trailing edition year dropped because the start day already carries it. This is
 * what collapses "Devopsdays Recife" and "DevOpsDays Recife 2026".
 */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+(?:19|20)\d{2}$/, '')
}

/** `https://dev.events/conferences/devopsdays-recife-mxmrbd0e` -> `devopsdays-recife-mxmrbd0e`. */
function idFromUrl(url: string): string {
  const segments = new URL(url).pathname.split('/').filter(Boolean)
  return segments[segments.length - 1] ?? url
}

export interface DeveventsRecord {
  externalId: string
  name: string
  /** Day only: `YYYY-MM-DD`. */
  startDate: string
  endDate: string | null
  url: string
  imageUrl: string | null
  city: string | null
  format: CandidateEvent['format']
  status: NonNullable<CandidateEvent['status']>
  notes: string[]
}

export type DeveventsBlock =
  | { kind: 'event', record: DeveventsRecord }
  | { kind: 'filtered', filtered: FilteredRecord }

/** One JSON-LD node -> an event record, or null when it is not an EducationEvent. */
export function parseDeveventsBlock(node: unknown): DeveventsBlock | null {
  const block = asRecord(node)
  if (!block || !hasType(block, 'EducationEvent')) return null

  const name = str(block.name)
  const url = httpUrl(block.url)
  const startDate = dayOf(block.startDate)

  if (!name || !startDate || !url) {
    const missing: string[] = []
    if (!name) missing.push('name')
    if (!startDate) missing.push('startDate')
    if (!url) missing.push('url')
    return {
      kind: 'filtered',
      filtered: {
        name: name ?? '(bloco EducationEvent sem nome)',
        reason: `bloco EducationEvent sem ${missing.join(', ')}`,
      },
    }
  }

  const notes: string[] = []
  const mode = str(block.eventAttendanceMode)
  const format = formatOf(mode)
  if (!format) {
    notes.push(
      mode
        ? `eventAttendanceMode desconhecido na fonte ("${mode}"): tratado como presencial`
        : 'a fonte não declara eventAttendanceMode: tratado como presencial, como a listagem',
    )
  }

  const publishedEnd = dayOf(block.endDate)
  let endDate = publishedEnd
  if (publishedEnd && publishedEnd < startDate) {
    notes.push(`o fim publicado (${publishedEnd}) é anterior ao início (${startDate}); endDate ignorado`)
    endDate = null
  }

  const city = cityOf(block.location)
  if (!city && format !== 'online') {
    notes.push('a fonte não publica addressLocality: sem cidade, e o schema só aceita cidade nula em evento online')
  }

  return {
    kind: 'event',
    record: {
      externalId: idFromUrl(url),
      name,
      startDate,
      endDate,
      url,
      imageUrl: imageOf(block.image),
      city,
      format: format ?? 'in-person',
      status: statusOf(block.eventStatus),
      notes,
    },
  }
}

/** Block list for one page: the parsed events plus how many were event blocks at all. */
export function parseDeveventsPage(html: string): DeveventsBlock[] {
  const blocks: DeveventsBlock[] = []
  for (const node of extractJsonLdBlocks(html)) {
    const parsed = parseDeveventsBlock(node)
    if (parsed) blocks.push(parsed)
  }
  return blocks
}

export interface DeveventsContext {
  fetchedAt: string
  /** The page the facts were read from, mirrored into `sources[]`. */
  sourceUrl: string
}

/**
 * Record -> candidate. Categories are inferred from the title alone, through the
 * canonical taxonomy `normalize.ts` already uses, and fall back to `community`:
 * the block's `description` is the provider's prose and stays unread.
 */
export function toDeveventsCandidate(
  record: DeveventsRecord,
  context: DeveventsContext,
): CandidateEvent {
  const inferred = inferCategories(record.name)
  const source: CandidateSource = {
    provider: PROVIDER,
    url: context.sourceUrl,
    fetchedAt: context.fetchedAt,
  }

  return {
    externalId: record.externalId,
    name: record.name,
    startDate: record.startDate,
    endDate: record.endDate,
    status: record.status,
    format: record.format,
    city: record.city,
    state: null,
    country: 'BR',
    venue: null,
    links: [{ title: 'Página no dev.events', url: record.url }],
    image: record.imageUrl
      ? { src: record.imageUrl, alt: `Banner de ${record.name}`, credit: record.url }
      : null,
    categories: inferred.length > 0 ? inferred : ['community'],
    sources: [source],
    notes: record.notes,
  }
}

/**
 * Reads the country listing. A blocked page or a page that lost its JSON-LD is a
 * warning, never a silent empty result: dev.events is the only source with 2027
 * conference coverage in Brazil.
 */
export async function fetchDevevents(options: AdapterOptions = {}): Promise<AdapterResult> {
  const now = clock(options)
  const fetchedAt = stamp(now)
  const fetchImpl = http(options)
  const limit = options.limit ?? MAX_CANDIDATES

  const warnings: AdapterResult['warnings'] = []
  const filtered: FilteredRecord[] = []
  const notes: string[] = []
  const candidates: CandidateEvent[] = []
  const seenUrls = new Set<string>()
  const seenNameDays = new Set<string>()
  let requests = 0
  let capped = false
  let missingCity = 0

  // The cap is enforced here, not by trusting the list: a second listing added to
  // `LISTING_URLS` has to raise `MAX_REQUESTS` on purpose.
  const listings = LISTING_URLS.slice(0, MAX_REQUESTS)
  if (listings.length < LISTING_URLS.length) {
    notes.push(
      `orçamento de ${MAX_REQUESTS} requisição(ões): ${LISTING_URLS.length - listings.length} listagem(ns) não lida(s)`,
    )
  }

  for (const url of listings) {
    if (candidates.length >= limit) {
      capped = true
      break
    }

    requests += 1

    let response: Response
    try {
      response = await fetchImpl(url, { headers: { accept: 'text/html' } })
    }
    catch (error) {
      warnings.push({
        code: 'blocked',
        url,
        message: `falha de rede: ${error instanceof Error ? error.message : String(error)}`,
      })
      continue
    }

    if (!response.ok) {
      warnings.push({ code: 'blocked', url, message: `HTTP ${response.status}` })
      continue
    }

    const blocks = parseDeveventsPage(await response.text())
    if (blocks.length === 0) {
      warnings.push({
        code: 'shape-changed',
        url,
        message: 'a página respondeu mas não trouxe nenhum bloco JSON-LD EducationEvent; a marcação mudou',
      })
      continue
    }

    notes.push(`${new URL(url).pathname}: ${blocks.length} bloco(s) EducationEvent`)

    for (const entry of blocks) {
      if (candidates.length >= limit) {
        capped = true
        break
      }
      if (entry.kind === 'filtered') {
        filtered.push(entry.filtered)
        continue
      }

      const { record } = entry
      if (seenUrls.has(record.url)) {
        filtered.push({ name: record.name, reason: 'mesma URL de um bloco anterior (duplicata na fonte)' })
        continue
      }
      seenUrls.add(record.url)

      const key = `${nameKey(record.name)}|${record.startDate}`
      if (seenNameDays.has(key)) {
        filtered.push({
          name: record.name,
          reason: 'mesmo nome e dia de um bloco anterior (a fonte lista a edição duas vezes)',
        })
        continue
      }
      seenNameDays.add(key)

      if (record.format !== 'online' && !record.city) missingCity += 1
      candidates.push(toDeveventsCandidate(record, { fetchedAt, sourceUrl: url }))
    }
  }

  if (capped) notes.push(`limite de ${limit} candidatos atingido; o resto da página foi ignorado`)

  if (candidates.length > 0) {
    notes.push('datas sem hora na fonte: o evento ocupa o dia inteiro de startDate a endDate')
    notes.push('addressRegion publica "Brazil", não a UF: state fica nulo em toda a listagem')
  }

  if (missingCity > 0) {
    warnings.push({
      code: 'partial',
      message: `${missingCity} evento(s) presencial(is)/híbrido(s) sem addressLocality: o schema do site recusa candidato sem cidade`,
    })
  }

  if (candidates.length === 0) {
    warnings.push({
      code: 'zero-results',
      url: LISTING_URLS[0],
      message: 'nenhuma conferência brasileira lida da listagem; a rota ou o JSON-LD mudou',
    })
  }

  return {
    source: 'devevents',
    fetchedAt,
    candidates,
    filtered,
    warnings,
    requests,
    notes,
  }
}

export const deveventsAdapter = {
  name: 'devevents',
  description: 'Brazilian conferences from the dev.events /SA/BR country listing (JSON-LD EducationEvent)',
  fetch: fetchDevevents,
}
