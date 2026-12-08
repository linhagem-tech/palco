import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { eventFrontmatterStrictSchema } from '../shared/event-schema'
import { isAggregatorUrl, isDivulgaProvider } from '../shared/link-hosts'
import { buildFrontmatterInput, renderBody } from '../scripts/ingest/normalize'
import { findOfficialLink } from '../scripts/ingest/link-finder'
import { parseMarkdownFrontmatter } from '../scripts/events-validate'
import type { CandidateEvent } from '../scripts/ingest/types'

const NOW = new Date('2026-12-02T12:00:00.000Z')
const FETCHED_AT = '2026-12-02T06:00:32.324Z'
const DETAIL_URL = 'https://www.divulga.dev/eventos/devopsdays-salvador-2026'
const LISTING_URL = 'https://www.divulga.dev/?quando=passados'

/** The aggregator-only candidate a divulga run produces today. */
function divulgaCandidate(overrides: Partial<CandidateEvent> = {}): CandidateEvent {
  return {
    externalId: DETAIL_URL,
    name: 'DevOpsDays Salvador 2026',
    startDate: '2026-12-05',
    endDate: '2026-12-05',
    format: 'in-person',
    city: 'Salvador',
    state: 'BA',
    country: 'BR',
    categories: [],
    links: [{ title: 'Página no divulga.dev', url: DETAIL_URL }],
    sources: [
      { provider: 'divulga.dev', url: LISTING_URL, fetchedAt: FETCHED_AT },
      { provider: 'divulga.dev', url: DETAIL_URL, fetchedAt: FETCHED_AT },
    ],
    ...overrides,
  }
}

function markdownFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return markdownFiles(path)
    return entry.isFile() && entry.name.endsWith('.md') ? [path] : []
  })
}

describe('aggregator evidence is not public event copy', () => {
  it('recognizes aggregator domains and their subdomains', () => {
    expect(isAggregatorUrl('https://www.divulga.dev/eventos/teste')).toBe(true)
    expect(isAggregatorUrl('https://raw.githubusercontent.com/linhagem-tech/palco')).toBe(true)
    expect(isAggregatorUrl('https://hackbrasil.com')).toBe(false)
  })

  it('recognizes the PR radar repository path without widening github.com', () => {
    // The radar reads agenda-tech-brasil's submission queue, not a site of its own.
    expect(isAggregatorUrl('https://github.com/agenda-tech-brasil/agenda-tech-brasil/pull/1641.diff')).toBe(true)
    expect(isAggregatorUrl('https://github.com/agenda-tech-brasil/agenda-tech-brasil')).toBe(true)
    expect(
      isAggregatorUrl('https://raw.githubusercontent.com/agenda-tech-brasil/agenda-tech-brasil/main/src/db/database.json'),
    ).toBe(true)
    // Any other repository is somebody's project; a prefix that only starts alike is not it.
    expect(isAggregatorUrl('https://github.com/nuxt/nuxt')).toBe(false)
    expect(isAggregatorUrl('https://github.com/agenda-tech-brasil-outro/repo')).toBe(false)
    expect(isAggregatorUrl('https://gitlab.com/agenda-tech-brasil/repo')).toBe(false)
  })

  it('ignores Object.prototype keys that arrive as hostnames', () => {
    // `AGGREGATOR_PATHS` is a plain object; `constructor` and `__proto__` resolve
    // to prototype members, and reading `.some` off them used to throw.
    expect(isAggregatorUrl('https://constructor/x')).toBe(false)
    expect(isAggregatorUrl('https://__proto__/x')).toBe(false)
  })

  it('treats the divulga.dev provider as provenance, not credit', () => {
    expect(isDivulgaProvider('divulga.dev')).toBe(true)
    expect(isDivulgaProvider('www.divulga.dev')).toBe(true)
    // The operator asked to hide divulga.dev, not every aggregator: a community
    // list that publishes events keeps naming itself in the generated body.
    expect(isDivulgaProvider('agenda-tech-brasil')).toBe(false)
    expect(isDivulgaProvider('devopsdays.org')).toBe(false)
    expect(isDivulgaProvider(null)).toBe(false)
  })

  it('publishes no aggregator link and credits no divulga.dev provider', () => {
    const frontmatter = eventFrontmatterStrictSchema.parse(
      buildFrontmatterInput(divulgaCandidate(), { slug: 'devopsdays-salvador-2026', verifiedAt: '2026-12-02' }),
    )

    // The candidate kept the page for link discovery; the file does not carry it.
    expect(divulgaCandidate().links).toHaveLength(1)
    expect(frontmatter.links).toEqual([])
    // Provenance survives, both pages, so a curator can re-check the facts.
    expect(frontmatter.sources?.map(source => source.url)).toEqual([LISTING_URL, DETAIL_URL])

    const body = renderBody(frontmatter, NOW)
    expect(body).not.toContain('divulga')
    // Nobody to name means no claim: never "fontes oficiais" for a list.
    expect(body).not.toContain('fontes oficiais')
    expect(body).toContain('Texto escrito pela curadoria, conferido em 2 de dezembro de 2026.')
  })

  it('keeps the agenda-tech-brasil credit in the generated body', () => {
    // Only divulga.dev is hidden: the community list that publishes the events
    // keeps being named as the source of the facts.
    const frontmatter = eventFrontmatterStrictSchema.parse(
      buildFrontmatterInput(
        divulgaCandidate({
          links: [{ title: 'Site oficial', url: 'https://devopsdayssalvador.com.br/' }],
          sources: [{ provider: 'agenda-tech-brasil', url: LISTING_URL, fetchedAt: FETCHED_AT }],
        }),
        { slug: 'devopsdays-salvador-2026', verifiedAt: '2026-12-02' },
      ),
    )

    const body = renderBody(frontmatter, NOW)
    expect(body).toContain('a partir de agenda-tech-brasil,')
    expect(body).not.toContain('divulga')
  })

  it('keeps the organiser\'s own link and provider alongside the aggregator', () => {
    const frontmatter = eventFrontmatterStrictSchema.parse(
      buildFrontmatterInput(
        divulgaCandidate({
          links: [
            { title: 'Página no divulga.dev', url: DETAIL_URL },
            { title: 'Site oficial', url: 'https://devopsdayssalvador.com.br/' },
          ],
          sources: [
            { provider: 'divulga.dev', url: LISTING_URL, fetchedAt: FETCHED_AT },
            { provider: 'devopsdays.org', url: 'https://devopsdays.org/salvador/', fetchedAt: FETCHED_AT },
          ],
        }),
        { slug: 'devopsdays-salvador-2026', verifiedAt: '2026-12-02' },
      ),
    )

    expect(frontmatter.links).toEqual([{ title: 'Site oficial', url: 'https://devopsdayssalvador.com.br/' }])
    const body = renderBody(frontmatter, NOW)
    expect(body).toContain('a partir de devopsdays.org,')
    expect(body).not.toContain('divulga')
  })

  it('finds the organiser site from the retained page and publishes only that link', async () => {
    // The whole point of keeping the aggregator URL on the candidate: `--find-links`
    // reads it, adopts the site it lists, and the file keeps the site alone.
    const candidate = divulgaCandidate()
    const fetchImpl = (async () =>
      new Response('<a href="https://devopsdayssalvador.com.br/">site</a><a href="https://github.com/outro/repo">repo</a>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as unknown as typeof fetch

    const found = await findOfficialLink(candidate, { fetchImpl, throttleMs: 0, cacheTtlMs: 0 })
    expect(found).toEqual({ title: 'Site oficial', url: 'https://devopsdayssalvador.com.br/' })

    candidate.links = [found!, ...(candidate.links ?? [])]
    const frontmatter = buildFrontmatterInput(candidate, {
      slug: 'devopsdays-salvador-2026',
      verifiedAt: '2026-12-02',
    })

    expect(frontmatter.links).toEqual([{ title: 'Site oficial', url: 'https://devopsdayssalvador.com.br/' }])
  })

  it('keeps aggregator URLs in provenance, never in reader-facing links or body copy', () => {
    const files = markdownFiles(join(process.cwd(), 'content/events'))
    const publicAggregatorLinks: string[] = []
    const publicCredits: string[] = []
    const missingDetailUrl: string[] = []
    let retainedDivulgaSources = 0

    for (const file of files) {
      const parsed = parseMarkdownFrontmatter(readFileSync(file, 'utf8'))
      if (!parsed) continue

      const links = Array.isArray(parsed.data.links)
        ? parsed.data.links as { url?: string }[]
        : []
      for (const link of links) {
        if (link.url && isAggregatorUrl(link.url)) publicAggregatorLinks.push(`${file}: ${link.url}`)
      }

      const sources = Array.isArray(parsed.data.sources)
        ? parsed.data.sources as { provider?: string, url?: string }[]
        : []
      const divulgaSources = sources.filter(source => source.provider === 'divulga.dev')
      if (divulgaSources.length > 0) {
        retainedDivulgaSources++
        // Removing the aggregator from `links[]` must not remove the evidence:
        // the curator keeps the per-event page it was read from.
        const keepsDetail = divulgaSources.some(source => /^https:\/\/www\.divulga\.dev\/eventos\//.test(source.url ?? ''))
        if (!keepsDetail) missingDetailUrl.push(file)
      }
      if (/Texto escrito pela curadoria a partir de divulga\.dev/i.test(parsed.body)) {
        publicCredits.push(file)
      }
    }

    expect(publicAggregatorLinks).toEqual([])
    expect(publicCredits).toEqual([])
    expect(missingDetailUrl).toEqual([])
    expect(retainedDivulgaSources).toBeGreaterThan(0)
  })
})
