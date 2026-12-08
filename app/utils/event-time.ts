/**
 * One module owns every date, status and link derivation for events.
 *
 * Before Phase 1B this logic was copy-pasted into four components and two
 * pages, which is how `getTicketStatus` ended up claiming tickets were on sale
 * for events that had no sales window at all. Everything here is pure: dates
 * come from the content, "now" comes from a parameter, so tests can pin it.
 *
 * Dates are rendered the way DESIGN.md §4 writes them — `12 de março de 2026` —
 * in `America/Sao_Paulo` unless the caller passes `event.timezone` explicitly.
 */

import type { EventFormat, EventStatus } from '../../shared/event-schema'

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo'
const LOCALE = 'pt-BR'
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

export interface EventTimingLink {
  url?: string | null
}

export interface EventTimingPrice {
  from?: number | null
  currency?: string | null
  note?: string | null
}

export interface EventTimingWindow {
  startDate?: string | null
  endDate?: string | null
}

/** The subset of an event these helpers need; any content row satisfies it. */
export interface EventTiming {
  status?: EventStatus | null
  startDate?: string | null
  endDate?: string | null
  timezone?: string | null
  allDay?: boolean | null
  format?: EventFormat | null
  city?: string | null
  isFree?: boolean | null
  price?: EventTimingPrice | null
  tickets?:
    | {
        url?: string | null
        startDate?: string | null
        endDate?: string | null
        available?: boolean | null
        price?: EventTimingPrice | null
      }
    | null
  c4p?:
    | {
        url?: string | null
        startDate?: string | null
        endDate?: string | null
      }
    | null
  name?: string | null
}

export type TicketStatus =
  | 'free'
  | 'upcoming'
  | 'available'
  | 'sold_out'
  | 'closed'
  | 'tbd'
  | 'none'

/**
 * Parses a content date. Date-only values are anchored at 12:00 UTC so they
 * format as the same calendar day in any timezone; datetimes keep their offset.
 */
export function parseEventDate(value?: string | null): Date | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const candidate = DATE_ONLY.test(trimmed) ? `${trimmed}T12:00:00Z` : trimmed
  const parsed = new Date(candidate)
  return Number.isNaN(parsed.getTime()) ? undefined : parsed
}

/**
 * How far a zone's wall clock is from UTC at a given instant, in milliseconds.
 * The only way to turn "23:59 in São Paulo" into an instant without a date
 * library: read the zone's own rendering of a moment and compare it to UTC.
 */
/** An event's `timezone` is a free string in the schema, so a typo must not
 * throw on every page: unknown zones fall back to the default. */
function safeZone(timezone: string): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return timezone
  }
  catch {
    return DEFAULT_TIMEZONE
  }
}

function zoneOffset(atMs: number, timezone: string): number {
  const zone = safeZone(timezone)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(atMs))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find(part => part.type === type)?.value ?? '0')

  // Some ICU builds render midnight as "24" for the hour; `% 24` folds it back.
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'))
  return asUtc - atMs
}

/**
 * The first or last instant of a value, in the event's own zone.
 *
 * A date-only value means the whole day, not noon UTC: `2026-03-12` as an end
 * date must not make the event past at 09:00 in São Paulo on the 12th, which is
 * what parsing it as `12:00Z` did. Datetimes keep their own offset.
 */
export function eventDateEdge(value: string | null | undefined, timezone: string, edge: 'start' | 'end'): number | undefined {
  if (!value) return undefined
  if (!isDateOnly(value)) return parseEventDate(value)?.getTime()

  const [year, month, day] = value.trim().split('-').map(Number)
  const wall = edge === 'start'
    ? Date.UTC(year!, month! - 1, day!, 0, 0, 0, 0)
    : Date.UTC(year!, month! - 1, day!, 23, 59, 59, 999)

  // One offset for the whole day, read at noon. Zones with a DST transition
  // inside the day would land an hour off at the edge; Brazil has none.
  return wall - zoneOffset(Date.UTC(year!, month! - 1, day!, 12), timezone)
}

function startOf(event: EventTiming): number | undefined {
  return eventDateEdge(event.startDate, event.timezone ?? DEFAULT_TIMEZONE, 'start')
}

function endOf(event: EventTiming): number | undefined {
  const timezone = event.timezone ?? DEFAULT_TIMEZONE
  return eventDateEdge(event.endDate ?? event.startDate, timezone, 'end')
}

export function isDateOnly(value?: string | null): boolean {
  return Boolean(value && DATE_ONLY.test(value.trim()))
}

/** The calendar day a value falls on in a zone, as a day number. */
function dayNumber(value: string, timezone: string): number | undefined {
  if (isDateOnly(value)) {
    const [year, month, day] = value.trim().split('-').map(Number)
    return Math.floor(Date.UTC(year!, month! - 1, day!) / 86_400_000)
  }
  const parsed = parseEventDate(value)
  if (!parsed) return undefined
  return Math.floor((parsed.getTime() + zoneOffset(parsed.getTime(), timezone)) / 86_400_000)
}

/** The calendar day an instant falls on in a zone, as a day number. */
function instantDayNumber(at: number, timezone: string): number {
  return Math.floor((at + zoneOffset(at, timezone)) / 86_400_000)
}

/**
 * True when the event has no calendar slot at all (ADR 003: sem data confirmada).
 *
 * `status: tbd` is not this: a dated event whose organiser page we could not
 * read belongs in the agenda with its date, and pushing it to the announced
 * bucket made a 2026 conference look dateless.
 */
export function isEventTbd(event: EventTiming): boolean {
  return startOf(event) === undefined
}

/** True once the last day of the event is behind `now`. */
export function isEventPast(event: EventTiming, now: Date = new Date()): boolean {
  const end = endOf(event)
  if (end === undefined) return false
  return end < now.getTime()
}

/** True while `now` sits inside the event window; a date without an end is one instant. */
export function isEventOngoing(event: EventTiming, now: Date = new Date()): boolean {
  const start = startOf(event)
  const end = endOf(event)
  if (start === undefined || end === undefined) return false
  const at = now.getTime()
  return at >= start && at <= end
}

/** True before the event starts. An event without a start date is never upcoming. */
export function isEventUpcoming(event: EventTiming, now: Date = new Date()): boolean {
  const start = startOf(event)
  if (start === undefined) return false
  return start > now.getTime()
}

function isWindowActive(
  window: EventTimingWindow | null | undefined,
  now: Date,
  timezone: string,
): boolean {
  const start = eventDateEdge(window?.startDate, timezone, 'start')
  const end = eventDateEdge(window?.endDate ?? window?.startDate, timezone, 'end')
  if (start === undefined || end === undefined) return false
  const at = now.getTime()
  return at >= start && at <= end
}

/** True while the call for papers is open. `c4p.endDate` alone means "until". */
export function isC4pActive(
  c4p: EventTimingWindow | null | undefined,
  now: Date = new Date(),
  timezone: string = DEFAULT_TIMEZONE,
): boolean {
  return isWindowActive(c4p, now, timezone)
}

/**
 * Ticket state for the badge and the detail page.
 *
 * The Phase 1A bug: `available: true` with no sales window rendered
 * "Ingressos disponíveis" for tickets that were not on sale. Availability is
 * only claimed while a known window is open, or when the event is free.
 */
export function getTicketStatus(event: EventTiming, now: Date = new Date()): TicketStatus {
  const tickets = event.tickets ?? null
  const priceFrom = event.price?.from

  if (event.isFree === true || priceFrom === 0) return 'free'

  // A priced event with no ticket block still tells us nothing about the window.
  if (!tickets) return priceFrom === undefined ? 'none' : 'tbd'

  const timezone = event.timezone ?? DEFAULT_TIMEZONE
  const start = eventDateEdge(tickets?.startDate, timezone, 'start')
  const end = eventDateEdge(tickets?.endDate, timezone, 'end')
  const at = now.getTime()

  if (start !== undefined && at < start) return 'upcoming'
  if (end !== undefined && at > end) return 'closed'

  // No window at all: the availability flag is not enough to claim "on sale".
  if (start === undefined && end === undefined) {
    return tickets?.available === true ? 'tbd' : 'closed'
  }

  return tickets?.available === false ? 'sold_out' : 'available'
}

function formatCurrencyAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount).replace(/\u00a0/g, ' ')
}

/**
 * The price as a reader should see it. Prices live under `tickets.price` when
 * they belong to a sales window and at the top level when they do not, so both
 * are read here and nowhere else.
 */
export function formatPrice(event: EventTiming): string {
  const price = event.price ?? event.tickets?.price ?? null
  if (event.isFree === true || price?.from === 0) return 'Gratuito'
  if (!price) return 'Consulte o valor'
  if (typeof price.from === 'number') {
    const currency = price.currency?.trim() || 'BRL'
    const formatted = formatCurrencyAmount(price.from, currency)
    return `A partir de ${formatted}`
  }
  return price.note?.trim() || 'Consulte o valor'
}

function formatterFor(timezone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: timezone,
  })
}

function numericFormatterFor(timezone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(LOCALE, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: timezone,
  })
}

/** `09/12/2026` — the short form a badge can carry without wrapping. */
export function formatNumericDate(
  iso?: string | null,
  timezone: string = DEFAULT_TIMEZONE,
): string {
  if (!iso) return ''
  const parsed = parseEventDate(iso)
  if (!parsed) return ''
  const zone = isDateOnly(iso) ? 'UTC' : timezone
  // pt-BR pads with a no-break space in some ICU builds; a normal space keeps
  // the string comparable and lets the badge wrap normally.
  return numericFormatterFor(zone).format(parsed).replace(/\u00a0/g, ' ')
}

function dayMonthYearParts(value: string, timezone: string) {
  const parsed = parseEventDate(value)
  if (!parsed) return undefined
  const zone = isDateOnly(value) ? 'UTC' : timezone
  const parts = formatterFor(zone).formatToParts(parsed)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find(entry => entry.type === type)?.value ?? ''
  return {
    day: part('day'),
    month: part('month'),
    year: part('year'),
  }
}

export function formatEventDateTime(value?: string | null, timezone: string = DEFAULT_TIMEZONE): string {
  const parsed = value ? parseEventDate(value) : undefined
  if (!parsed) return ''
  const zone = isDateOnly(value) ? 'UTC' : safeZone(timezone)
  const date = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone }).format(parsed)
  if (isDateOnly(value)) return date
  const time = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(parsed)
  return `${date} às ${time}`
}

export type StageWindowState = 'upcoming' | 'active' | 'closed' | 'unknown'

export function getStageWindowState(
  stage: EventTimingWindow | null | undefined,
  now: Date = new Date(),
  timezone: string = DEFAULT_TIMEZONE,
): StageWindowState {
  const start = eventDateEdge(stage?.startDate, timezone, 'start')
  const end = eventDateEdge(stage?.endDate ?? stage?.startDate, timezone, 'end')
  if (start === undefined && end === undefined) return 'unknown'
  if (start !== undefined && now.getTime() < start) return 'upcoming'
  if (end !== undefined && now.getTime() > end) return 'closed'
  return 'active'
}

export function formatPrize(prize?: { amount: number, currency: string, qualifier?: string } | null): string {
  if (!prize) return ''
  const amount = formatCurrencyAmount(prize.amount, prize.currency)
  return `${prize.qualifier ? `${prize.qualifier} ` : ''}${amount}`
}

/** `11 a 13 de junho de 2025`, `22 de março de 2025`, `Data a definir`. */
export function formatDateRange(
  start?: string | null,
  end?: string | null,
  timezone: string = DEFAULT_TIMEZONE,
): string {
  if (!start && !end) return 'Data a definir'

  const single = start ?? end
  if (!start || !end || start === end) {
    const parts = single ? dayMonthYearParts(single, timezone) : undefined
    if (!parts) return 'Data a definir'
    return `${parts.day} de ${parts.month} de ${parts.year}`
  }

  const from = dayMonthYearParts(start, timezone)
  const to = dayMonthYearParts(end, timezone)
  if (!from || !to) return 'Data a definir'

  if (from.year === to.year && from.month === to.month && from.day === to.day) {
    return `${from.day} de ${from.month} de ${from.year}`
  }
  if (from.year === to.year && from.month === to.month) {
    return `${from.day} a ${to.day} de ${from.month} de ${from.year}`
  }
  if (from.year === to.year) {
    return `${from.day} de ${from.month} a ${to.day} de ${to.month} de ${from.year}`
  }
  return `${from.day} de ${from.month} de ${from.year} a ${to.day} de ${to.month} de ${to.year}`
}

/**
 * `Hoje`, `Amanhã`, `Em 3 dias`, `Acontecendo agora`, `Já aconteceu`.
 *
 * Counted in calendar days in the event's own zone, not in 24-hour slices: at
 * 00:30, an event at 18:00 tomorrow is "amanhã", while dividing milliseconds
 * would call it two days away. The same clock that decides the listing decides
 * this label, so a page that has been open since yesterday corrects itself.
 */
export function formatRelativeLabel(event: EventTiming, now: Date = new Date()): string {
  const start = event.startDate
  if (!start || !parseEventDate(start)) return ''

  const timezone = event.timezone ?? DEFAULT_TIMEZONE
  const end = endOf(event)
  if (end === undefined) return ''
  if (now.getTime() > end) return 'Já aconteceu'

  const startDay = dayNumber(start, timezone)
  if (startDay === undefined) return ''
  const days = startDay - instantDayNumber(now.getTime(), timezone)

  if (days === 0) return 'Hoje'
  if (days === 1) return 'Amanhã'
  if (days > 1) return `Em ${days} dias`
  return 'Acontecendo agora'
}

/** `Junho de 2025` — the sticky month header of a grouped collection. */
export function formatMonthHeader(
  value?: string | null,
  timezone: string = DEFAULT_TIMEZONE,
): string {
  const parts = value ? dayMonthYearParts(value, timezone) : undefined
  if (!parts) return 'Data a definir'
  const month = parts.month.charAt(0).toUpperCase() + parts.month.slice(1)
  return `${month} de ${parts.year}`
}

/**
 * Only absolute http(s) URLs may reach an anchor. Content that still carries a
 * placeholder cannot ship as a link, and the prerenderer never crawls one.
 */
export function sanitizeExternalUrl(value?: string | null): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : null
}

/**
 * Listing order: what is happening or about to happen, then what has no date
 * yet (ADR 003: sem data confirmada), then the archive newest first.
 */
export function sortEventsForListing<T extends EventTiming>(
  events: readonly T[],
  now: Date = new Date(),
): T[] {
  const bucket = (event: T): number => {
    if (isEventPast(event, now)) return 2
    if (isEventTbd(event)) return 1
    return 0
  }

  return [...events].sort((a, b) => {
    const groupA = bucket(a)
    const groupB = bucket(b)
    if (groupA !== groupB) return groupA - groupB

    const nameOrder = (a.name ?? '').localeCompare(b.name ?? '', LOCALE)

    if (groupA === 0) {
      const delta = (startOf(a) ?? 0) - (startOf(b) ?? 0)
      return delta !== 0 ? delta : nameOrder
    }
    if (groupA === 2) {
      const delta = (endOf(b) ?? 0) - (endOf(a) ?? 0)
      return delta !== 0 ? delta : nameOrder
    }
    return nameOrder
  })
}
