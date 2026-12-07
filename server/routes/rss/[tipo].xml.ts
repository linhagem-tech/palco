import { queryCollection } from '@nuxt/content/server'
import { KIND_PAGES, kindFromSlug } from '../../../shared/event-kind'
import { renderRss } from '../../utils/rss'

const SITE_URL = 'https://palco.dev.br'

/**
 * `/rss/conferencias.xml`, `/rss/meetups.xml`, `/rss/hackathons.xml`: the agenda
 * cut to one event form, so a reader who only wants meetups does not subscribe
 * to a feed of three-day conferences.
 *
 * A slug that is not a kind is a 404 here, unlike the `.ics` route: a feed URL
 * that returns an empty channel looks like an outage to a reader.
 */
export default defineEventHandler(async (event) => {
  // Nitro keeps the literal suffix in the param name, so the key is `tipo.xml`
  // and the value arrives with its extension: strip it before matching a kind.
  const params = getRouterParams(event) as Record<string, string | undefined>
  const slug = (params['tipo.xml'] ?? '').replace(/\.xml$/i, '')
  const kind = kindFromSlug(slug)
  if (!kind) {
    throw createError({ statusCode: 404, statusMessage: 'Feed não encontrado.' })
  }

  const page = KIND_PAGES[kind]
  const today = new Date().toISOString().slice(0, 10)

  const rows = await queryCollection(event, 'events')
    .select('path', 'name', 'startDate', 'endDate', 'city', 'state', 'format', 'kind')
    .all()

  const upcoming = rows
    .filter(row => /^\/events\/\d{4}\//.test(row.path))
    .filter(row => row.kind === kind)
    .filter(row => typeof row.startDate === 'string' && row.startDate.slice(0, 10) >= today)
    .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))

  setHeader(event, 'content-type', 'application/rss+xml; charset=utf-8')
  return renderRss(upcoming, {
    siteUrl: SITE_URL,
    title: `palco.dev · ${page.label}`,
    description: page.description,
  })
})
