import { describe, expect, it } from 'vitest'

import {
  deriveEventKind,
  kindConflictsWithSignals,
  kindTagLabel,
  type EventKindSignals,
} from '../shared/event-kind'

const day = (startDate: string, endDate: string): EventKindSignals => ({ startDate, endDate })

describe('deriveEventKind', () => {
  it('a hackathon is one whatever its length', () => {
    expect(deriveEventKind({ ...day('2026-12-05', '2026-12-06'), name: 'Hackathon Senac DF' }).kind).toBe('hackathon')
    expect(deriveEventKind({ name: 'Hack Day São José dos Campos', ...day('2026-10-01', '2026-10-01') }).kind).toBe('hackathon')
  })

  it('reads a conference from the name, from the duration, or from a call for papers', () => {
    expect(deriveEventKind({ name: 'DevOpsDays Recife 2026', ...day('2026-12-12', '2026-12-12') }).kind).toBe('conference')
    expect(deriveEventKind({ name: 'Encontro de Dados', ...day('2026-05-11', '2026-05-13') }).kind).toBe('conference')
    expect(deriveEventKind({ name: 'Noite de talks', c4p: { url: 'https://example.com/cfp' }, ...day('2026-05-11', '2026-05-11') }).kind).toBe('conference')
  })

  it('reads a meetup from the name or from the fallback, and says which one it was', () => {
    const named = deriveEventKind({ name: 'Meetup Codecon #17', ...day('2026-12-08', '2026-12-08') })
    expect(named.kind).toBe('meetup')
    expect(named.confident).toBe(true)

    const guessed = deriveEventKind({ name: 'O futuro da profissão do dev', ...day('2026-07-02', '2026-07-02') })
    expect(guessed.kind).toBe('meetup')
    expect(guessed.confident).toBe(false)
  })

  it('knows the series that never write the form in the name', () => {
    expect(deriveEventKind({ name: 'SQL Saturday Floripa 2026', ...day('2026-09-12', '2026-09-12') }).kind).toBe('conference')
    expect(deriveEventKind({ name: 'TDC São Paulo 2027', ...day('2027-07-01', '2027-07-01') }).kind).toBe('conference')
    expect(deriveEventKind({ name: 'Microsoft Reactor: Azure na prática', ...day('2026-08-04', '2026-08-04') }).kind).toBe('meetup')
    expect(deriveEventKind({ name: 'GitTogether São Paulo', ...day('2026-08-20', '2026-08-20') }).kind).toBe('meetup')
  })

  it('accepts an event with a single date and no end', () => {
    expect(deriveEventKind({ name: 'Meetup', startDate: '2026-08-01' }).kind).toBe('meetup')
  })

  it('does not turn an evening that crosses UTC midnight into a multi-day event', () => {
    // A São Paulo meetup from 19:00 to 21:30 is written 22:00Z to 00:30Z. The
    // two instants sit on different UTC days, and counting calendar-day indexes
    // made twenty-four community evenings "mais de um dia" — so they became
    // conferences and appeared on /conferencias.
    expect(deriveEventKind({
      name: 'Meetup PHPRio',
      startDate: '2026-12-08T22:00:00Z',
      endDate: '2026-12-09T00:30:00Z',
    }).kind).toBe('meetup')

    expect(deriveEventKind({
      name: 'Noite de talks',
      startDate: '2026-12-08T22:00:00Z',
      endDate: '2026-12-09T00:30:00Z',
    }).kind).toBe('meetup')
  })

  it('still calls a conference multi-day when it really lasts more than a day', () => {
    const night = { startDate: '2026-12-08T22:00:00Z', endDate: '2026-12-09T00:30:00Z' }
    expect(deriveEventKind({ name: 'Simpósio de Sistemas', ...night }).kind).toBe('conference')
    expect(deriveEventKind({
      name: 'Encontro de Dados',
      startDate: '2026-05-11T09:00:00Z',
      endDate: '2026-05-13T18:00:00Z',
    }).kind).toBe('conference')
  })
})

describe('kindConflictsWithSignals', () => {
  it('names a hackathon that the name does not support', () => {
    expect(kindConflictsWithSignals('hackathon', { name: 'DevOpsDays Recife' })).toContain('hackathon')
  })

  it('leaves a two-day workshop as a meetup, because duration alone is not a conference', () => {
    expect(kindConflictsWithSignals('meetup', {
      name: 'Build with AI Uberlândia',
      startDate: '2026-05-23',
      endDate: '2026-05-24',
    })).toBeNull()
  })

  it('flags a conference that is a one-day encontro without CFP', () => {
    expect(kindConflictsWithSignals('conference', {
      name: 'Encontro de Python',
      startDate: '2026-05-23',
      endDate: '2026-05-23',
    })).toContain('conferência')
  })

  it('does not flag talks in the name of a conference as a conflicting meetup signal', () => {
    expect(kindConflictsWithSignals('conference', {
      name: 'Data Literacy Talks Summit',
      startDate: '2027-09-22T14:00:00-03:00',
      endDate: '2027-09-22T21:00:00-03:00',
    })).toBeNull()
  })
})

describe('kindTagLabel', () => {
  it('names the kind in the singular, as the tag on a card reads it', () => {
    expect(kindTagLabel('conference')).toBe('Conferência')
    expect(kindTagLabel('meetup')).toBe('Meetup')
    expect(kindTagLabel('hackathon')).toBe('Hackathon')
  })

  it('has no tag for a record without a kind', () => {
    expect(kindTagLabel(undefined)).toBeNull()
    expect(kindTagLabel(null)).toBeNull()
  })
})
