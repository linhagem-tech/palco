import { queryCollection } from '@nuxt/content/server'
import meta from '~/data/meta.json'
import {
  feedFilterLabel,
  filterFeedEvents,
  renderCalendar,
  selectFeedEvents,
  type FeedFilter,
} from '../../../utils/calendar'

const SITE_URL = 'https://palco.dev.br'

/** URL segment -> filter dimension. Anything else is not a feed. */
const KINDS = {
  cidade: 'city',
  tema: 'category',
  tipo: 'type',
} as const

/**
 * `/ics/cidade/<slug>.ics`, `/ics/tema/<categoria>.ics` and
 * `/ics/tipo/<conferencias|meetups|hackathons>.ics`: the agenda cut to one city,
 * one canonical category or one event form, rendered by the same builder as
 * `/calendar.ics` so the two cannot disagree about dates, TZID handling or
 * folding.
 *
 * An unknown slug is not an error: it selects nothing and publishes an empty
 * calendar, which is what a subscriber who mistyped the URL should get.
 */
export default defineEventHandler(async (event) => {
  // Nitro names the parameter after the whole segment, extension included:
  // the route is `/ics/:kind/:value.ics`, so the slug arrives as `value.ics`
  // with the `.ics` still attached.
  const params = getRouterParams(event) as Record<string, string | undefined>
  const kind = params.kind ?? ''
  const value = (params['value.ics'] ?? '').replace(/\.ics$/i, '')

  const dimension = KINDS[kind as keyof typeof KINDS]
  if (!dimension) {
    throw createError({ statusCode: 404, statusMessage: 'Feed não encontrado.' })
  }

  const filter: FeedFilter = { kind: dimension, value }
  const now = new Date()

  const rows = await queryCollection(event, 'events')
    .select('path', 'name', 'startDate', 'endDate', 'allDay', 'city', 'state', 'venue', 'format', 'status', 'categories', 'kind')
    .all()

  const feed = selectFeedEvents(rows, { now })

  setHeader(event, 'content-type', 'text/calendar; charset=utf-8')
  return renderCalendar(filterFeedEvents(feed, filter), {
    siteUrl: SITE_URL,
    calendarName: `palco.dev · ${feedFilterLabel(filter, rows)}`,
    now,
    dates: meta.events,
  })
})
