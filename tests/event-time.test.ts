import { describe, expect, it } from 'vitest'

import {
  formatDateRange,
  formatEventDateTime,
  formatPrize,
  getStageWindowState,
  formatMonthHeader,
  formatPrice,
  getTicketStatus,
  isC4pActive,
  isEventOngoing,
  isEventPast,
  isEventTbd,
  isEventUpcoming,
  formatRelativeLabel,
  parseEventDate,
  sanitizeExternalUrl,
  sortEventsForListing,
  type EventTiming,
} from '../app/utils/event-time'

// 2025-06-15T12:00:00-03:00 — the reference "now" for every deterministic test.
const NOW = new Date('2025-06-15T15:00:00Z')

describe('parseEventDate', () => {
  it('parses ISO datetimes with an offset', () => {
    expect(parseEventDate('2025-06-11T09:00:00-03:00')?.toISOString()).toBe('2025-06-11T12:00:00.000Z')
  })

  it('anchors date-only values at 12:00 UTC so they keep their calendar day', () => {
    expect(parseEventDate('2025-06-11')?.toISOString()).toBe('2025-06-11T12:00:00.000Z')
  })

  it('returns undefined for absent or unparseable values', () => {
    expect(parseEventDate(null)).toBeUndefined()
    expect(parseEventDate('')).toBeUndefined()
    expect(parseEventDate('TBD')).toBeUndefined()
  })
})

describe('event status', () => {
  const ongoing: EventTiming = {
    startDate: '2025-06-11T09:00:00-03:00',
    endDate: '2025-06-13T19:00:00-03:00',
  }

  it('detects past events from the end date', () => {
    expect(isEventPast(ongoing, NOW)).toBe(true)
    expect(isEventPast({ startDate: '2025-06-11T09:00:00-03:00' }, NOW)).toBe(true)
    expect(isEventPast({ startDate: '2025-07-01T09:00:00-03:00' }, NOW)).toBe(false)
  })

  it('detects ongoing events inside the window', () => {
    expect(isEventOngoing(ongoing, new Date('2025-06-12T15:00:00Z'))).toBe(true)
    expect(isEventOngoing(ongoing, NOW)).toBe(false)
  })

  it('detects upcoming events before the start', () => {
    expect(isEventUpcoming({ startDate: '2025-07-01T09:00:00-03:00' }, NOW)).toBe(true)
    expect(isEventUpcoming(ongoing, NOW)).toBe(false)
  })

  it('treats a date-less or tbd event as tbd, never as past', () => {
    expect(isEventTbd({ status: 'tbd' })).toBe(true)
    expect(isEventTbd({ status: 'announced' })).toBe(true)
    expect(isEventTbd(ongoing)).toBe(false)
    expect(isEventPast({ status: 'tbd' }, NOW)).toBe(false)
  })
})

describe('date-only values mean the whole day', () => {
  const dayEvent: EventTiming = { startDate: '2025-06-15' }

  it('is not past while its own day is still running in the event zone', () => {
    // 17:00 in São Paulo on the 15th: parsing the date as 12:00Z made it past at
    // 09:00 local, which dropped today's events out of the agenda every morning.
    expect(isEventPast(dayEvent, new Date('2025-06-15T20:00:00Z'))).toBe(false)
    expect(isEventPast(dayEvent, new Date('2025-06-16T02:59:59.999Z'))).toBe(false)
    expect(isEventPast(dayEvent, new Date('2025-06-16T03:00:00.000Z'))).toBe(true)
  })

  it('is ongoing from the start of its day', () => {
    expect(isEventOngoing(dayEvent, new Date('2025-06-15T13:00:00Z'))).toBe(true)
    expect(isEventOngoing(dayEvent, new Date('2025-06-15T02:00:00Z'))).toBe(false)
  })

  it('reads the day in the event timezone, not in UTC', () => {
    const utc: EventTiming = { startDate: '2025-06-15', timezone: 'UTC' }
    const lateInSaoPaulo = new Date('2025-06-16T00:30:00Z')
    expect(isEventPast(utc, lateInSaoPaulo)).toBe(true)
    expect(isEventPast(dayEvent, lateInSaoPaulo)).toBe(false)
  })

  it('keeps a date-only deadline open until the end of the last day', () => {
    const window = { startDate: '2025-06-01', endDate: '2025-06-15' }
    const status = getTicketStatus(
      { tickets: { available: true, url: 'https://example.com', endDate: '2025-06-15' } },
      new Date('2025-06-15T20:00:00Z'),
    )
    expect(status).toBe('available')

    expect(isC4pActive(window, new Date('2025-06-15T20:00:00Z'))).toBe(true)
    expect(isC4pActive(window, new Date('2025-06-16T03:30:00Z'))).toBe(false)
  })
})

describe('formatRelativeLabel', () => {
  it('names the distance in calendar days, not in 24-hour slices', () => {
    // 23:00 in São Paulo on the 15th; the event is at noon on the 16th, which is
    // tomorrow, even though dividing milliseconds says two days.
    const now = new Date('2025-06-16T02:00:00Z')
    expect(formatRelativeLabel({ startDate: '2025-06-16T12:00:00-03:00' }, now)).toBe('Amanhã')
  })

  it('counts from the reader’s day when the event is further out', () => {
    const now = new Date('2025-06-15T15:00:00Z')
    expect(formatRelativeLabel({ startDate: '2025-06-15T21:00:00-03:00' }, now)).toBe('Hoje')
    expect(formatRelativeLabel({ startDate: '2025-06-17T09:00:00-03:00' }, now)).toBe('Em 2 dias')
    expect(formatRelativeLabel({ startDate: '2025-06-19T09:00:00-03:00' }, now)).toBe('Em 4 dias')
  })

  it('says today for a date-only event on its day, and happening now mid-way', () => {
    const now = new Date('2025-06-15T15:00:00Z')
    expect(formatRelativeLabel({ startDate: '2025-06-15' }, now)).toBe('Hoje')
    expect(formatRelativeLabel({ startDate: '2025-06-14', endDate: '2025-06-16' }, now))
      .toBe('Acontecendo agora')
  })

  it('closes behind the reader', () => {
    const now = new Date('2025-06-15T15:00:00Z')
    expect(formatRelativeLabel({ startDate: '2025-06-11T09:00:00-03:00', endDate: '2025-06-13T19:00:00-03:00' }, now))
      .toBe('Já aconteceu')
    expect(formatRelativeLabel({ startDate: '2025-06-15' }, new Date('2025-06-16T03:00:00Z')))
      .toBe('Já aconteceu')
  })

  it('has nothing to say without a date', () => {
    expect(formatRelativeLabel({ status: 'tbd' }, NOW)).toBe('')
    expect(formatRelativeLabel({ startDate: null }, NOW)).toBe('')
  })
})

describe('isC4pActive', () => {
  const c4p = { startDate: '2024-12-12T18:00:00-03:00', endDate: '2025-01-26T23:59:00-03:00' }

  it('is active inside the window', () => {
    expect(isC4pActive(c4p, new Date('2024-12-20T12:00:00Z'))).toBe(true)
  })

  it('is closed after the deadline', () => {
    expect(isC4pActive(c4p, NOW)).toBe(false)
  })

  it('is inactive when the window is unknown', () => {
    expect(isC4pActive(null, NOW)).toBe(false)
    expect(isC4pActive({}, NOW)).toBe(false)
  })
})

describe('getTicketStatus', () => {
  const openWindow = {
    startDate: '2025-01-01T00:00:00-03:00',
    endDate: '2025-12-31T23:59:00-03:00',
  }

  it('reports free for a free event', () => {
    expect(getTicketStatus({ isFree: true }, NOW)).toBe('free')
    expect(getTicketStatus({ price: { from: 0 } }, NOW)).toBe('free')
  })

  it('reports none when there is neither a ticket link nor a price', () => {
    expect(getTicketStatus({ name: 'Evento' }, NOW)).toBe('none')
  })

  it('never claims available without a sales window (Phase 1A bug #4)', () => {
    const status = getTicketStatus({ tickets: { available: true } }, NOW)
    expect(status).not.toBe('available')
    expect(status).toBe('tbd')
  })

  it('reports upcoming before the window opens', () => {
    expect(getTicketStatus({
      tickets: { available: true, startDate: '2025-07-01T00:00:00-03:00', endDate: '2025-08-01T00:00:00-03:00' },
    }, NOW)).toBe('upcoming')
  })

  it('reports available inside an open window', () => {
    expect(getTicketStatus({ tickets: { available: true, url: 'https://example.com', ...openWindow } }, NOW))
      .toBe('available')
  })

  it('reports sold_out inside a window the event marked unavailable', () => {
    expect(getTicketStatus({ tickets: { available: false, url: 'https://example.com', ...openWindow } }, NOW))
      .toBe('sold_out')
  })

  it('reports closed after the window closes', () => {
    expect(getTicketStatus({
      tickets: { available: true, url: 'https://example.com', startDate: '2024-01-01T00:00:00-03:00', endDate: '2024-02-01T00:00:00-03:00' },
    }, NOW)).toBe('closed')
  })

  it('mirrors the four fixtures', () => {
    expect(getTicketStatus({
      isFree: false,
      price: { from: 445, currency: 'BRL' },
      tickets: { url: 'https://example.com', available: false },
    }, NOW)).toBe('closed')

    expect(getTicketStatus({ price: { from: 445, currency: 'BRL' }, tickets: null }, NOW)).toBe('tbd')
  })
})

describe('formatPrice', () => {
  it('reads the price of a sales window when the event has none at the top level', () => {
    expect(formatPrice({
      isFree: false,
      price: null,
      tickets: { price: { from: 445, currency: 'BRL' } },
    })).toBe('A partir de R$ 445')
  })

  it('reports free events', () => {
    expect(formatPrice({ isFree: true })).toBe('Gratuito')
    expect(formatPrice({ price: { from: 0 } })).toBe('Gratuito')
  })

  it('falls back to a note or a neutral label', () => {
    expect(formatPrice({ price: { note: 'Entrada solidária' } })).toBe('Entrada solidária')
    expect(formatPrice({})).toBe('Consulte o valor')
    expect(formatPrice({ price: null, tickets: { available: false } })).toBe('Consulte o valor')
  })
})

describe('hackathon stage helpers', () => {
  it('formats stage times in the event timezone and leaves date-only values time-free', () => {
    expect(formatEventDateTime('2026-12-12T08:00:00-03:00', 'America/Sao_Paulo'))
      .toBe('12 de dezembro de 2026 às 08:00')
    expect(formatEventDateTime('2026-12-10', 'America/Sao_Paulo')).toBe('10 de dezembro de 2026')
  })

  it('reports stage window state in the event timezone', () => {
    const stage = { startDate: '2026-11-04', endDate: '2026-12-10' }
    expect(getStageWindowState(stage, new Date('2026-11-03T15:00:00Z'))).toBe('upcoming')
    expect(getStageWindowState(stage, new Date('2026-11-05T15:00:00Z'))).toBe('active')
    expect(getStageWindowState(stage, new Date('2026-12-11T15:00:00Z'))).toBe('closed')
    expect(getStageWindowState({})).toBe('unknown')
  })

  it('formats a qualified prize amount', () => {
    expect(formatPrize({ amount: 2_000_000, currency: 'BRL', qualifier: 'mais de' })).toBe('mais de R$ 2.000.000')
  })
})

describe('formatDateRange', () => {
  it('writes single days out in pt-BR', () => {
    expect(formatDateRange('2025-03-22T09:00:00-03:00', '2025-03-22T18:00:00-03:00'))
      .toBe('22 de março de 2025')
  })

  it('writes a same-month range once', () => {
    expect(formatDateRange('2025-06-11T09:00:00-03:00', '2025-06-13T19:00:00-03:00'))
      .toBe('11 a 13 de junho de 2025')
  })

  it('writes a cross-month range inside one year', () => {
    expect(formatDateRange('2025-01-30T09:00:00-03:00', '2025-02-02T18:00:00-03:00'))
      .toBe('30 de janeiro a 2 de fevereiro de 2025')
  })

  it('writes a cross-year range in full', () => {
    expect(formatDateRange('2024-12-30T09:00:00-03:00', '2025-01-02T18:00:00-03:00'))
      .toBe('30 de dezembro de 2024 a 2 de janeiro de 2025')
  })

  it('falls back to "Data a definir" when there is no date', () => {
    expect(formatDateRange(null, null)).toBe('Data a definir')
    expect(formatDateRange(undefined, 'TBD')).toBe('Data a definir')
  })

  it('keeps a date-only value on its own calendar day', () => {
    expect(formatDateRange('2025-06-11')).toBe('11 de junho de 2025')
  })
})

describe('formatMonthHeader', () => {
  it('capitalizes the month and keeps the year', () => {
    expect(formatMonthHeader('2025-06-11T09:00:00-03:00')).toBe('Junho de 2025')
    expect(formatMonthHeader('2025-06-11')).toBe('Junho de 2025')
  })

  it('falls back for a missing date', () => {
    expect(formatMonthHeader(null)).toBe('Data a definir')
  })
})

describe('sanitizeExternalUrl', () => {
  it('keeps absolute http(s) URLs', () => {
    expect(sanitizeExternalUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(sanitizeExternalUrl('HTTP://example.com')).toBe('HTTP://example.com')
  })

  it('drops sentinels, relatives and other schemes', () => {
    expect(sanitizeExternalUrl('TBD')).toBeNull()
    expect(sanitizeExternalUrl('/events/2025/x')).toBeNull()
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBeNull()
    expect(sanitizeExternalUrl('')).toBeNull()
    expect(sanitizeExternalUrl(null)).toBeNull()
  })
})

describe('sortEventsForListing', () => {
  const past1: EventTiming = { name: 'Passado recente', startDate: '2025-05-01T09:00:00-03:00', endDate: '2025-05-02T18:00:00-03:00' }
  const past2: EventTiming = { name: 'Passado antigo', startDate: '2025-01-01T09:00:00-03:00', endDate: '2025-01-02T18:00:00-03:00' }
  const soon: EventTiming = { name: 'Em breve', startDate: '2025-07-01T09:00:00-03:00', endDate: '2025-07-02T18:00:00-03:00' }
  const later: EventTiming = { name: 'Depois', startDate: '2025-09-01T09:00:00-03:00', endDate: '2025-09-02T18:00:00-03:00' }
  const tbd: EventTiming = { name: 'Anunciado' }
  const tbdB: EventTiming = { name: 'A anunciar', status: 'tbd' }

  it('orders upcoming chronologically, then undated, then past newest first', () => {
    const sorted = sortEventsForListing([past1, tbd, later, past2, soon, tbdB], NOW)
    expect(sorted.map(event => event.name)).toEqual([
      'Em breve',
      'Depois',
      'A anunciar',
      'Anunciado',
      'Passado recente',
      'Passado antigo',
    ])
  })

  it('does not mutate the input array', () => {
    const input = [past1, soon]
    const sorted = sortEventsForListing(input, NOW)
    expect(input.map(event => event.name)).toEqual(['Passado recente', 'Em breve'])
    expect(sorted).not.toBe(input)
  })
})
