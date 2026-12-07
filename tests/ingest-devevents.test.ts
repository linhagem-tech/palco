/**
 * dev.events adapter tests. Offline and deterministic: the network is a fake
 * `fetch` answering from the fixture below, and `throttleMs`/`cacheTtlMs` are
 * zero so no test waits or shares a cache entry.
 *
 * The fixture is a trimmed copy of the shape `https://dev.events/SA/BR` served
 * on 2026-12-07 (`docs/research/source-map-plataformas.md`): one JSON-LD block
 * per conference, `@type: EducationEvent`, `startDate`/`endDate` at
 * `T00:00:00.000+00:00`, `image` as a one-element array, `location.address`
 * without `addressCountry`, `addressRegion: "Brazil"` instead of a UF, and the
 * duplicated DevOpsDays Recife entry under its two spellings and two URLs.
 */

import { describe, expect, it } from 'vitest'

import {
  dayOf,
  deveventsAdapter,
  fetchDevevents,
  nameKey,
  parseDeveventsBlock,
  parseDeveventsPage,
} from '../scripts/ingest/adapters/devevents'

const LISTING_URL = 'https://dev.events/SA/BR'
const NOW = new Date('2026-12-07T12:00:00.000Z')
const FETCHED_AT = '2026-12-07T12:00:00.000Z'

function block(value: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(value)}</script>`
}

/** A country page: breadcrumb plus one block per conference, as the real page serves. */
function page(events: unknown[]): string {
  const breadcrumb = {
    '@context': 'http://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Conferences', item: 'https://dev.events/' },
      { '@type': 'ListItem', position: 2, name: 'Brazil', item: LISTING_URL },
    ],
  }
  return [
    '<!doctype html><html><head><title>Brazil · dev.events</title>',
    block(breadcrumb),
    ...events.map(block),
    '</head><body><h1>Brazil</h1></body></html>',
  ].join('\n')
}

function educationEvent(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    '@context': 'http://schema.org',
    '@type': 'EducationEvent',
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    image: ['https://res.cloudinary.com/eduardsi/image/upload/w_1000,c_fit/devevents-og.png'],
    ...overrides,
  }
}

function place(city: string): Record<string, unknown> {
  return {
    '@type': 'Place',
    address: { '@type': 'PostalAddress', addressLocality: city, addressRegion: 'Brazil' },
    name: `${city}, Brazil`,
  }
}

const RECIFE_A = educationEvent({
  name: 'Devopsdays Recife',
  startDate: '2026-12-12T00:00:00.000+00:00',
  endDate: '2026-12-12T00:00:00.000+00:00',
  url: 'https://dev.events/conferences/devopsdays-recife-mxmrbd0e',
  location: place('Recife'),
})

/** The same edition, spelled with its year and served under a second URL. */
const RECIFE_B = educationEvent({
  name: 'DevOpsDays Recife 2026',
  startDate: '2026-12-12T00:00:00.000+00:00',
  endDate: '2026-12-12T00:00:00.000+00:00',
  url: 'https://dev.events/conferences/dev-ops-days-recife-2026-sqzrolfg',
  location: place('Recife'),
})

const WEB_SUMMIT = educationEvent({
  name: 'Web Summit Rio',
  startDate: '2027-06-14T00:00:00.000+00:00',
  endDate: '2027-06-17T00:00:00.000+00:00',
  url: 'https://dev.events/conferences/web-summit-rio-awbqpsdb',
  location: place('Rio de Janeiro'),
})

/** Online blocks carry no `location` at all on the real page. */
const ONLINE_MASTERCLASS = educationEvent({
  name: 'The Principal Dev – Masterclass for Tech Leads',
  eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
  startDate: '2027-05-20T00:00:00.000+00:00',
  endDate: '2027-05-21T00:00:00.000+00:00',
  url: 'https://dev.events/conferences/principal-developer-online-5-2022',
  location: undefined,
})

const ELIXIRCONF = educationEvent({
  name: 'ElixirConf® BR 2027',
  eventAttendanceMode: 'https://schema.org/MixedEventAttendanceMode',
  startDate: '2027-05-20T00:00:00.000+00:00',
  endDate: '2027-05-21T00:00:00.000+00:00',
  url: 'https://dev.events/conferences/elixir-conf-br-2027-mbzdpfjl',
  location: place('Curitiba'),
})

/** The one block whose title carries a canonical keyword of its own. */
const GITEX = educationEvent({
  name: 'GITEX AI LATAM 2027',
  startDate: '2027-03-16T00:00:00.000+00:00',
  endDate: '2027-03-17T00:00:00.000+00:00',
  url: 'https://dev.events/conferences/gitex-ai-latam-2027-1xauu5ox',
  location: place('Sao Paulo'),
})

/** A real title with no tech word in it: the taxonomy must not invent one. */
const AGILE_TRENDS = educationEvent({
  name: 'Agile Trends 2027',
  startDate: '2027-05-04T00:00:00.000+00:00',
  endDate: '2027-05-07T00:00:00.000+00:00',
  url: 'https://dev.events/conferences/agile-trends-2027-jlxpt7l6',
  location: place('Sao Paulo'),
})

const PAGE = page([RECIFE_A, RECIFE_B, WEB_SUMMIT, GITEX, ONLINE_MASTERCLASS, ELIXIRCONF, AGILE_TRENDS])

function response(body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => JSON.parse(body) as unknown,
  } as Response
}

function fetchPage(body: string, status = 200): { fetchImpl: typeof fetch, seen: string[] } {
  const seen: string[] = []
  const fetchImpl = (async (input: string | URL) => {
    seen.push(String(input))
    return response(body, status)
  }) as unknown as typeof fetch
  return { fetchImpl, seen }
}

describe('devevents block parsing', () => {
  it('maps the published datetime to the day, without shifting the timezone', () => {
    expect(dayOf('2027-05-20T00:00:00.000+00:00')).toBe('2027-05-20')
    expect(dayOf('2026-12-12')).toBe('2026-12-12')
    expect(dayOf('2027-02-30T00:00:00.000+00:00')).toBeNull()
    expect(dayOf('amanhã')).toBeNull()
    expect(dayOf(undefined)).toBeNull()
  })

  it('drops edition years from the name key but keeps them out of the comparison', () => {
    expect(nameKey('Devopsdays Recife')).toBe('devopsdays recife')
    expect(nameKey('DevOpsDays Recife 2026')).toBe('devopsdays recife')
    expect(nameKey('ElixirConf® BR 2027')).toBe('elixirconf br')
    expect(nameKey('Trends Gov 2027')).not.toBe(nameKey('Agile Trends 2027'))
  })

  it('ignores JSON-LD that is not an EducationEvent', () => {
    expect(parseDeveventsBlock({ '@type': 'BreadcrumbList', itemListElement: [] })).toBeNull()
    expect(parseDeveventsBlock({ '@type': ['EducationEvent'], name: 'Sem data', url: 'https://dev.events/x' }))
      .toEqual({
        kind: 'filtered',
        filtered: { name: 'Sem data', reason: 'bloco EducationEvent sem startDate' },
      })
    // The page holds the breadcrumb too: only the seven event blocks are read.
    expect(parseDeveventsPage(PAGE)).toHaveLength(7)
  })
})

describe('fetchDevevents', () => {
  it('keeps one request to the country page and reports it', async () => {
    const { fetchImpl, seen } = fetchPage(PAGE)
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })

    expect(result.source).toBe('devevents')
    expect(result.fetchedAt).toBe(FETCHED_AT)
    expect(seen).toEqual([LISTING_URL])
    expect(result.requests).toBe(1)
    expect(result.notes?.some(note => note.includes('/SA/BR: 7 bloco(s) EducationEvent'))).toBe(true)
  })

  it('collapses the duplicate DevOpsDays Recife entry and keeps the first block', async () => {
    const { fetchImpl } = fetchPage(PAGE)
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })

    const names = result.candidates.map(candidate => candidate.name)
    expect(names.filter(name => name.startsWith('DevOpsDays') || name.startsWith('Devopsdays')))
      .toEqual(['Devopsdays Recife'])
    expect(result.candidates).toHaveLength(6)
    expect(result.filtered).toEqual([
      {
        name: 'DevOpsDays Recife 2026',
        reason: 'mesmo nome e dia de um bloco anterior (a fonte lista a edição duas vezes)',
      },
    ])
  })

  it('maps the published days to start and end without inventing a time of day', async () => {
    const { fetchImpl } = fetchPage(PAGE)
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })

    const webSummit = result.candidates.find(candidate => candidate.name === 'Web Summit Rio')
    expect(webSummit).toMatchObject({
      startDate: '2027-06-14',
      endDate: '2027-06-17',
      status: 'confirmed',
      format: 'in-person',
      city: 'Rio de Janeiro',
      state: null,
      country: 'BR',
    })

    // A one-day edition keeps the same day on both ends, as published.
    const recife = result.candidates.find(candidate => candidate.name === 'Devopsdays Recife')
    expect(recife).toMatchObject({ startDate: '2026-12-12', endDate: '2026-12-12' })

    const masterclass = result.candidates.find(candidate => candidate.name.startsWith('The Principal Dev'))
    expect(masterclass).toMatchObject({ startDate: '2027-05-20', endDate: '2027-05-21' })
  })

  it('maps city from addressLocality, format from attendance mode, and leaves state null', async () => {
    const { fetchImpl } = fetchPage(PAGE)
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })

    const byName = new Map(result.candidates.map(candidate => [candidate.name, candidate]))
    expect(byName.get('The Principal Dev – Masterclass for Tech Leads')).toMatchObject({
      format: 'online',
      city: null,
      state: null,
    })
    expect(byName.get('ElixirConf® BR 2027')).toMatchObject({ format: 'hybrid', city: 'Curitiba' })
    // `addressRegion` says "Brazil", never a UF: no adapter-side guess is allowed.
    expect(result.candidates.every(candidate => candidate.state === null)).toBe(true)
    expect(result.warnings).toEqual([])
  })

  it('infers categories from the title only, falling back to community', async () => {
    const { fetchImpl } = fetchPage(PAGE)
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })

    const byName = new Map(result.candidates.map(candidate => [candidate.name, candidate]))
    expect(byName.get('GITEX AI LATAM 2027')?.categories).toEqual(['ai'])
    expect(byName.get('Web Summit Rio')?.categories).toEqual(['web'])
    // No keyword in the title: `community`, never a guess at the nearest topic.
    expect(byName.get('Agile Trends 2027')?.categories).toEqual(['community'])
    // `Devopsdays` is a compound the shared keyword table does not know (`\bdevops\b`
    // needs a word boundary), so a title-only pass lands on the fallback; the
    // dedicated `devopsdays` adapter is what carries that family.
    expect(byName.get('Devopsdays Recife')?.categories).toEqual(['community'])
  })

  it('carries the image, the dev.events link and the provenance of the page it read', async () => {
    const { fetchImpl } = fetchPage(PAGE)
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })
    const webSummit = result.candidates.find(candidate => candidate.name === 'Web Summit Rio')

    expect(webSummit?.externalId).toBe('web-summit-rio-awbqpsdb')
    expect(webSummit?.links).toEqual([
      {
        title: 'Página no dev.events',
        url: 'https://dev.events/conferences/web-summit-rio-awbqpsdb',
      },
    ])
    expect(webSummit?.image).toEqual({
      src: 'https://res.cloudinary.com/eduardsi/image/upload/w_1000,c_fit/devevents-og.png',
      alt: 'Banner de Web Summit Rio',
      credit: 'https://dev.events/conferences/web-summit-rio-awbqpsdb',
    })
    expect(webSummit?.sources).toEqual([
      { provider: 'dev.events', url: LISTING_URL, fetchedAt: FETCHED_AT },
    ])
  })

  it('reports a page with zero events as shape-changed and zero-results, not an empty week', async () => {
    const { fetchImpl } = fetchPage(page([]))
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })

    expect(result.candidates).toEqual([])
    expect(result.requests).toBe(1)
    expect(result.warnings.map(warning => warning.code)).toEqual(['shape-changed', 'zero-results'])
  })

  it('reports a refusing page as blocked and stops after that one request', async () => {
    const { fetchImpl, seen } = fetchPage('nope', 403)
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })

    expect(result.candidates).toEqual([])
    expect(seen).toEqual([LISTING_URL])
    expect(result.warnings.map(warning => warning.code)).toEqual(['blocked', 'zero-results'])
  })

  it('honours the candidate limit and says it did', async () => {
    const { fetchImpl } = fetchPage(PAGE)
    const result = await fetchDevevents({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0, limit: 2 })

    expect(result.candidates).toHaveLength(2)
    expect(result.notes?.some(note => note.includes('limite de 2 candidatos atingido'))).toBe(true)
  })
})

describe('devevents adapter registration', () => {
  it('exposes the name `--source` accepts', () => {
    expect(deveventsAdapter.name).toBe('devevents')
    expect(deveventsAdapter.fetch).toBe(fetchDevevents)
  })
})
