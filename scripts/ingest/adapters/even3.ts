/**
 * Even3 (even3.com.br) — the platform where Brazilian academic and corporate
 * computing events publish registration and calls for papers.
 *
 * There is no public API, measured 2026-12-07: `api.even3.com.br` does not
 * resolve and `/api/...` answers 404. What is public:
 *
 *   1. the sitemap index https://www.even3.com.br/sitemap2/sitemap/ lists 129
 *      sitemaps; six of them are named `eventoindividual-futuros_001` .. `_006`
 *      and together hold 5.068 future event URLs (one request for the index,
 *      six for the event sitemaps);
 *   2. every event page carries one JSON-LD block with `@type: Event`, `name`,
 *      `startDate`, `endDate`, `eventAttendanceMode`, `eventStatus`, `location`
 *      (Place/PostalAddress) and `offers[]` priced in BRL.
 *
 * `robots.txt` allows general crawling and blocks only `/documentos/`,
 * `/streaming/`, `/public/` and `/evento/report`, so both surfaces above are
 * inside the directive. The page publishes no reuse terms, so this adapter takes
 * facts and the link only (ADR 004): no description, no speaker list, no
 * organiser prose.
 *
 * The corpus is dominated by non-tech events — birthdays, courses, academic
 * congresses. Of the 5.068 future URLs, 979 matched even a loose keyword probe
 * and a spot check of 40 random ones found a single tech event, so fetching
 * detail for every URL would be thousands of requests for a handful of events.
 * The keyword filter therefore runs **offline on the slug** (the slug carries the
 * event name) and only survivors cost a request: one index + six sitemaps + at
 * most `MAX_DETAIL_PAGES` event pages per run.
 *
 * Known provider quirks, all confirmed live:
 * - `startDate` is truncated on some pages (`2026-12-23T :00.000-03:00`, hour
 *   missing). The day is the part the pages get right, so a truncated start date
 *   is kept as the day alone with a note, and a value with no readable day is
 *   dropped with a recorded reason. `endDate` is *not* recovered: the platform
 *   also corrupts its month (a 2026-12-23 event ends `2027-02-23`), so it is
 *   left absent with a note instead of inventing a two-month event.
 * - `address.addressLocality` is often null, so `city` stays null — the same
 *   choice `guild.ts` makes — and the strict schema decides downstream.
 * - `address.addressRegion` holds the state *name* ("Amazonas"), not the UF, so
 *   it goes through the name->UF map `luma.ts` already has.
 * - `eventStatus` is published, so a cancelled or postponed edition is dropped
 *   instead of being written as a confirmed event.
 */

import type { EventFormat } from '../../../shared/event-schema'
import { ISO_DATE_PATTERN } from '../../../shared/event-schema'
import type { CanonicalCategory } from '../../../shared/taxonomy'

import {
  type AdapterOptions,
  type AdapterResult,
  type CandidateEvent,
  type CandidatePrice,
  type FilteredRecord,
  clock,
  http,
  stamp,
} from '../types'
import { toUf } from './luma'

const PROVIDER = 'even3'
const SITEMAP_INDEX_URL = 'https://www.even3.com.br/sitemap2/sitemap/'
/** The six sitemaps that hold future events; the index names them like this. */
const FUTURE_SITEMAP_MARKER = 'eventoindividual-futuros'
/** Detail pages fetched per run: each one is a request to the host. */
const MAX_DETAIL_PAGES = 60

/**
 * One word the slug filter accepts. `match` is deaccented lowercase and may
 * contain spaces (the slug's dashes are folded to spaces before matching).
 *
 * The list is deliberately conservative: this filter only decides which pages
 * are *read*, so a missing word costs a discovery, while a loose one costs a
 * request per false positive. Every entry says why it is here.
 */
export interface TechKeyword {
  /** Literal found in the slug; word-bounded on both sides unless `stem`. */
  match: string
  /** `true` lets the word continue (`python` -> `pythonbrasil`). */
  stem?: boolean
  /** Canonical category the word implies when it appears in a title. */
  category?: CanonicalCategory
  why: string
}

export const TECH_KEYWORDS: readonly TechKeyword[] = [
  // Inteligência artificial.
  { match: 'ia', category: 'ai', why: 'sigla usada nos nomes ("Semana de IA", "IA na prática")' },
  { match: 'ai', category: 'ai', why: 'mesma sigla em inglês, comum em "AI Summit"/"Build with AI"' },
  { match: 'llm', category: 'ai', why: 'modelos de linguagem, tema recorrente em 2026' },
  { match: 'genai', stem: true, category: 'ai', why: 'grafia colada de "gen AI"' },
  { match: 'inteligencia artificial', category: 'ai', why: 'nome do tema por extenso' },
  { match: 'machine learning', category: 'ai', why: 'nome do tema por extenso em inglês' },
  { match: 'ml', category: 'ai', why: 'sigla de machine learning em nomes como "ML Brasil"' },

  // Dados.
  { match: 'dados', category: 'data', why: '"dados" é a palavra dos eventos de engenharia/ciência de dados' },
  { match: 'data science', category: 'data', why: 'nome do campo em inglês' },
  { match: 'big data', category: 'data', why: 'nome do campo em inglês' },
  { match: 'analytics', category: 'data', why: 'nome de trilha usado por eventos de dados' },

  // Cloud native.
  { match: 'kubernetes', category: 'cloud-native', why: 'tema central dos eventos cloud native' },
  { match: 'k8s', category: 'cloud-native', why: 'abreviação de Kubernetes' },
  { match: 'docker', category: 'cloud-native', why: 'contêineres, tema de meetups e workshops' },
  { match: 'cncf', category: 'cloud-native', why: 'fundação que organiza KCDs e meetups' },
  { match: 'cloud', stem: true, category: 'cloud-native', why: 'guarda-chuva de cloud; também casa "cloudnative"' },
  { match: 'aws', category: 'cloud-native', why: 'trilha de cloud mais comum nos eventos brasileiros' },
  { match: 'azure', category: 'cloud-native', why: 'trilha de cloud da Microsoft' },
  { match: 'gcp', category: 'cloud-native', why: 'sigla de Google Cloud Platform' },
  { match: 'serverless', category: 'cloud-native', why: 'tema de arquitetura em nuvem' },

  // DevOps.
  { match: 'devops', stem: true, category: 'devops', why: 'cultura/tema, e casa "devopsdays"' },
  { match: 'devsecops', stem: true, category: 'devops', why: 'variante de DevOps' },
  { match: 'sre', category: 'devops', why: 'sigla de site reliability engineering' },
  { match: 'gitops', category: 'devops', why: 'tema de operação de plataforma' },
  { match: 'observabilidade', category: 'devops', why: 'trilha de operação' },
  { match: 'observability', category: 'devops', why: 'mesma trilha em inglês' },

  // Python.
  { match: 'python', stem: true, category: 'python', why: 'linguagem, e casa "pythonbrasil"/"pythonrio"' },
  { match: 'pyladies', stem: true, category: 'python', why: 'comunidade Python' },
  { match: 'django', category: 'python', why: 'framework Python com conferência própria' },

  // Backend.
  { match: 'backend', category: 'backend', why: 'trilha de desenvolvimento servidor' },
  { match: 'back end', category: 'backend', why: 'grafia separada da mesma trilha' },
  { match: 'api', category: 'backend', why: 'tema de integração/serviços' },
  { match: 'java', stem: true, category: 'backend', why: 'linguagem, e casa "javaneiros"/"javace"' },
  { match: 'golang', category: 'backend', why: 'linguagem Go pelo nome usado nas conferências' },
  { match: 'rust', category: 'backend', why: 'linguagem; sem `stem` para não casar "rustica"/"rustico"' },
  { match: 'ruby', stem: true, category: 'backend', why: 'linguagem, e casa "rubyconf"' },
  { match: 'php', stem: true, category: 'backend', why: 'linguagem, e casa "phpeste"/"phpbench"' },
  { match: 'elixir', stem: true, category: 'backend', why: 'linguagem, e casa "elixirconf"' },
  { match: 'kotlin', stem: true, category: 'backend', why: 'linguagem de JVM e Android' },
  { match: 'nodejs', category: 'backend', why: 'runtime Node pelo nome usado em eventos' },
  { match: 'node', stem: true, category: 'backend', why: '"node" casa "nodebr"/"nodejs" nos nomes de comunidade' },
  { match: 'laravel', category: 'backend', why: 'framework PHP com conferência própria' },
  { match: 'rails', category: 'backend', why: 'framework Ruby; casa "Tropical on Rails"' },

  // Frontend.
  { match: 'frontend', category: 'frontend', why: 'trilha de desenvolvimento cliente' },
  { match: 'front end', category: 'frontend', why: 'grafia separada da mesma trilha' },
  { match: 'react', stem: true, category: 'frontend', why: 'framework, e casa "reactconf"' },
  { match: 'vue', category: 'frontend', why: 'framework; palavra isolada, então sem `stem`' },
  { match: 'angular', category: 'frontend', why: 'framework' },
  { match: 'javascript', category: 'frontend', why: 'linguagem' },
  { match: 'typescript', category: 'frontend', why: 'linguagem' },
  { match: 'css', category: 'frontend', why: 'tema de frontend' },

  // Mobile.
  { match: 'mobile', category: 'mobile', why: 'trilha de desenvolvimento móvel' },
  { match: 'android', stem: true, category: 'mobile', why: 'plataforma, e casa "androidsummit"' },
  { match: 'ios', category: 'mobile', why: 'plataforma; palavra isolada, então sem `stem`' },
  { match: 'flutter', stem: true, category: 'mobile', why: 'framework móvel' },
  { match: 'swift', category: 'mobile', why: 'linguagem da Apple' },

  // Segurança.
  { match: 'seguranca', category: 'security', why: 'tema por extenso em português' },
  { match: 'security', category: 'security', why: 'mesmo tema em inglês' },
  { match: 'appsec', category: 'security', why: 'trilha de segurança de aplicação' },
  { match: 'infosec', category: 'security', why: 'trilha de segurança da informação' },
  { match: 'cybersecurity', category: 'security', why: 'nome do campo em inglês' },
  { match: 'pentest', stem: true, category: 'security', why: 'tema de segurança ofensiva' },
  { match: 'ctf', category: 'security', why: 'capture the flag, formato de competição' },

  // UX.
  { match: 'ux', category: 'ux', why: 'sigla de experiência de usuário' },
  { match: 'design system', category: 'ux', why: 'tema de design de interface' },
  { match: 'acessibilidade', category: 'ux', why: 'trilha de acessibilidade' },
  { match: 'a11y', stem: true, category: 'ux', why: 'abreviação de acessibilidade usada em nomes de evento' },

  // Arquitetura.
  { match: 'arquitetura de software', category: 'architecture', why: 'tema por extenso; sem só "arquitetura" para não casar arquitetura civil' },
  { match: 'microsservicos', category: 'architecture', why: 'tema de arquitetura' },
  { match: 'system design', category: 'architecture', why: 'mesmo tema em inglês' },

  // Open source.
  { match: 'open source', category: 'open-source', why: 'tema por extenso' },
  { match: 'opensource', category: 'open-source', why: 'grafia colada do mesmo tema' },

  // Web.
  { match: 'web', category: 'web', why: 'plataforma web, palavra isolada' },
  { match: 'webdev', category: 'web', why: 'trilha de desenvolvimento web' },
  { match: 'web dev', category: 'web', why: 'grafia separada da mesma trilha' },
  { match: 'js', category: 'web', why: 'sigla de JavaScript em nomes como "encontro-js"' },
  { match: 'nextjs', category: 'web', why: 'framework web' },
  { match: 'nuxt', category: 'web', why: 'framework web' },

  // Sinais de tecnologia sem categoria canônica própria.
  { match: 'tecnologia', why: '"tecnologia" nomeia semanas e feiras do setor' },
  { match: 'tech', why: 'mesmo sinal em inglês ("Tech Week", "Tech Day")' },
  { match: 'software', why: 'engenharia de software por extenso' },
  { match: 'programacao', why: '"programação" nomeia semanas e olimpíadas de programação' },
  { match: 'codigo', why: '"código" aparece em nomes como "Código na prática"' },
  { match: 'computacao', why: '"computação" nomeia congressos acadêmicos da área' },
  { match: 'engenharia de software', why: 'nome do curso/área por extenso' },
  { match: 'dev', why: 'o próprio vocativo das comunidades ("Dev Day", "Dev 2027")' },
  { match: 'devfest', stem: true, why: 'marca dos eventos GDG' },
  { match: 'devday', stem: true, why: 'marca de eventos de comunidade' },
  { match: 'devrel', why: 'trilha de developer relations' },
  { match: 'hackathon', stem: true, why: 'formato de evento de tecnologia' },
  { match: 'git', why: 'ferramenta, aparece em nomes de workshop e encontro' },
  { match: 'linux', why: 'sistema, aparece em nomes de comunidade e install fest' },
  { match: 'desenvolvedor', stem: true, why: '"desenvolvedores" nomeia encontros ("Encontro de Desenvolvedores")' },
  { match: 'qa', why: 'sigla de qualidade de software' },
]

function escapeLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Word-bounded left, word-bounded right unless the entry is a stem. */
function compileKeyword(keyword: TechKeyword): RegExp {
  const literal = escapeLiteral(keyword.match)
  const right = keyword.stem ? '' : '(?![a-z0-9])'
  return new RegExp(`(?:^|[^a-z0-9])${literal}${right}`)
}

/** Compiled once at import: the slug filter tests ~5.000 URLs per run. */
const KEYWORD_PATTERNS = TECH_KEYWORDS.map(keyword => ({ keyword, pattern: compileKeyword(keyword) }))

/**
 * Slugs that wear a tech word but belong to another profession or product.
 *
 * Measured on the 5.068 future events of 2026-12-07: `seguranca` alone matched
 * 16 slugs, and 14 of them were patient safety ("segurança do paciente",
 * "capacitação em bomba de infusão"); `angular` matched "pedra angular" and
 * `mobile` matched "Mobile Legends". The exclusion wins over every keyword
 * match, and each line names the keyword it protects.
 */
export const NOISE_PATTERNS: readonly { pattern: RegExp, why: string }[] = [
  { pattern: /seguranca (do|no|da) (paciente|preparo|trabalho)|bomba de infusao|infusao|medicamentos|enfermagem/, why: 'protege `seguranca`: segurança do paciente e de medicação são de saúde' },
  { pattern: /nutricao|fisioterapia|odontologia|farmacia|biomedicina|zootecnia|veterinaria|agronomia/, why: 'cursos e semanas dessas áreas citam tecnologia no nome' },
  { pattern: /direito|advocacia|juridic|juridico/, why: 'evento de direito que cita tecnologia ou IA' },
  { pattern: /pedra angular/, why: 'protege `angular`: a pedra, não o framework' },
  { pattern: /mobile legends|audiovisual mobile/, why: 'protege `mobile`: jogo e vídeo, não desenvolvimento móvel' },
  { pattern: /radio web|web palestra|web conferencia|webconferencia/, why: 'protege `web`: rádio e webinar não são desenvolvimento web' },
  { pattern: /contabilidade|administracao de empresas|recursos humanos/, why: 'curso de gestão com “tecnologia” ou “dados” no título' },
]

/** True when the slug matches a profession or product the tech words do not mean. */
export function isNoiseSlug(value: string): boolean {
  const text = normalizeForMatch(/^https?:\/\//i.test(value) ? slugOf(value) : value)
  return NOISE_PATTERNS.some(entry => entry.pattern.test(text))
}

/**
 * Lowercase, accent-free, alphanumerics only. A slug (`semana-de-python-813000`)
 * and a title (`Semana de Python`) normalize to the same text, so one list
 * serves the offline filter and the category guess.
 */
export function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Last path segment of a sitemap URL: `devopsdays-recife-770771`. */
export function slugOf(pageUrl: string): string {
  let path = pageUrl
  try {
    path = new URL(pageUrl).pathname
  }
  catch {
    // Not a URL: treat the input itself as the slug.
  }
  const segments = path.split('/').filter(Boolean)
  return segments[segments.length - 1] ?? ''
}

/**
 * Whether a URL (or a bare slug) names a tech event. Word-bounded on purpose: a
 * substring test would let `ia` match "oficina" and `dev` match "devocional",
 * which is exactly how a filter like this turns into thousands of requests.
 */
export function hasTechSlug(value: string): boolean {
  const slug = /^https?:\/\//i.test(value) ? slugOf(value) : value
  if (isNoiseSlug(slug)) return false
  const text = normalizeForMatch(slug)
  return KEYWORD_PATTERNS.some(entry => entry.pattern.test(text))
}

/** Canonical categories the title states, or `['community']` when it states none. */
export function categoriesOf(title: string): CanonicalCategory[] {
  const text = normalizeForMatch(title)
  const found: CanonicalCategory[] = []
  for (const { keyword, pattern } of KEYWORD_PATTERNS) {
    if (!keyword.category || found.includes(keyword.category)) continue
    if (pattern.test(text)) found.push(keyword.category)
  }
  return found.length > 0 ? found : ['community']
}

/** `<loc>` values of a sitemap index or a sitemap; one parser for both. */
export function parseSitemapLocs(xml: string): string[] {
  const locs: string[] = []
  const pattern = /<loc>\s*([^<\s]+)\s*<\/loc>/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(xml)) !== null) {
    const value = (match[1] ?? '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, '\'')
      .trim()
    if (/^https?:\/\//i.test(value)) locs.push(value)
  }
  return locs
}

/** The six `eventoindividual-futuros_00N` sitemaps of the index. */
export function futureSitemaps(locs: readonly string[]): string[] {
  return locs.filter(url => url.includes(FUTURE_SITEMAP_MARKER))
}

export interface Even3Offer {
  '@type'?: string
  price?: unknown
  priceCurrency?: string | null
  availability?: string | null
  name?: string | null
  url?: string | null
}

export interface Even3PostalAddress {
  '@type'?: string
  streetAddress?: string | null
  addressLocality?: string | null
  postalCode?: unknown
  addressRegion?: string | null
  addressCountry?: string | null
}

export interface Even3Place {
  '@type'?: string
  name?: string | null
  url?: string | null
  address?: Even3PostalAddress | null
}

/** The JSON-LD `Event` block, as far as this adapter reads it. */
export interface Even3EventLd {
  '@type'?: string | string[]
  name?: string | null
  startDate?: string | null
  endDate?: string | null
  eventAttendanceMode?: string | null
  eventStatus?: string | null
  location?: Even3Place | Even3Place[] | null
  offers?: Even3Offer | Even3Offer[] | null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

/** Every `application/ld+json` block on the page; a broken one is skipped. */
export function parseJsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = []
  const pattern = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(html)) !== null) {
    const raw = match[1]?.trim()
    if (!raw) continue
    try {
      blocks.push(JSON.parse(raw) as unknown)
    }
    catch {
      // One malformed block must not hide the next one.
    }
  }
  return blocks
}

function isEventType(value: unknown): boolean {
  if (typeof value === 'string') return value.toLowerCase() === 'event'
  if (Array.isArray(value)) return value.some(entry => isEventType(entry))
  return false
}

/** The page's `@type: Event` block, or null when the markup changed. */
export function findEventJsonLd(html: string): Even3EventLd | null {
  const blocks = parseJsonLdBlocks(html).flatMap(block => Array.isArray(block) ? block : [block])
  for (const block of blocks) {
    const record = asRecord(block)
    if (record && isEventType(record['@type'])) return record as Even3EventLd
  }
  return null
}

/**
 * A published date, kept verbatim when it parses.
 *
 * The platform truncates some values (`2026-12-23T :00.000-03:00`), and a
 * truncated timestamp is not a date to guess from: `parseEven3Date` refuses it,
 * `dayOfTruncatedDate` recovers only the day from the start date, and the caller
 * decides. `Date.parse` alone is not enough — it rolls `2026-02-30` over to March.
 */
export function parseEven3Date(value: unknown): string | null {
  const raw = text(value)
  if (!raw) return null
  if (!calendarDayOf(raw)) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  if (!ISO_DATE_PATTERN.test(raw)) return null
  return Number.isNaN(Date.parse(raw)) ? null : raw
}

/** The `YYYY-MM-DD` prefix of a timestamp, when it is a real calendar day. */
function calendarDayOf(value: string): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!day?.[1] || !day[2] || !day[3]) return null
  const [year, month, date] = [Number(day[1]), Number(day[2]), Number(day[3])]
  const probe = new Date(Date.UTC(year, month - 1, date))
  const real = probe.getUTCFullYear() === year
    && probe.getUTCMonth() === month - 1
    && probe.getUTCDate() === date
  return real ? `${day[1]}-${day[2]}-${day[3]}` : null
}

/**
 * The day a truncated timestamp still publishes (`2026-12-23T :00.000-03:00` ->
 * `2026-12-23`), or null when the value has no day to recover. Used for the start
 * date only: the platform also corrupts the *month* of some end dates (a
 * 2026-12-23 event ends `2027-02-23`), so a recovered end date would be a lie.
 */
export function dayOfTruncatedDate(value: unknown): string | null {
  const raw = text(value)
  if (!raw) return null
  const day = calendarDayOf(raw)
  return day && raw.length > day.length ? day : null
}

/** `https://schema.org/OnlineEventAttendanceMode` -> the schema's format. */
export function formatOf(event: Even3EventLd): EventFormat {
  const mode = text(event.eventAttendanceMode)
  if (!mode) return 'in-person'
  if (/OnlineEventAttendanceMode/i.test(mode)) return 'online'
  if (/MixedEventAttendanceMode/i.test(mode)) return 'hybrid'
  return 'in-person'
}

function firstPlace(location: Even3EventLd['location']): Even3Place | null {
  if (Array.isArray(location)) return asRecord(location[0]) as Even3Place | null
  return asRecord(location) as Even3Place | null
}

function toCountry(value: string | null): string | undefined {
  const upper = value?.trim().toUpperCase()
  return upper && /^[A-Z]{2}$/.test(upper) ? upper : undefined
}

function toAmount(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(text(value) ?? Number.NaN)
  if (!Number.isFinite(parsed)) return null
  return Math.round(parsed * 100) / 100
}

export interface Even3Price {
  price: CandidatePrice | null
  note?: string
}

/**
 * The cheapest published BRL price above zero. A zero-price offer is "no price",
 * not "R$ 0", and a price the platform states in another currency is not a
 * Brazilian price at all: it stays absent, with the currency said out loud.
 */
export function priceOf(offers: Even3EventLd['offers']): Even3Price {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : []
  const priced = list
    .map(offer => ({
      currency: text(offer?.priceCurrency)?.toUpperCase() ?? null,
      amount: toAmount(offer?.price),
    }))
    .filter((entry): entry is { currency: string | null, amount: number } =>
      entry.amount !== null && entry.amount > 0)

  if (priced.length === 0) return { price: null }

  const brl = priced.filter(entry => entry.currency === 'BRL')
  if (brl.length === 0) {
    const currencies = [...new Set(priced.map(entry => entry.currency ?? 'sem moeda'))].join('/')
    return {
      price: null,
      note: `preço publicado em ${currencies}, não em BRL; o valor não é copiado para o registro`,
    }
  }

  const cheapest = brl.reduce((best, entry) => (entry.amount < best.amount ? entry : best))
  return { price: { from: cheapest.amount, currency: 'BRL' } }
}

export interface Even3ParseContext {
  fetchedAt: string
  /** The event page the JSON-LD came from. */
  pageUrl: string
}

export type Even3ParseResult =
  | { kind: 'candidate', candidate: CandidateEvent }
  | { kind: 'filtered', filtered: FilteredRecord }

/** `https://www.even3.com.br/semana-de-python-813000/` -> `813000`. */
export function externalIdOf(pageUrl: string): string {
  const slug = slugOf(pageUrl)
  return /-(\d+)$/.exec(slug)?.[1] ?? slug
}

/**
 * One JSON-LD Event -> one candidate, or a recorded reason to drop it. Pure: the
 * tests call this with payloads the live pages served.
 */
export function toEven3Candidate(event: Even3EventLd, context: Even3ParseContext): Even3ParseResult {
  const name = text(event.name)
  const pageUrl = text(context.pageUrl)

  if (!name || !pageUrl || !/^https?:\/\//i.test(pageUrl)) {
    return {
      kind: 'filtered',
      filtered: { name: name ?? '(sem nome)', reason: 'registro sem nome ou sem URL pública' },
    }
  }

  const eventStatus = text(event.eventStatus)
  if (eventStatus && /EventCancelled|EventPostponed/i.test(eventStatus)) {
    return {
      kind: 'filtered',
      filtered: { name, reason: `a plataforma marca o evento como ${eventStatus.split('/').pop()}` },
    }
  }

  const publishedStart = text(event.startDate)
  const exactStart = parseEven3Date(publishedStart)
  // A truncated hour still publishes its day, and the day is the part the live
  // pages get right: recover it and never invent a time. No day at all drops the
  // candidate instead of putting it in the wrong year.
  const startDate = exactStart ?? dayOfTruncatedDate(publishedStart)
  if (!startDate) {
    return {
      kind: 'filtered',
      filtered: {
        name,
        reason: publishedStart
          ? `data de início publicada não é interpretável ("${publishedStart}")`
          : 'a página não publica data de início',
      },
    }
  }

  const rawEnd = text(event.endDate)
  const endDate = parseEven3Date(rawEnd)
  const place = firstPlace(event.location)
  const address = asRecord(place?.address) as Even3PostalAddress | null
  const city = text(address?.addressLocality)
  const region = text(address?.addressRegion)
  const state = toUf(region)
  const country = toCountry(text(address?.addressCountry))
  const format = formatOf(event)
  const { price, note: priceNote } = priceOf(event.offers)

  const notes: string[] = []
  if (exactStart === null && publishedStart) {
    notes.push(`hora publicada truncada ("${publishedStart}"); o registro fica com o dia, a única parte confiável`)
  }
  if (rawEnd && !endDate) notes.push(`data de término publicada não é interpretável ("${rawEnd}"); fica ausente`)
  if (!text(event.eventAttendanceMode)) notes.push('a página não publica eventAttendanceMode; o formato assume presencial')
  if (!address) notes.push('a página não publica endereço; cidade e estado ficam ausentes')
  else if (city === null) {
    notes.push('addressLocality nulo na página; a cidade fica ausente e a validação do schema decide')
  }
  if (region !== null && state === null) {
    notes.push(`addressRegion "${region}" não é UF nem nome de estado conhecido; o estado fica ausente`)
  }
  if (priceNote) notes.push(priceNote)

  const candidate: CandidateEvent = {
    externalId: externalIdOf(pageUrl),
    name,
    startDate,
    endDate,
    // The platform publishes a start date or it would not be in the "futuros"
    // sitemap; a page that states cancelled/postponed was dropped above.
    status: 'confirmed',
    format,
    city,
    state,
    ...(country ? { country } : {}),
    price,
    categories: categoriesOf(name),
    links: [{ title: 'Página do evento no Even3', url: pageUrl }],
    sources: [{ provider: PROVIDER, url: pageUrl, fetchedAt: context.fetchedAt }],
    notes,
  }

  return { kind: 'candidate', candidate }
}

/** 403/429/5xx mean the host is refusing: stop asking instead of insisting. */
function isHostStop(status: number): boolean {
  return status === 403 || status === 429 || status >= 500
}

interface FetchOutcome {
  body: string | null
  /** The host refused this request; the run stops asking. */
  stop: boolean
}

async function getText(
  fetchImpl: typeof fetch,
  url: string,
  requests: { count: number },
  warnings: AdapterResult['warnings'],
  code: 'blocked' | 'partial',
): Promise<FetchOutcome> {
  requests.count += 1

  let response: Response
  try {
    response = await fetchImpl(url, { headers: { accept: 'text/html,application/xml' } })
  }
  catch (error) {
    warnings.push({
      code,
      url,
      message: `falha de rede: ${error instanceof Error ? error.message : String(error)}`,
    })
    return { body: null, stop: true }
  }

  if (!response.ok) {
    // A refusal is `blocked` by contract even when one page of a set failed;
    // the caller's `partial` is for the pages that simply are not there.
    warnings.push({ code: isHostStop(response.status) ? 'blocked' : code, url, message: `HTTP ${response.status}` })
    return { body: null, stop: isHostStop(response.status) }
  }

  try {
    return { body: await response.text(), stop: false }
  }
  catch {
    warnings.push({ code: 'shape-changed', url, message: 'a resposta não veio como texto' })
    return { body: null, stop: false }
  }
}

/**
 * Runs the adapter in four bounded phases: the index (1 request), the future
 * sitemaps (6), the offline slug filter (no request), then one page per
 * surviving candidate up to `MAX_DETAIL_PAGES`. Never throws for a provider
 * problem: a closed or reshaped source comes back as `warnings`, and `run.ts`
 * shouts about a silent zero.
 */
export async function fetchEven3(options: AdapterOptions = {}): Promise<AdapterResult> {
  const now = clock(options)
  const fetchedAt = stamp(now)
  const fetchImpl = http(options)
  const limit = options.limit ?? MAX_DETAIL_PAGES
  const includePast = options.includePast === true

  const requests = { count: 0 }
  const warnings: AdapterResult['warnings'] = []
  const filtered: FilteredRecord[] = []
  const notes: string[] = []
  const candidates: CandidateEvent[] = []

  // Phase 1 — the sitemap index.
  const index = await getText(fetchImpl, SITEMAP_INDEX_URL, requests, warnings, 'blocked')
  if (index.body === null) {
    return {
      source: 'even3',
      fetchedAt,
      candidates,
      filtered,
      warnings,
      requests: requests.count,
      notes,
    }
  }

  const indexLocs = parseSitemapLocs(index.body)
  const sitemaps = futureSitemaps(indexLocs)
  if (sitemaps.length === 0) {
    warnings.push({
      code: 'shape-changed',
      url: SITEMAP_INDEX_URL,
      message: `${indexLocs.length} sitemap(s) no índice, nenhum com "${FUTURE_SITEMAP_MARKER}": a listagem de eventos futuros mudou de nome`,
    })
    return { source: 'even3', fetchedAt, candidates, filtered, warnings, requests: requests.count, notes }
  }

  // Phase 2 — union of the future event URLs.
  const urls = new Set<string>()
  let halted = false

  for (const sitemapUrl of sitemaps) {
    if (halted) break
    const outcome = await getText(fetchImpl, sitemapUrl, requests, warnings, 'partial')
    if (outcome.stop) halted = true
    if (outcome.body === null) continue

    const locs = parseSitemapLocs(outcome.body)
    if (locs.length === 0) {
      warnings.push({
        code: 'shape-changed',
        url: sitemapUrl,
        message: 'o sitemap respondeu sem nenhum <loc>; o formato mudou',
      })
      continue
    }
    for (const loc of locs) urls.add(loc)
  }

  notes.push(
    `${sitemaps.length} sitemap(s) de eventos futuros entre ${indexLocs.length} do índice; `
    + `${urls.size} URL(s) de evento única(s)`,
  )
  if (includePast) {
    notes.push('o índice não publica sitemap de eventos passados; `includePast` não muda nada aqui')
  }

  // Phase 3 — the keyword filter, offline on the slug. The corpus is dominated
  // by birthdays, courses and academic congresses, so this is what keeps the
  // detail phase bounded.
  const tech = [...urls].filter(url => hasTechSlug(url))
  notes.push(
    `${urls.size - tech.length} URL(s) descartada(s) pelo filtro de palavra-chave no slug `
    + `(lista curada de ${TECH_KEYWORDS.length} termos); ${tech.length} candidata(s) de tecnologia`,
  )
  notes.push('encontros de comunidade sem palavra de tecnologia no nome não são descobertos por este adaptador')

  // Phase 4 — one page per candidate, capped.
  const wanted = tech.slice(0, limit)
  if (tech.length > wanted.length) {
    warnings.push({
      code: 'partial',
      message: `limite de ${limit} página(s) de detalhe atingido; ${tech.length - wanted.length} candidata(s) não lidas nesta execução`,
    })
  }

  let missingCity = 0

  for (const pageUrl of wanted) {
    if (halted) break

    const outcome = await getText(fetchImpl, pageUrl, requests, warnings, 'partial')
    if (outcome.stop) halted = true
    if (outcome.body === null) continue

    const event = findEventJsonLd(outcome.body)
    if (!event) {
      warnings.push({
        code: 'shape-changed',
        url: pageUrl,
        message: 'a página respondeu sem JSON-LD @type Event; o formato mudou',
      })
      filtered.push({ name: slugOf(pageUrl), reason: 'página sem JSON-LD @type Event' })
      continue
    }

    const parsed = toEven3Candidate(event, { fetchedAt, pageUrl })
    if (parsed.kind === 'filtered') {
      filtered.push(parsed.filtered)
      continue
    }
    if (parsed.candidate.format !== 'online' && parsed.candidate.city === null) missingCity += 1
    candidates.push(parsed.candidate)
  }

  if (halted) {
    notes.push('o host recusou uma requisição (403/429/5xx); a leitura parou para não insistir')
  }

  const droppedByDate = filtered.filter(entry => entry.reason.includes('data')).length
  if (droppedByDate > 0) {
    warnings.push({
      code: 'partial',
      message: `${droppedByDate} candidata(s) descartada(s) por data de início ilegível (o Even3 às vezes publica um valor que não é data)`,
    })
  }
  if (missingCity > 0) {
    warnings.push({
      code: 'partial',
      message: `${missingCity} evento(s) presencial(is) sem cidade (addressLocality nulo); a validação do schema os recusa`,
    })
  }

  if (candidates.length === 0) {
    warnings.push({
      code: 'zero-results',
      url: SITEMAP_INDEX_URL,
      message: 'nenhum candidato de tecnologia sobreviveu ao filtro e às páginas lidas; a fonte, a marcação ou a lista de palavras mudou',
    })
  }

  const priced = candidates.filter(candidate => candidate.price).length
  const online = candidates.filter(candidate => candidate.format === 'online').length
  notes.push(
    `${candidates.length} candidato(s): ${candidates.length - online} presencial(is)/híbrido(s), ${online} online; `
    + `${priced} com preço em BRL`,
  )
  notes.push(
    `custo da execução: ${requests.count} requisição(ões) — 1 índice + ${sitemaps.length} sitemap(s) + `
    + `${wanted.length} página(s) de detalhe`,
  )

  return {
    source: 'even3',
    fetchedAt,
    candidates,
    filtered,
    warnings,
    requests: requests.count,
    notes,
  }
}

export interface Even3Adapter {
  name: 'even3'
  description: string
  fetch: typeof fetchEven3
}

export const even3Adapter: Even3Adapter = {
  name: 'even3',
  description: 'Eventos futuros do even3.com.br (sitemap + JSON-LD, filtro de tecnologia no slug)',
  fetch: fetchEven3,
}
