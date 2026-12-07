/**
 * Even3 adapter tests. Offline by construction: every case injects a fake
 * `fetch` that answers from the fixtures below, the clock is pinned, and
 * throttling and the response cache are off. A live call would make the suite
 * depend on even3.com.br answering 200, which is exactly what the adapter's own
 * warnings are for.
 */

import { describe, expect, it } from 'vitest'

import {
  categoriesOf,
  dayOfTruncatedDate,
  even3Adapter,
  fetchEven3,
  findEventJsonLd,
  futureSitemaps,
  hasTechSlug,
  parseEven3Date,
  parseJsonLdBlocks,
  parseSitemapLocs,
  priceOf,
  toEven3Candidate,
  type Even3EventLd,
} from '../scripts/ingest/adapters/even3'

const NOW = new Date('2026-12-07T12:00:00.000Z')
const FETCHED_AT = '2026-12-07T12:00:00.000Z'
const OPTIONS = { now: NOW, throttleMs: 0, cacheTtlMs: 0 } as const

const INDEX_URL = 'https://www.even3.com.br/sitemap2/sitemap/'
const FUTUROS_1 = 'https://www.even3.com.br/sitemap2/eventoindividual-futuros_001/'
const FUTUROS_2 = 'https://www.even3.com.br/sitemap2/eventoindividual-futuros_002/'

/** Minimal Response stand-in; the adapter only reads `ok`, `status`, `text`. */
function response(body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => JSON.parse(body) as unknown,
  } as Response
}

function sitemap(locs: string[]): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${locs.map(loc => `  <url><loc>${loc}</loc><lastmod>2026-12-07T06:00:16+00:00</lastmod></url>`).join('\n')}
</urlset>`
}

const SITEMAP_INDEX = `<?xml version="1.0" encoding="utf-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>https://www.even3.com.br/sitemap2/anaisprocesso_001/</loc></sitemap>
  <sitemap><loc>${FUTUROS_1}</loc></sitemap>
  <sitemap><loc>${FUTUROS_2}</loc></sitemap>
</sitemapindex>`

const DEVOPSDAYS_URL = 'https://www.even3.com.br/devopsdays-recife-770771/'
const RETIRO_URL = 'https://www.even3.com.br/retiro-das-mulheres-valentes-813024/'
const MALFORMED_URL = 'https://www.even3.com.br/semana-de-python-813000/'
const NO_CITY_URL = 'https://www.even3.com.br/encontro-de-dados-813001/'
const USD_URL = 'https://www.even3.com.br/conferencia-de-ia-813002/'
const SIMPOSIO_URL = 'https://www.even3.com.br/simposio-de-gestao-publica-813003/'
const GARBAGE_URL = 'https://www.even3.com.br/curso-de-react-813004/'

const FUTURE_ONE = sitemap([DEVOPSDAYS_URL, RETIRO_URL, MALFORMED_URL, NO_CITY_URL])
const FUTURE_TWO = sitemap([USD_URL, SIMPOSIO_URL, GARBAGE_URL])

/** The real page: one `application/ld+json` block with `@type: Event`. */
function eventPage(event: Even3EventLd): string {
  return `<html><head><script type="application/ld+json">${JSON.stringify(event)}</script></head><body></body></html>`
}

/**
 * The JSON-LD the live page served on 2026-12-07 for
 * `devopsdays-recife-770771`: `startDate` with offset, a `Place`/`PostalAddress`
 * whose region is the state *name*, and three offers (two paid, one free).
 */
function jsonLd(overrides: Partial<Even3EventLd> = {}): Even3EventLd {
  return {
    '@type': 'Event',
    name: 'DevOpsDays Recife 2026',
    startDate: '2026-12-12T08:00:00.000-03:00',
    endDate: '2026-12-12T18:00:00.000-03:00',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    location: {
      '@type': 'Place',
      name: 'R. Guilherme Pinto, 400',
      address: {
        '@type': 'PostalAddress',
        streetAddress: null,
        addressLocality: 'Recife',
        addressRegion: 'Pernambuco',
        addressCountry: 'BR',
      },
    },
    offers: [
      { '@type': 'Offer', price: '110.00', priceCurrency: 'BRL' },
      { '@type': 'Offer', price: '143.00', priceCurrency: 'BRL' },
      { '@type': 'Offer', price: '0.00', priceCurrency: 'BRL' },
    ],
    ...overrides,
  }
}

const PAGES: Record<string, string> = {
  [DEVOPSDAYS_URL]: eventPage(jsonLd()),
  // The hour is missing in the published timestamp, as the live platform does.
  [MALFORMED_URL]: eventPage(jsonLd({
    name: 'Semana de Python 2026',
    startDate: '2026-12-23T :00.000-03:00',
  })),
  // No ISO date at all: nothing to recover, so the candidate is dropped.
  [GARBAGE_URL]: eventPage(jsonLd({
    name: 'Curso de React 2026',
    startDate: '23/12/2026 08:00',
  })),
  // addressLocality is null and addressRegion is the state name, not the UF.
  [NO_CITY_URL]: eventPage(jsonLd({
    name: 'Encontro de Dados 2026',
    location: {
      '@type': 'Place',
      name: 'Auditório da Universidade',
      address: {
        '@type': 'PostalAddress',
        addressLocality: null,
        addressRegion: 'Amazonas',
        addressCountry: 'BR',
      },
    },
  })),
  [USD_URL]: eventPage(jsonLd({
    name: 'Conferência de IA 2026',
    offers: [{ '@type': 'Offer', price: '50.00', priceCurrency: 'USD' }],
  })),
}

/** Routes by URL: index, both future sitemaps, and the fixture pages. */
function routedFetch(requested: string[], pages: Record<string, string> = PAGES): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input)
    requested.push(url)
    if (url === INDEX_URL) return response(SITEMAP_INDEX)
    if (url === FUTUROS_1) return response(FUTURE_ONE)
    if (url === FUTUROS_2) return response(FUTURE_TWO)
    const page = pages[url]
    return page ? response(page) : response('not found', 404)
  }) as unknown as typeof fetch
}

describe('even3 sitemap parsing', () => {
  it('reads the index and keeps only the future-event sitemaps', () => {
    const locs = parseSitemapLocs(SITEMAP_INDEX)
    expect(locs).toHaveLength(3)
    expect(futureSitemaps(locs)).toEqual([FUTUROS_1, FUTUROS_2])
  })

  it('reads the event URLs of a future sitemap', () => {
    const locs = parseSitemapLocs(FUTURE_ONE)
    expect(locs).toEqual([DEVOPSDAYS_URL, RETIRO_URL, MALFORMED_URL, NO_CITY_URL])
  })

  it('reports shape-changed when the index carries no future sitemap', async () => {
    const requested: string[] = []
    const fetchImpl = (async (input: string | URL | Request) => {
      requested.push(String(input))
      return response('<sitemapindex><sitemap><loc>https://www.even3.com.br/sitemap2/anais_001/</loc></sitemap></sitemapindex>')
    }) as unknown as typeof fetch

    const result = await fetchEven3({ ...OPTIONS, fetchImpl })

    expect(result.candidates).toHaveLength(0)
    expect(result.warnings.some(warning => warning.code === 'shape-changed')).toBe(true)
    // The index is the only request: no point walking sitemaps that are not events.
    expect(requested).toHaveLength(1)
    expect(result.requests).toBe(1)
  })
})

describe('even3 slug filter', () => {
  it('keeps technology slugs, including compounds the platform uses', () => {
    expect(hasTechSlug(DEVOPSDAYS_URL)).toBe(true)
    expect(hasTechSlug('semana-de-python-813000')).toBe(true)
    expect(hasTechSlug('pythonbrasil-2027')).toBe(true)
    expect(hasTechSlug('conferencia-de-ia-2026')).toBe(true)
    expect(hasTechSlug('semana-de-tecnologia-2026')).toBe(true)
    expect(hasTechSlug('encontro-de-dados-813001')).toBe(true)
  })

  it('drops the other profession wearing the same word', () => {
    // Measured on the 5.068 future events: 14 of the 16 slugs matched by
    // `seguranca` were patient safety, and `angular` matched a stone.
    expect(hasTechSlug('capacitacao-em-bomba-de-infusao-operacao-e-seguranca-813020')).toBe(false)
    expect(hasTechSlug('seguranca-do-paciente-816303')).toBe(false)
    expect(hasTechSlug('pedra-angular-751268')).toBe(false)
    expect(hasTechSlug('mvp-no-mobile-legends-bang-bang-813021')).toBe(false)
    expect(hasTechSlug('radio-web-unidos-em-cristo-812482')).toBe(false)
    expect(hasTechSlug('curso-de-fisioterapia-e-tecnologia-813022')).toBe(false)
    // The exclusion is a veto, not a category: the tech neighbours stay.
    expect(hasTechSlug('seguranca-de-aplicacoes-web-813023')).toBe(true)
    expect(hasTechSlug('encontro-angular-sao-paulo-813024')).toBe(true)
  })

  it('drops the non-tech majority the corpus is made of', () => {
    expect(hasTechSlug(RETIRO_URL)).toBe(false)
    expect(hasTechSlug('simposio-de-gestao-publica-813003')).toBe(false)
    expect(hasTechSlug('oficina-de-macarrao-813010')).toBe(false)
    // Word-bounded on purpose: "dev" inside "devocional" is not a tech signal.
    expect(hasTechSlug('devocional-das-mulheres-813011')).toBe(false)
    // Neither is "ia" inside "oficina".
    expect(hasTechSlug('oficina-de-biscuit-813012')).toBe(false)
  })
})

describe('even3 categories', () => {
  it('maps the title onto the canonical list', () => {
    expect(categoriesOf('DevOpsDays Recife 2026')).toEqual(['devops'])
    expect(categoriesOf('Semana de Python')).toEqual(['python'])
    expect(categoriesOf('Conferência de Kubernetes')).toEqual(['cloud-native'])
    expect(categoriesOf('Encontro de Dados')).toEqual(['data'])
  })

  it('falls back to community when the title states nothing canonical', () => {
    expect(categoriesOf('Retiro das Mulheres Valentes')).toEqual(['community'])
  })
})

describe('even3 JSON-LD', () => {
  it('finds the Event block and ignores the rest', () => {
    const html = `<html><head>
      <script type="application/ld+json">{"@type":"Organization","name":"Even3"}</script>
      <script type="application/ld+json">${JSON.stringify(jsonLd())}</script>
    </head><body></body></html>`

    expect(findEventJsonLd(html)?.name).toBe('DevOpsDays Recife 2026')
    expect(findEventJsonLd('<html><body>sem json-ld</body></html>')).toBeNull()
    expect(findEventJsonLd('<script type="application/ld+json">{"@type":"Organization"}</script>')).toBeNull()
  })

  it('survives a malformed block and reads the next one', () => {
    const html = `<script type="application/ld+json">{not json</script>
      <script type="application/ld+json">${JSON.stringify(jsonLd())}</script>`

    const blocks = parseJsonLdBlocks(html)
    expect(blocks).toHaveLength(1)
    expect(findEventJsonLd(html)?.name).toBe('DevOpsDays Recife 2026')
  })
})

describe('even3 candidate', () => {
  it('emits the facts the page states, with provenance and a BRL price', () => {
    const parsed = toEven3Candidate(jsonLd(), { fetchedAt: FETCHED_AT, pageUrl: DEVOPSDAYS_URL })
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')

    const { candidate } = parsed
    expect(candidate.externalId).toBe('770771')
    expect(candidate.name).toBe('DevOpsDays Recife 2026')
    expect(candidate.startDate).toBe('2026-12-12T08:00:00.000-03:00')
    expect(candidate.endDate).toBe('2026-12-12T18:00:00.000-03:00')
    expect(candidate.status).toBe('confirmed')
    expect(candidate.format).toBe('in-person')
    expect(candidate.city).toBe('Recife')
    // addressRegion is the state name; it becomes the UF or stays absent.
    expect(candidate.state).toBe('PE')
    expect(candidate.country).toBe('BR')
    expect(candidate.price).toEqual({ from: 110, currency: 'BRL' })
    expect(candidate.categories).toEqual(['devops'])
    expect(candidate.links).toEqual([{ title: 'Página do evento no Even3', url: DEVOPSDAYS_URL }])
    expect(candidate.sources).toEqual([{ provider: 'even3', url: DEVOPSDAYS_URL, fetchedAt: FETCHED_AT }])
  })

  it('keeps the day when the published hour is truncated, and says so', () => {
    const parsed = toEven3Candidate(
      jsonLd({ startDate: '2026-12-23T :00.000-03:00' }),
      { fetchedAt: FETCHED_AT, pageUrl: MALFORMED_URL },
    )
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')

    // The day is what the page publishes; a time would be invented.
    expect(parsed.candidate.startDate).toBe('2026-12-23')
    expect(parsed.candidate.notes?.join(' ')).toContain('hora publicada truncada')
  })

  it('drops the candidate whose published start date is not a date at all', () => {
    const parsed = toEven3Candidate(
      jsonLd({ startDate: '23/12/2026 08:00' }),
      { fetchedAt: FETCHED_AT, pageUrl: GARBAGE_URL },
    )

    expect(parsed.kind).toBe('filtered')
    if (parsed.kind !== 'filtered') return
    expect(parsed.filtered.reason).toContain('não é interpretável')
    expect(parsed.filtered.reason).toContain('23/12/2026 08:00')
  })

  it('leaves a truncated end date absent instead of guessing it', () => {
    const parsed = toEven3Candidate(
      jsonLd({ endDate: '2026-12-12T00:0018:00:00.000-03:00' }),
      { fetchedAt: FETCHED_AT, pageUrl: DEVOPSDAYS_URL },
    )
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')

    expect(parsed.candidate.endDate).toBeNull()
    expect(parsed.candidate.startDate).toBe('2026-12-12T08:00:00.000-03:00')
    expect(parsed.candidate.notes?.join(' ')).toContain('término')
  })

  it('leaves the city null when addressLocality is null, as guild.ts does', () => {
    const parsed = toEven3Candidate(
      jsonLd({
        location: {
          '@type': 'Place',
          name: 'Auditório da Universidade',
          address: { '@type': 'PostalAddress', addressLocality: null, addressRegion: 'Amazonas' },
        },
      }),
      { fetchedAt: FETCHED_AT, pageUrl: NO_CITY_URL },
    )
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')

    expect(parsed.candidate.city).toBeNull()
    expect(parsed.candidate.state).toBe('AM')
    expect(parsed.candidate.notes?.join(' ')).toContain('addressLocality')
  })

  it('does not copy a price the platform states in another currency', () => {
    const parsed = toEven3Candidate(
      jsonLd({ offers: [{ '@type': 'Offer', price: '50.00', priceCurrency: 'USD' }] }),
      { fetchedAt: FETCHED_AT, pageUrl: USD_URL },
    )
    if (parsed.kind !== 'candidate') throw new Error('expected a candidate')

    expect(parsed.candidate.price).toBeNull()
    expect(parsed.candidate.notes?.join(' ')).toContain('USD')
  })

  it('reads the format from eventAttendanceMode and notes its absence', () => {
    const online = toEven3Candidate(
      jsonLd({ eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode' }),
      { fetchedAt: FETCHED_AT, pageUrl: DEVOPSDAYS_URL },
    )
    if (online.kind !== 'candidate') throw new Error('expected a candidate')
    expect(online.candidate.format).toBe('online')

    const unknown = toEven3Candidate(
      jsonLd({ eventAttendanceMode: null }),
      { fetchedAt: FETCHED_AT, pageUrl: DEVOPSDAYS_URL },
    )
    if (unknown.kind !== 'candidate') throw new Error('expected a candidate')
    expect(unknown.candidate.format).toBe('in-person')
    expect(unknown.candidate.notes?.join(' ')).toContain('eventAttendanceMode')
  })

  it('drops an edition the platform marks cancelled', () => {
    const parsed = toEven3Candidate(
      jsonLd({ eventStatus: 'https://schema.org/EventCancelled' }),
      { fetchedAt: FETCHED_AT, pageUrl: DEVOPSDAYS_URL },
    )

    expect(parsed.kind).toBe('filtered')
    if (parsed.kind !== 'filtered') return
    expect(parsed.filtered.reason).toContain('EventCancelled')
  })

  it('parses only dates it can actually read, without rolling an impossible day over', () => {
    expect(parseEven3Date('2026-12-12T08:00:00.000-03:00')).toBe('2026-12-12T08:00:00.000-03:00')
    expect(parseEven3Date('2026-12-12')).toBe('2026-12-12')
    expect(parseEven3Date('2026-12-23T :00.000-03:00')).toBeNull()
    // Date.parse would roll 2026-02-30 over to March; a calendar check does not.
    expect(parseEven3Date('2026-02-30T08:00:00.000-03:00')).toBeNull()
    expect(parseEven3Date('23/12/2026 08:00')).toBeNull()
    expect(parseEven3Date('')).toBeNull()
    expect(parseEven3Date(null)).toBeNull()
  })

  it('recovers only the day of a truncated timestamp, never a time', () => {
    expect(dayOfTruncatedDate('2026-12-23T :00.000-03:00')).toBe('2026-12-23')
    expect(dayOfTruncatedDate('2026-12-12T00:0018:00:00.000-03:00')).toBe('2026-12-12')
    // Already a day, or no day at all: nothing to recover.
    expect(dayOfTruncatedDate('2026-12-23')).toBeNull()
    expect(dayOfTruncatedDate('amanhã')).toBeNull()
  })

  it('takes the cheapest paid BRL offer and ignores zero-price tickets', () => {
    expect(priceOf([{ price: '110.00', priceCurrency: 'BRL' }, { price: '0.00', priceCurrency: 'BRL' }]))
      .toEqual({ price: { from: 110, currency: 'BRL' } })
    // A single object instead of an array is also valid JSON-LD.
    expect(priceOf({ price: 90, priceCurrency: 'BRL' })).toEqual({ price: { from: 90, currency: 'BRL' } })
    expect(priceOf(null)).toEqual({ price: null })
    expect(priceOf([])).toEqual({ price: null })
  })
})

describe('fetchEven3', () => {
  it('walks the index and sitemaps once, then only the tech candidates', async () => {
    const requested: string[] = []
    const result = await fetchEven3({ ...OPTIONS, fetchImpl: routedFetch(requested) })

    expect(result.source).toBe('even3')
    expect(result.fetchedAt).toBe(FETCHED_AT)
    expect(result.candidates.map(candidate => candidate.name)).toEqual([
      'DevOpsDays Recife 2026',
      'Semana de Python 2026',
      'Encontro de Dados 2026',
      'Conferência de IA 2026',
    ])

    // A page with no readable date is a recorded drop, not a silent one.
    expect(result.filtered.map(entry => entry.name)).toContain('Curso de React 2026')
    expect(result.filtered[0]?.reason).toContain('data')

    // Five tech candidates fetched; the two non-tech slugs never cost a request.
    expect(requested).toContain(DEVOPSDAYS_URL)
    expect(requested).not.toContain(RETIRO_URL)
    expect(requested).not.toContain(SIMPOSIO_URL)
    expect(result.requests).toBe(8) // 1 index + 2 sitemaps + 5 pages
    expect(result.notes?.join(' ')).toContain('descartada(s) pelo filtro de palavra-chave')
    expect(result.notes?.join(' ')).toContain('requisição(ões)')
  })

  it('keeps the null-city candidate and warns instead of inventing a place', async () => {
    const result = await fetchEven3({ ...OPTIONS, fetchImpl: routedFetch([]) })

    const noCity = result.candidates.find(candidate => candidate.name === 'Encontro de Dados 2026')
    expect(noCity?.city).toBeNull()
    expect(noCity?.state).toBe('AM')
    expect(result.warnings.some(warning => warning.code === 'partial' && warning.message.includes('cidade'))).toBe(true)
  })

  it('caps the detail pages per run and says how many were left unread', async () => {
    const requested: string[] = []
    const result = await fetchEven3({ ...OPTIONS, fetchImpl: routedFetch(requested), limit: 2 })

    const pages = requested.filter(url => url.startsWith('https://www.even3.com.br/') && !url.includes('/sitemap2/'))
    expect(pages).toEqual([DEVOPSDAYS_URL, MALFORMED_URL])
    expect(result.requests).toBe(5) // 1 index + 2 sitemaps + 2 pages
    expect(result.candidates).toHaveLength(2)
    expect(result.warnings.some(warning => warning.code === 'partial' && warning.message.includes('limite de 2'))).toBe(true)
  })

  it('stops reading pages when the host refuses one', async () => {
    const requested: string[] = []
    const pages = { ...PAGES, [DEVOPSDAYS_URL]: '' }
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input)
      requested.push(url)
      if (url === INDEX_URL) return response(SITEMAP_INDEX)
      if (url === FUTUROS_1) return response(FUTURE_ONE)
      if (url === FUTUROS_2) return response(FUTURE_TWO)
      if (url === DEVOPSDAYS_URL) return response('slow down', 429)
      const page = pages[url]
      return page ? response(page) : response('not found', 404)
    }) as unknown as typeof fetch

    const result = await fetchEven3({ ...OPTIONS, fetchImpl })

    expect(result.warnings.some(warning => warning.code === 'blocked' && warning.message.includes('429'))).toBe(true)
    expect(result.warnings.some(warning => warning.code === 'zero-results')).toBe(true)
    // One page requested, then the loop stopped: no insisting on a refusing host.
    expect(requested.filter(url => !url.includes('/sitemap2/'))).toEqual([DEVOPSDAYS_URL])
  })

  it('is registered under the name the CLI accepts', () => {
    expect(even3Adapter.name).toBe('even3')
    expect(even3Adapter.description).toContain('even3')
  })
})
