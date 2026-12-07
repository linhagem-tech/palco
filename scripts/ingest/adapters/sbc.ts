/**
 * SBC (Sociedade Brasileira de Computação), read from its WordPress REST API.
 *
 * sbc.org.br runs WordPress with *The Events Calendar*, whose REST route is
 * public (no auth, no key):
 *
 *   GET /wp-json/tribe/events/v1/events?per_page=50&page=1
 *   -> { "total": 15, "events": [ { start_date, end_date, title, url, venue, … } ] }
 *
 * `?ical=1` answers 403 ("Consulta publica temporariamente indisponivel"), so this
 * JSON is the only machine-readable path. Every record answers the future
 * window, which is what a calendar wants.
 *
 * What the payload does **not** publish, and this adapter therefore never
 * invents:
 *
 * - a timezone. `start_date`/`end_date` are site-local `YYYY-MM-DD HH:MM:SS`
 *   with no offset. SBC is a Brazilian society and the site's default zone is
 *   America/Sao_Paulo, but an offsetless timestamp is not an instant, so the
 *   date is emitted as `YYYY-MM-DD` (the schema reads it as the whole day) and
 *   the discarded time is reported in `notes`.
 * - a structured address. `venue` is an object whose `venue` is free text:
 *   `"Unicamp/USP"`, `"Hotel Praia Brava – Praia Brava/SC"`, `"Santa Maria/RS"`,
 *   sometimes a paragraph describing a hybrid edition. City and UF are read only
 *   when the text ends in a real `Cidade/UF`; a bare institution name yields
 *   neither.
 */

import type { EventFormat } from '../../../shared/event-schema'
import { type CanonicalCategory, normalizeCategory } from '../../../shared/taxonomy'
import {
  type AdapterOptions,
  type AdapterResult,
  type CandidateEvent,
  type FilteredRecord,
  clock,
  http,
  stamp,
} from '../types'

const ORIGIN = 'https://www.sbc.org.br'
const ENDPOINT = `${ORIGIN}/wp-json/tribe/events/v1/events`
const PROVIDER = 'sbc.org.br'
const PER_PAGE = 50
/** The endpoint paginates by `page`; five pages is 250 records, more than SBC publishes. */
const MAX_PAGES = 5
const MAX_CANDIDATES = 200
/** Site-local dates are Brazil's: the site's own default zone. */
const SITE_TIMEZONE = 'America/Sao_Paulo'

/** The 27 UFs, so a `Unicamp/USP` tail is not mistaken for a state. */
const UFS: readonly string[] = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: '\'',
  nbsp: ' ',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
}

/**
 * WordPress stores titles HTML-escaped (`Maratona &amp; CIA`, `&#8211;`). The
 * name has to read the same in the file as on the page, so both spellings are
 * decoded; an entity the map does not know is left as written.
 */
export function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    })
    .replace(/&#(\d+);/g, (match, dec: string) => {
      const code = Number(dec)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    })
    .replace(/&([a-z][a-z0-9]*);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** `2027-01-18 00:00:00` -> `2027-01-18`, and whether a real time was published. */
export interface SbcDate {
  date: string | null
  /** The payload carried a real clock time, which this adapter drops. */
  hadTime: boolean
}

/**
 * The Events Calendar writes an all-day event as `00:00:00` on the first day and
 * `23:59:59` on the last, so neither is a published time.
 */
const ALL_DAY_TIMES = new Set(['00:00:00', '00:00', '23:59:59'])

export function toSbcDate(raw: unknown): SbcDate {
  if (typeof raw !== 'string') return { date: null, hadTime: false }
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?/.exec(raw.trim())
  if (!match?.[1]) return { date: null, hadTime: false }
  const [, date, time] = match
  return { date, hadTime: Boolean(time) && !ALL_DAY_TIMES.has(time) }
}

export interface SbcVenueText {
  /** Venue text as published, or `null` when the field is empty. */
  venue: string | null
  /** Read from a trailing `Cidade/UF` only; `null` when the text carries none. */
  city: string | null
  state: string | null
}

/**
 * `Hotel Praia Brava – Praia Brava/SC` -> venue as published, city `Praia Brava`,
 * UF `SC`. `Campus da Unicamp, Campinas/SP` -> city `Campinas`. `Unicamp/USP`
 * -> no city and no state, because `USP` is not a UF: the text is an institution,
 * and guessing a municipality from it would be fabrication.
 */
export function parseVenueText(raw: unknown): SbcVenueText {
  // The payload HTML-escapes the field: the real `Hotel Praia Brava – Praia
  // Brava/SC` arrives as `Hotel Praia Brava &#8211; Praia Brava/SC`.
  const venue = str(raw) ? decodeEntities(str(raw)!) : null
  if (!venue) return { venue: null, city: null, state: null }

  const tail = /([^/]+)\/([A-Za-z]{2})\s*$/.exec(venue)
  const uf = tail?.[2]?.toUpperCase()
  if (!tail?.[1] || !uf || !UFS.includes(uf)) {
    return { venue, city: null, state: null }
  }

  // The venue keeps its whole string; the city is the last address segment
  // before the UF, so a named venue ("Hotel X – Cidade/UF") does not swallow it.
  const head = tail[1].trim()
  const segments = head.split(/[–—]|,(?![^(]*\))| - /).map(part => part.trim()).filter(Boolean)
  const city = segments[segments.length - 1] ?? null
  return { venue, city: city || null, state: uf }
}

/**
 * `in-person` unless the source says otherwise. SBC publishes the modality as a
 * `Presencial`/`Híbrido`/`Online` category and, for the hybrid editions, also
 * inside the free-text venue ("Evento híbrido acontecendo no LNCC e online pelo
 * Zoom"); there is no dedicated column, so both spellings are read.
 */
export function formatOfVenue(venue: string | null, categories: string[] = []): EventFormat {
  const text = [venue ?? '', ...categories].join(' \n ')
  if (/\b(?:h[íi]brid[oa]s?|hybrid)\b/i.test(text)) return 'hybrid'
  if (/\b(?:online|on-line|virtual|remoto|remota|transmiss[ãa]o)\b/i.test(text)) return 'online'
  return 'in-person'
}

/**
 * The academic vocabulary of the SBC calendar: congresses (CBSoft, SBRC),
 * schools (ERBD, JAI) and programming contests carry no `tech` tag, so the
 * subject has to be read from the title.
 */
const CATEGORY_KEYWORDS: readonly { pattern: RegExp, category: CanonicalCategory }[] = [
  { pattern: /\b(ia|i\.a\.|ai|llm|genai|machine learning|aprendizado de m[áa]quina|intelig[êe]ncia artificial)\b/i, category: 'ai' },
  { pattern: /\b(dados|data science|big data|analytics|banco de dados|bancos de dados|bd)\b/i, category: 'data' },
  { pattern: /\b(kubernetes|k8s|cloud|nuvem|computa[çc][ãa]o em nuvem|containers|service mesh)\b/i, category: 'cloud-native' },
  { pattern: /\b(devops|sre|observabilidade|observability|gitops)\b/i, category: 'devops' },
  { pattern: /\bpython\b/i, category: 'python' },
  { pattern: /\b(backend|back-end|servidores|sistemas distribu[íi]dos|distributed systems)\b/i, category: 'backend' },
  { pattern: /\b(frontend|front-end|react|vue|angular|css)\b/i, category: 'frontend' },
  { pattern: /\b(mobile|android|ios|computa[çc][ãa]o m[óo]vel|ub[íi]qua)\b/i, category: 'mobile' },
  { pattern: /\b(seguran[çc]a|security|criptografia|cryptography|privacidade|privacy)\b/i, category: 'security' },
  { pattern: /\b(ux|ihc|design system|design de produto|fatores humanos|intera[çc][ãa]o humano|acessibilidade|a11y)\b/i, category: 'ux' },
  { pattern: /\b(arquitetura|architecture|engenharia de software|software engineering|qualidade de software|microsservi[çc]os|sistemas de software)\b/i, category: 'architecture' },
  { pattern: /\b(open source|opensource|software livre|oss)\b/i, category: 'open-source' },
  { pattern: /\b(web|webdev|web dev|hiperm[íi]dia)\b/i, category: 'web' },
]

/**
 * Title + tags -> canonical slugs. SBC publishes no taxonomy field of its own,
 * so a tag (`CBSoft`, `segurança`) or the title's subject is all there is; the
 * shared keyword inference does the mapping and `community` is the last resort,
 * because an event with no category cannot render.
 */
export function categoriesOf(title: string, tags: string[]): CanonicalCategory[] {
  const found: CanonicalCategory[] = []
  for (const tag of tags) {
    const canonical = normalizeCategory(tag)
    if (canonical && !found.includes(canonical)) found.push(canonical)
  }
  const text = [title, ...tags].join(' \n ')
  for (const { pattern, category } of CATEGORY_KEYWORDS) {
    if (pattern.test(text) && !found.includes(category)) found.push(category)
  }
  return found.length > 0 ? found : ['community']
}

/** The `tags`/`categories` arrays of the REST payload are `{ id, name, slug }[]`. */
export function namesOf(value: unknown): string[] {
  const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]
  const names: string[] = []
  for (const entry of list) {
    const record = asRecord(entry)
    const name = decodeEntities(str(record?.name) ?? str(entry) ?? '')
    if (name) names.push(name)
  }
  return names
}

/** The `venue` object of the REST payload; `venue.venue` is the free text. */
export function venueTextOf(raw: unknown): string | null {
  if (typeof raw === 'string') return str(raw)
  const record = asRecord(raw)
  if (!record) return null
  return str(record.venue) ?? str(record.name) ?? str(record.address)
}

export interface SbcRecord {
  id?: number | string
  title?: string
  url?: string
  description?: string
  start_date?: string
  end_date?: string
  all_day?: boolean
  venue?: unknown
  categories?: unknown
  tags?: unknown
}

export interface SbcParseContext {
  fetchedAt: string
}

export type SbcParseResult =
  | { kind: 'candidate', candidate: CandidateEvent }
  | { kind: 'filtered', filtered: FilteredRecord }

/** One REST record -> one candidate, or the reason to drop it. Pure. */
export function toSbcCandidate(raw: unknown, context: SbcParseContext): SbcParseResult {
  const record = asRecord(raw) as SbcRecord | null
  if (!record) return { kind: 'filtered', filtered: { name: '(registro ilegível)', reason: 'não é um objeto JSON' } }

  const name = decodeEntities(str(record.title) ?? '')
  const url = str(record.url)
  if (!name) return { kind: 'filtered', filtered: { name: url ?? '(sem título)', reason: 'sem título na fonte' } }
  if (!url) return { kind: 'filtered', filtered: { name, reason: 'sem URL na fonte' } }

  const start = toSbcDate(record.start_date)
  if (!start.date) {
    return { kind: 'filtered', filtered: { name, reason: 'sem data de início legível' } }
  }
  const end = toSbcDate(record.end_date)

  const tags = [...namesOf(record.tags), ...namesOf(record.categories)]
  const description = decodeEntities(str(record.description) ?? '')
  const { venue, city, state } = parseVenueText(venueTextOf(record.venue))
  const format = formatOfVenue(venue, namesOf(record.categories))

  // `all_day: true` is the source saying the clock is not the event's: the
  // `00:00:00`/`23:59:59` pair is an artefact of the field, not a time.
  const hadTime = record.all_day === true ? false : start.hadTime || end.hadTime

  const notes: string[] = []
  if (hadTime) {
    notes.push(
      'a fonte publica horário mas não publica fuso: a data entra como o dia inteiro',
    )
  }
  if (!venue) notes.push('a fonte não publica local: cidade e UF ficam vazias')
  else if (!city) {
    notes.push('o local publicado é uma instituição, não `Cidade/UF`: cidade e UF ficam vazias')
  }

  const externalId = record.id === undefined || record.id === null ? url : `sbc-${record.id}`

  const candidate: CandidateEvent = {
    externalId,
    name,
    startDate: start.date,
    endDate: end.date,
    timezone: SITE_TIMEZONE,
    status: 'confirmed',
    format,
    city,
    state,
    country: 'BR',
    venue,
    categories: categoriesOf(name, tags),
    signals: [name, description, ...tags].filter(Boolean),
    links: [{ title: 'Página do evento', url }],
    image: null,
    sources: [{ provider: PROVIDER, url, fetchedAt: context.fetchedAt }],
    notes,
  }

  return { kind: 'candidate', candidate }
}

export interface SbcPage {
  total: number | null
  events: unknown[]
}

/** `{ total, events }` as published; `null` when the body is not that shape. */
export function parseSbcPage(body: unknown): SbcPage | null {
  const record = asRecord(body)
  if (!record) return null
  const events = record.events
  if (!Array.isArray(events)) return null
  const total = typeof record.total === 'number' ? record.total : Number(record.total)
  return { total: Number.isFinite(total) ? total : null, events }
}

/**
 * Walks the endpoint page by page until `total` is covered or the page cap is
 * reached. Never throws for a provider problem: a refused or unreadable page
 * comes back as a warning so `run.ts` can shout instead of reporting an empty
 * academic calendar.
 */
export async function fetchSbc(options: AdapterOptions = {}): Promise<AdapterResult> {
  const now = clock(options)
  const fetchedAt = stamp(now)
  const fetchImpl = http(options)
  const limit = options.limit ?? MAX_CANDIDATES

  const warnings: AdapterResult['warnings'] = []
  const filtered: FilteredRecord[] = []
  const notes: string[] = []
  const candidates: CandidateEvent[] = []

  let requests = 0
  let total: number | null = null
  let seen = 0
  let page = 1

  for (; page <= MAX_PAGES; page += 1) {
    const url = `${ENDPOINT}?per_page=${PER_PAGE}&page=${page}`
    requests += 1

    let response: Response
    try {
      response = await fetchImpl(url, { headers: { accept: 'application/json' } })
    }
    catch (error) {
      warnings.push({
        code: 'blocked',
        url,
        message: `falha de rede: ${error instanceof Error ? error.message : String(error)}`,
      })
      break
    }
    if (!response.ok) {
      warnings.push({ code: 'blocked', url, message: `HTTP ${response.status}` })
      break
    }

    let body: unknown
    try {
      body = await response.json()
    }
    catch {
      warnings.push({ code: 'shape-changed', url, message: 'a resposta não é JSON' })
      break
    }

    const parsedPage = parseSbcPage(body)
    if (!parsedPage) {
      warnings.push({
        code: 'shape-changed',
        url,
        message: 'a resposta não traz `events[]`; a rota do The Events Calendar mudou',
      })
      break
    }

    total ??= parsedPage.total
    if (parsedPage.events.length === 0) break
    seen += parsedPage.events.length

    for (const record of parsedPage.events) {
      const parsed = toSbcCandidate(record, { fetchedAt })
      if (parsed.kind === 'filtered') {
        filtered.push(parsed.filtered)
        continue
      }
      candidates.push(parsed.candidate)
    }

    if (total !== null && seen >= total) break
    if (candidates.length >= limit) break
  }

  if (candidates.length > limit) candidates.length = limit
  if (candidates.length >= limit && total !== null && seen < total) {
    notes.push(`limite de ${limit} candidatos atingido com ${seen}/${total} registro(s) lidos`)
  }

  if (page > MAX_PAGES && total !== null && seen < total) {
    warnings.push({
      code: 'partial',
      url: `${ENDPOINT}?per_page=${PER_PAGE}&page=${MAX_PAGES}`,
      message: `limite de ${MAX_PAGES} páginas por execução atingido: ${seen}/${total} registro(s), o resto não foi lido`,
    })
  }

  if (requests > 0 && candidates.length === 0 && !warnings.some(warning => warning.code === 'shape-changed')) {
    warnings.push({
      code: 'zero-results',
      url: `${ENDPOINT}?per_page=${PER_PAGE}&page=1`,
      message: 'a fonte respondeu sem nenhum evento futuro utilizável',
    })
  }

  notes.push(
    '`?ical=1` responde 403: o JSON do The Events Calendar é o único caminho legível',
    `janela: a rota devolve os eventos futuros (${total ?? 'total não publicado'} no total)`,
  )
  if (!options.includePast) {
    notes.push('edições passadas não são lidas: a rota publica a janela futura')
  }

  return {
    source: 'sbc',
    fetchedAt,
    candidates,
    filtered,
    warnings,
    requests,
    notes,
  }
}

export const sbcAdapter = {
  name: 'sbc',
  description: 'Eventos da SBC (Sociedade Brasileira de Computação) via REST do The Events Calendar',
  fetch: fetchSbc,
}
