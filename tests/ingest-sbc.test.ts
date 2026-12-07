/**
 * sbc adapter tests. Offline and deterministic: the two pages below are fixture
 * payloads shaped like the `wp-json/tribe/events/v1/events` answer measured on
 * 2026-12-07 (`{ total, events[] }`, `YYYY-MM-DD HH:MM:SS` dates, `venue` as an
 * object whose `venue` is free text, `all_day` on every academic event, the
 * modality as a `Presencial`/`Híbrido` category), `fetch` is a table of routes,
 * and the clock is pinned.
 *
 * The records are cut down from the real calendar and keep the three venue
 * spellings this adapter has to survive: a bare institution (`Unicamp/USP`), a
 * named venue with a `Cidade/UF` tail (HTML-escaped, as the API sends it), and an
 * empty venue.
 */

import { describe, expect, it } from 'vitest'

import {
  categoriesOf,
  decodeEntities,
  fetchSbc,
  formatOfVenue,
  namesOf,
  parseSbcPage,
  parseVenueText,
  toSbcCandidate,
  toSbcDate,
  venueTextOf,
} from '../scripts/ingest/adapters/sbc'
import { buildFrontmatterInput } from '../scripts/ingest/normalize'
import { eventFrontmatterStrictSchema } from '../shared/event-schema'

const NOW = new Date('2026-12-07T12:00:00.000Z')
const FETCHED_AT = NOW.toISOString()
const ENDPOINT = 'https://www.sbc.org.br/wp-json/tribe/events/v1/events'
const pageUrl = (page: number) => `${ENDPOINT}?per_page=50&page=${page}`

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/** URL -> canned answer. Anything else throws, so a stray request is visible. */
function router(routes: Record<string, () => Response>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input)
    const hit = routes[url]
    if (!hit) throw new Error(`unexpected fetch: ${url}`)
    return hit()
  }) as unknown as typeof fetch
}

/** One REST record; `venue` is the nested object the API really returns. */
function record(overrides: Record<string, unknown> & { id: number, title: string, start_date: string }) {
  return {
    url: `https://www.sbc.org.br/evento/evento-${overrides.id}/`,
    description: '',
    end_date: overrides.start_date,
    all_day: true,
    venue: { venue: '' },
    categories: [],
    tags: [],
    ...overrides,
  }
}

/** `Unicamp/USP` is an institution, not a city: no city and no UF are read. */
const MARATONA = record({
  id: 101,
  title: 'Escola de Verão da Maratona de Programação 2027',
  start_date: '2027-01-18 00:00:00',
  end_date: '2027-01-30 23:59:59',
  venue: { venue: 'Unicamp/USP' },
  categories: [{ id: 1, name: 'Presencial' }, { id: 2, name: 'Realizado' }],
})

/** The real venue is HTML-escaped by WordPress: `–` arrives as `&#8211;`. */
const COTB = record({
  id: 102,
  title: 'XVIII Computer on the Beach 2027',
  start_date: '2027-04-13 00:00:00',
  end_date: '2027-04-17 23:59:59',
  venue: { venue: 'Hotel Praia Brava &#8211; Praia Brava/SC' },
  categories: [{ id: 3, name: 'Apoiado' }, { id: 4, name: 'Presencial' }],
})

/** Modality published as a category and again inside the free-text venue. */
const SDUMONT = record({
  id: 105,
  title: 'XIX Escola do Supercomputador Santos Dumont (SDumont 2026)',
  start_date: '2027-02-05 00:00:00',
  end_date: '2027-02-05 23:59:59',
  venue: {
    venue: 'Evento híbrido acontecendo no Laboratório Nacional de Computação Científica (LNCC) e online pelo Zoom',
  },
  categories: [{ id: 5, name: 'Apoiado' }, { id: 6, name: 'Híbrido' }],
})

/** The title is HTML-escaped exactly as WordPress stores it. */
const CBSOFT = record({
  id: 103,
  title: 'XVIII Congresso Brasileiro de Software: Teoria e Prática (CBSoft 2027) &#8211; com SBRC',
  start_date: '2027-09-27 00:00:00',
  end_date: '2027-10-01 23:59:59',
  venue: { venue: 'Belo Horizonte/MG' },
  tags: [{ id: 7, name: 'engenharia de software', slug: 'engenharia-de-software' }],
  categories: [{ id: 8, name: 'Presencial' }, { id: 9, name: 'Realizado' }],
})

const ERBD = record({
  id: 104,
  title: 'XXII Escola Regional de Banco de Dados (ERBD 2027)',
  start_date: '2027-05-01 00:00:00',
  end_date: '2027-05-01 23:59:59',
  venue: { venue: '' },
  categories: [{ id: 10, name: 'Presencial' }],
})

/** A workshop that does publish a clock time, unlike the academic congresses. */
const WORKSHOP = record({
  id: 106,
  title: 'Workshop de Python para dados',
  start_date: '2027-06-10 14:00:00',
  end_date: '2027-06-10 17:30:00',
  all_day: false,
  venue: { venue: 'Online' },
})

describe('decodeEntities', () => {
  it('decodes the named and numeric spellings WordPress stores', () => {
    expect(decodeEntities('CBSoft &amp; SBRC')).toBe('CBSoft & SBRC')
    expect(decodeEntities('2027 &#8211; Congresso')).toBe('2027 – Congresso')
    expect(decodeEntities('&#039;quotes&#039;')).toBe('\'quotes\'')
    expect(decodeEntities('a&nbsp;b')).toBe('a b')
    expect(decodeEntities('caf&#xE9;')).toBe('café')
    // An entity nobody knows stays as written instead of vanishing.
    expect(decodeEntities('100&desconhecido;')).toBe('100&desconhecido;')
  })
})

describe('toSbcDate', () => {
  it('emits the date-only value and says when a real clock time was dropped', () => {
    expect(toSbcDate('2027-01-18 00:00:00')).toEqual({ date: '2027-01-18', hadTime: false })
    expect(toSbcDate('2027-06-10 14:00:00')).toEqual({ date: '2027-06-10', hadTime: true })
    expect(toSbcDate('2027-03-22T18:30:00')).toEqual({ date: '2027-03-22', hadTime: true })
    expect(toSbcDate('2027-03-22')).toEqual({ date: '2027-03-22', hadTime: false })
  })

  it('reads the all-day sentinel pair as no time at all', () => {
    // The Events Calendar writes an all-day event as 00:00:00 -> 23:59:59.
    expect(toSbcDate('2027-01-30 23:59:59')).toEqual({ date: '2027-01-30', hadTime: false })
    expect(toSbcDate('2027-01-30 00:00')).toEqual({ date: '2027-01-30', hadTime: false })
  })

  it('refuses a date it cannot read instead of guessing one', () => {
    expect(toSbcDate('22/03/2027').date).toBeNull()
    expect(toSbcDate('').date).toBeNull()
    expect(toSbcDate(null).date).toBeNull()
    expect(toSbcDate(20270322).date).toBeNull()
  })
})

describe('parseVenueText', () => {
  it('reads city and UF from a `Cidade/UF` tail', () => {
    expect(parseVenueText('Santa Maria/RS')).toEqual({
      venue: 'Santa Maria/RS',
      city: 'Santa Maria',
      state: 'RS',
    })
  })

  it('does not swallow a named venue, taking the last address segment as the city', () => {
    expect(parseVenueText('Hotel Praia Brava – Praia Brava/SC')).toEqual({
      venue: 'Hotel Praia Brava – Praia Brava/SC',
      city: 'Praia Brava',
      state: 'SC',
    })
    expect(parseVenueText('Campus da Unicamp, Campinas/SP')).toEqual({
      venue: 'Campus da Unicamp, Campinas/SP',
      city: 'Campinas',
      state: 'SP',
    })
  })

  it('decodes the HTML-escaped venue the API actually sends', () => {
    expect(parseVenueText('Hotel Praia Brava &#8211; Praia Brava/SC')).toEqual({
      venue: 'Hotel Praia Brava – Praia Brava/SC',
      city: 'Praia Brava',
      state: 'SC',
    })
  })

  it('reads nothing from a bare institution name', () => {
    // `USP` is not a UF: the text names institutions, not a municipality.
    expect(parseVenueText('Unicamp/USP')).toEqual({ venue: 'Unicamp/USP', city: null, state: null })
    expect(parseVenueText('Instituto de Computação/Unicamp')).toEqual({
      venue: 'Instituto de Computação/Unicamp',
      city: null,
      state: null,
    })
  })

  it('keeps an empty or absent venue empty', () => {
    expect(parseVenueText('')).toEqual({ venue: null, city: null, state: null })
    expect(parseVenueText('   ')).toEqual({ venue: null, city: null, state: null })
    expect(parseVenueText(null)).toEqual({ venue: null, city: null, state: null })
  })

  it('reads the nested `venue.venue` object the API returns', () => {
    expect(venueTextOf({ venue: 'Santa Maria/RS' })).toBe('Santa Maria/RS')
    expect(venueTextOf({ venue: '' })).toBeNull()
    expect(venueTextOf(null)).toBeNull()
    expect(parseVenueText(venueTextOf({ venue: 'Santa Maria/RS' })).state).toBe('RS')
  })
})

describe('formatOfVenue', () => {
  it('is in-person unless the source says otherwise', () => {
    expect(formatOfVenue('Unicamp/USP')).toBe('in-person')
    expect(formatOfVenue('Hotel Praia Brava – Praia Brava/SC')).toBe('in-person')
    expect(formatOfVenue('Santa Maria/RS', ['Presencial', 'Realizado'])).toBe('in-person')
    expect(formatOfVenue(null)).toBe('in-person')
  })

  it('reads hybrid and online from the free-text venue and from the category', () => {
    expect(formatOfVenue('Evento híbrido: presencial no auditório e transmissão online')).toBe('hybrid')
    expect(formatOfVenue('Hibrido — Unicamp')).toBe('hybrid')
    expect(formatOfVenue(null, ['Híbrido'])).toBe('hybrid')
    expect(formatOfVenue('Online')).toBe('online')
    expect(formatOfVenue('Evento remoto, sem local físico')).toBe('online')
    expect(formatOfVenue(null, ['Online'])).toBe('online')
  })
})

describe('namesOf and categoriesOf', () => {
  it('flattens the `{ name }[]` tag arrays', () => {
    expect(namesOf([{ name: 'CBSoft' }, { name: '&amp; SBRC' }])).toEqual(['CBSoft', '& SBRC'])
    expect(namesOf(undefined)).toEqual([])
    expect(namesOf([{ slug: 'sem-nome' }])).toEqual([])
  })

  it('maps a tag alias to the canonical slug', () => {
    expect(categoriesOf('ERBD 2027', ['banco de dados'])).toEqual(['data'])
    expect(categoriesOf('Encontro de Python', [])).toEqual(['python'])
    expect(categoriesOf('CBSoft', ['engenharia de software'])).toEqual(['architecture'])
    expect(categoriesOf('Simpósio sobre Fatores Humanos em Sistemas Computacionais', []))
      .toEqual(['ux'])
  })

  it('falls back to community when neither title nor tags say anything', () => {
    expect(categoriesOf('Escola de Verão da Maratona de Programação 2027', ['maratona']))
      .toEqual(['community'])
    expect(categoriesOf('', [])).toEqual(['community'])
  })
})

describe('toSbcCandidate', () => {
  it('builds a candidate the content schema accepts, with the UF read from the venue', () => {
    const parsed = toSbcCandidate(COTB, { fetchedAt: FETCHED_AT })
    expect(parsed.kind).toBe('candidate')
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')
    const { candidate } = parsed

    expect(candidate.name).toBe('XVIII Computer on the Beach 2027')
    // The payload has no timezone: the day is kept, the clock is not invented.
    expect(candidate.startDate).toBe('2027-04-13')
    expect(candidate.endDate).toBe('2027-04-17')
    expect(candidate.status).toBe('confirmed')
    expect(candidate.format).toBe('in-person')
    expect(candidate.city).toBe('Praia Brava')
    expect(candidate.state).toBe('SC')
    expect(candidate.country).toBe('BR')
    expect(candidate.venue).toBe('Hotel Praia Brava – Praia Brava/SC')
    expect(candidate.sources).toEqual([
      { provider: 'sbc.org.br', url: 'https://www.sbc.org.br/evento/evento-102/', fetchedAt: FETCHED_AT },
    ])
    // `all_day: true` means the 23:59:59 end is a sentinel, not a time to report.
    expect(candidate.notes?.join(' ')).not.toContain('fuso')

    const frontmatter = buildFrontmatterInput(candidate, { slug: 'computer-on-the-beach-2027', verifiedAt: FETCHED_AT })
    const checked = eventFrontmatterStrictSchema.safeParse(frontmatter)
    expect(checked.success, JSON.stringify(checked.error?.issues)).toBe(true)
    // A date-only start is the whole day, not midnight on the clock.
    expect(frontmatter.allDay).toBe(true)
  })

  it('leaves the institution name as venue and invents no city', () => {
    const parsed = toSbcCandidate(MARATONA, { fetchedAt: FETCHED_AT })
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')
    expect(parsed.candidate.venue).toBe('Unicamp/USP')
    expect(parsed.candidate.city).toBeNull()
    expect(parsed.candidate.state).toBeNull()
    expect(parsed.candidate.categories).toEqual(['community'])
    expect(parsed.candidate.notes?.join(' ')).toContain('instituição')
  })

  it('decodes the title and keeps the tag-driven category', () => {
    const parsed = toSbcCandidate(CBSOFT, { fetchedAt: FETCHED_AT })
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')
    expect(parsed.candidate.name).toBe(
      'XVIII Congresso Brasileiro de Software: Teoria e Prática (CBSoft 2027) – com SBRC',
    )
    expect(parsed.candidate.categories).toEqual(['architecture'])
    expect(parsed.candidate.city).toBe('Belo Horizonte')
    expect(parsed.candidate.state).toBe('MG')
  })

  it('marks a hybrid edition hybrid and does not read a city from prose', () => {
    const parsed = toSbcCandidate(SDUMONT, { fetchedAt: FETCHED_AT })
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')
    expect(parsed.candidate.format).toBe('hybrid')
    expect(parsed.candidate.city).toBeNull()
    expect(parsed.candidate.state).toBeNull()
  })

  it('keeps an event with an empty venue, without a city', () => {
    const parsed = toSbcCandidate(ERBD, { fetchedAt: FETCHED_AT })
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')
    expect(parsed.candidate.venue).toBeNull()
    expect(parsed.candidate.city).toBeNull()
    expect(parsed.candidate.format).toBe('in-person')
    expect(parsed.candidate.categories).toEqual(['data'])
    expect(parsed.candidate.notes?.join(' ')).toContain('não publica local')
  })

  it('reports the dropped clock time only when the source publishes one', () => {
    const parsed = toSbcCandidate(WORKSHOP, { fetchedAt: FETCHED_AT })
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')
    expect(parsed.candidate.format).toBe('online')
    expect(parsed.candidate.startDate).toBe('2027-06-10')
    expect(parsed.candidate.categories).toEqual(['data', 'python'])
    expect(parsed.candidate.notes?.join(' ')).toContain('fuso')
  })

  it('drops a record without a title, a URL or a readable date, and says why', () => {
    expect(toSbcCandidate({ ...COTB, title: '' }, { fetchedAt: FETCHED_AT }).kind).toBe('filtered')
    expect(toSbcCandidate({ ...COTB, url: null }, { fetchedAt: FETCHED_AT }).kind).toBe('filtered')
    const noDate = toSbcCandidate({ ...COTB, start_date: '22/03/2027' }, { fetchedAt: FETCHED_AT })
    if (noDate.kind !== 'filtered') throw new Error('expected a filtered record')
    expect(noDate.filtered.reason).toContain('data')
    expect(toSbcCandidate(null, { fetchedAt: FETCHED_AT }).kind).toBe('filtered')
  })
})

describe('parseSbcPage', () => {
  it('reads `total` and `events[]`, and reports a different shape', () => {
    expect(parseSbcPage({ total: 15, events: [COTB] })).toEqual({ total: 15, events: [COTB] })
    expect(parseSbcPage({ total: '2', events: [] })).toEqual({ total: 2, events: [] })
    expect(parseSbcPage({ total: 15 })).toBeNull()
    expect(parseSbcPage({ events: [] })?.total).toBeNull()
    expect(parseSbcPage('erro')).toBeNull()
    expect(parseSbcPage(null)).toBeNull()
  })
})

describe('fetchSbc', () => {
  it('walks the second page and stops as soon as `total` is covered', async () => {
    const fetchImpl = router({
      [pageUrl(1)]: () => jsonResponse({ total: 6, events: [MARATONA, COTB, SDUMONT] }),
      [pageUrl(2)]: () => jsonResponse({ total: 6, events: [CBSOFT, ERBD, WORKSHOP] }),
      // page 3 is never requested: the router throws if it is.
    })

    const result = await fetchSbc({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })

    expect(result.source).toBe('sbc')
    expect(result.candidates.map(candidate => candidate.name)).toEqual([
      'Escola de Verão da Maratona de Programação 2027',
      'XVIII Computer on the Beach 2027',
      'XIX Escola do Supercomputador Santos Dumont (SDumont 2026)',
      'XVIII Congresso Brasileiro de Software: Teoria e Prática (CBSoft 2027) – com SBRC',
      'XXII Escola Regional de Banco de Dados (ERBD 2027)',
      'Workshop de Python para dados',
    ])
    expect(result.candidates[1]?.city).toBe('Praia Brava')
    expect(result.candidates[1]?.state).toBe('SC')
    expect(result.candidates[3]?.city).toBe('Belo Horizonte')
    expect(result.candidates[0]?.city).toBeNull()
    expect(result.candidates[2]?.format).toBe('hybrid')
    expect(result.requests).toBe(2)
    expect(result.filtered).toHaveLength(0)
    expect(result.warnings).toEqual([])
    expect(result.notes.join(' | ')).toContain('ical=1')
  })

  it('does not ask for a second page when the first one already holds every record', async () => {
    const fetchImpl = router({
      [pageUrl(1)]: () => jsonResponse({ total: 2, events: [MARATONA, COTB] }),
    })

    const result = await fetchSbc({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })
    expect(result.candidates).toHaveLength(2)
    expect(result.requests).toBe(1)
  })

  it('stops at the page cap and reports the records it did not read', async () => {
    const routes: Record<string, () => Response> = {}
    for (let page = 1; page <= 5; page += 1) {
      routes[pageUrl(page)] = () => jsonResponse({ total: 1000, events: [MARATONA, COTB] })
    }
    const result = await fetchSbc({ now: NOW, fetchImpl: router(routes), throttleMs: 0, cacheTtlMs: 0 })

    expect(result.requests).toBe(5)
    expect(result.candidates).toHaveLength(10)
    const partial = result.warnings.find(warning => warning.code === 'partial')
    expect(partial?.message).toContain('10/1000')
  })

  it('stops on an empty page instead of looping', async () => {
    const fetchImpl = router({
      [pageUrl(1)]: () => jsonResponse({ total: 4, events: [COTB] }),
      [pageUrl(2)]: () => jsonResponse({ total: 4, events: [] }),
    })
    const result = await fetchSbc({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })
    expect(result.requests).toBe(2)
    expect(result.candidates).toHaveLength(1)
  })

  it('reports a refused endpoint as blocked', async () => {
    const fetchImpl = router({ [pageUrl(1)]: () => jsonResponse({ message: 'forbidden' }, 403) })
    const result = await fetchSbc({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })
    expect(result.candidates).toHaveLength(0)
    const blocked = result.warnings.find(warning => warning.code === 'blocked')
    expect(blocked?.message).toBe('HTTP 403')
    expect(blocked?.url).toBe(pageUrl(1))
  })

  it('reports a payload without `events[]` as a shape change', async () => {
    const fetchImpl = router({ [pageUrl(1)]: () => jsonResponse({ total: 15, data: [] }) })
    const result = await fetchSbc({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })
    expect(result.candidates).toHaveLength(0)
    expect(result.warnings.some(warning => warning.code === 'shape-changed')).toBe(true)
  })

  it('shouts at zero when the endpoint answers an empty future window', async () => {
    const fetchImpl = router({ [pageUrl(1)]: () => jsonResponse({ total: 0, events: [] }) })
    const result = await fetchSbc({ now: NOW, fetchImpl, throttleMs: 0, cacheTtlMs: 0 })
    expect(result.candidates).toHaveLength(0)
    expect(result.warnings.map(warning => warning.code)).toEqual(['zero-results'])
  })
})
