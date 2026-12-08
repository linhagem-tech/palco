import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { parseMarkdownFrontmatter } from '../scripts/events-validate'
import { eventFrontmatterStrictSchema } from '../shared/event-schema'
import { formatMonthHeader, formatRelativeLabel, getStageWindowState, isEventPast, type EventTiming } from '../app/utils/event-time'

const source = readFileSync('content/events/2026/hack-brasil-2026.md', 'utf8')
const parsed = parseMarkdownFrontmatter(source)

if (!parsed) throw new Error('Hack Brasil frontmatter is missing')

const event = parsed.data as unknown as EventTiming
const stages = parsed.data.stages as { kind: string, startDate?: string, endDate?: string }[]

describe('Hack Brasil 2026 primary date', () => {
  it('uses the December final as its agenda date, not the November submissions opening', () => {
    expect(event.startDate).toBe('2026-12-12')
    expect(event.endDate).toBe('2026-12-12')
    expect(parsed.data.allDay).toBe(true)
    expect(formatMonthHeader(event.startDate, event.timezone ?? undefined)).toBe('Dezembro de 2026')

    const submissions = stages.find(stage => stage.kind === 'submissions')
    const final = stages.find(stage => stage.kind === 'final')
    expect(submissions).toMatchObject({ startDate: '2026-11-04', endDate: '2026-11-30T23:59:00-03:00' })
    expect(final).toMatchObject({ startDate: '2026-12-12T08:00:00-03:00', endDate: '2026-12-12' })
  })

  it('keeps the final marker active through 12 December without inventing an end hour', () => {
    const final = stages.find(stage => stage.kind === 'final')

    // 18:00 in São Paulo on the final day is still part of the final.
    expect(getStageWindowState(final, new Date('2026-12-12T21:00:00Z'))).toBe('active')
    // Just after midnight in São Paulo the day is over and so is the stage.
    expect(getStageWindowState(final, new Date('2026-12-13T03:30:00Z'))).toBe('closed')
  })

  it('counts down to the final and stays upcoming through the submissions phase', () => {
    const now = new Date('2026-12-08T15:00:00Z')
    expect(isEventPast(event, now)).toBe(false)
    expect(formatRelativeLabel(event, now)).toBe('Em 4 dias')

    // Mid-submissions (12:00 in São Paulo on 10 November) the final is still ahead.
    const submissionsPhase = new Date('2026-11-10T15:00:00Z')
    expect(isEventPast(event, submissionsPhase)).toBe(false)
    expect(formatRelativeLabel(event, submissionsPhase)).toBe('Em 32 dias')
  })

  it('passes the strict frontmatter schema with a date-only stage end', () => {
    // The schema used to read `2026-12-12` as 00:00Z and reject the final as
    // ending before its own 08:00 start, so `validate:events` failed on this file.
    expect(() => eventFrontmatterStrictSchema.parse(parsed.data)).not.toThrow()
  })
})
