/**
 * Conference, meetup or hackathon — the shape of the event, decided once.
 *
 * The site shows three calendars instead of one because the three forms are
 * planned differently: a conference is booked months ahead and has a call for
 * papers, a meetup is a community evening, a hackathon has a registration
 * deadline and a submission. Nothing in the corpus said which was which, so the
 * field was added and every existing record was classified.
 *
 * This module is the single place the classification is decided, and it returns
 * the reason with the answer: the curator has to be able to see *why* a record
 * landed where it did, and the validator warns when the answer rests on the
 * fallback rather than on a signal.
 */

import type { EventFormat } from './event-schema'

export const EVENT_KINDS = ['conference', 'meetup', 'hackathon'] as const
export type EventKind = (typeof EVENT_KINDS)[number]

export interface EventKindSignals {
  name?: string | null
  startDate?: string | null
  endDate?: string | null
  format?: EventFormat | null
  c4p?: { url?: string | null } | null
  sources?: readonly { url?: string | null }[] | null
  links?: readonly { url?: string | null }[] | null
}

export interface KindDerivation {
  kind: EventKind
  /** Why, in a few words the validator can print. */
  reason: string
  /** False when the answer is the fallback, not a signal: that is the queue. */
  confident: boolean
}

/** Words that make the form unambiguous, accent-free and lowercase. */
const HACKATHON = /\b(hackathon|hacka|hackday|hack day|hackfest|datathon|ideathon|hack for|hackaton)\b/
/** Names the Brazilian scene uses without the word "hackathon". */
const HACKATHON_BRANDS = /\bhack brasil\b|\bhacktown\b|\bsuperhackathon\b/
const CONFERENCE = /\b(conference|conferencia|congress|congresso|summit|simposio|symposium|forum|seminario|convention|festival|unconference|devfest|devopsdays|tech week|week|semana|bsides|world tour|day of data|day of cloud|day of ai|front in)\b/
const MEETUP = /\b(meetup|encontro|esquenta|aquecimento|community day|user group|chapter|talks|lightning talks|workshop|oficina|dev day|devday)\b/

/**
 * Series and brands whose form is known and whose name does not say it.
 *
 * Built by reading the 530 records the generic rules could not classify: the
 * corpus is dominated by vendor sessions (Microsoft Reactor, GitHub GitTogether,
 * Build with AI), which are meetups, and by named conferences that never write
 * "conferência" (TDC, SQL Saturday, Python Brasil, TOSCONF, Campus Party).
 */
const BRANDS: readonly { pattern: RegExp, kind: EventKind, why: string }[] = [
  { pattern: /\bsql saturday\b|\bsaturday\b/, kind: 'conference', why: 'SQL Saturday é conferência de um dia' },
  { pattern: /\btosconf\b|\bconf\b/, kind: 'conference', why: 'nome termina em "conf"' },
  { pattern: /\btdc\b|\btrends\b/, kind: 'conference', why: 'TDC/Trends é conferência' },
  { pattern: /\bcampus party\b/, kind: 'conference', why: 'Campus Party é conferência' },
  { pattern: /\bkubeauto\b|\bkcd\b|\bkubecon\b/, kind: 'conference', why: 'KCD/KubeCon é conferência de um dia' },
  { pattern: /\bpython brasil\b|\bpythonbrasil\b|\bpython sul\b|\bpython norte\b|\bpython nordeste\b/, kind: 'conference', why: 'encontro nacional/regional de Python é conferência' },
  { pattern: /\bescola regional\b/, kind: 'conference', why: 'escola regional da SBC é conferência acadêmica' },
  { pattern: /\breactor\b|\bgittogether\b|\bbuild with (ai|gemini|copilot)\b/, kind: 'meetup', why: 'sessão de vendor, encontro curto e gratuito' },
  { pattern: /\bselect experience\b|\bdevconverge\b|\bcloud connect\b/, kind: 'conference', why: 'evento de marca, um dia com palco e patrocínio' },
]

/** Accent-free, lowercase, single-spaced: the text the patterns were written for. */
function normalized(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function instantOf(value: string | null | undefined): number | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const candidate = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T12:00:00Z` : trimmed
  const parsed = Date.parse(candidate)
  return Number.isNaN(parsed) ? undefined : parsed
}

/**
 * Whole days the event covers; 0 when it starts and ends on its own day.
 *
 * Measured as elapsed time, not as a difference of calendar-day indexes. A
 * meetup written as `19:00`-`21:30` in São Paulo lands on `22:00Z`-`00:30Z`, so
 * its two instants fall on two different UTC days while the event itself lasts
 * two and a half hours: the index difference said "more than one day" and the
 * classifier put twenty-four community evenings on the conference calendar.
 */
function daysSpanned(signals: EventKindSignals): number | undefined {
  const start = instantOf(signals.startDate)
  const end = instantOf(signals.endDate)
  if (start === undefined || end === undefined) return undefined
  if (end <= start) return 0
  return Math.floor((end - start) / 86_400_000)
}

function hasCallForPapers(signals: EventKindSignals): boolean {
  return Boolean(signals.c4p?.url)
}

/**
 * The one answer. Order matters: an event named a hackathon is one whatever its
 * length, and a single-day event with a call for papers is a conference, not a
 * meetup.
 */
export function deriveEventKind(signals: EventKindSignals): KindDerivation {
  const name = normalized(signals.name ?? '')
  const days = daysSpanned(signals)
  const multiDay = days !== undefined && days >= 1
  const cfp = hasCallForPapers(signals)

  const hackathonName = HACKATHON.test(name) || HACKATHON_BRANDS.test(name)
  const conferenceName = CONFERENCE.test(name)
  const meetupName = MEETUP.test(name)

  if (hackathonName) return { kind: 'hackathon', reason: 'nome diz hackathon', confident: true }

  if (meetupName && /\b(esquenta|aquecimento)\b/.test(name)) {
    return { kind: 'meetup', reason: 'esquenta de um evento maior', confident: true }
  }

  const brand = BRANDS.find(entry => entry.pattern.test(name))
  if (brand) return { kind: brand.kind, reason: brand.why, confident: true }
  if (conferenceName && multiDay) return { kind: 'conference', reason: 'nome de conferência e mais de um dia', confident: true }
  if (conferenceName) return { kind: 'conference', reason: 'nome de conferência', confident: true }
  if (cfp) return { kind: 'conference', reason: 'tem call for papers', confident: true }
  if (multiDay) return { kind: 'conference', reason: 'dura mais de um dia', confident: true }
  if (meetupName) return { kind: 'meetup', reason: 'nome de meetup/encontro', confident: true }

  // Nothing named the form and it lasts a single day: an evening with a
  // community is what is left. Said as a guess, not as a fact.
  return {
    kind: 'meetup',
    reason: `sem sinal no nome; dura ${days === 0 ? 'um dia' : 'menos de um dia'}`,
    confident: false,
  }
}

/** True when a curator wrote a kind that the signals contradict outright. */
export function kindConflictsWithSignals(kind: EventKind, signals: EventKindSignals): string | null {
  const name = normalized(signals.name ?? '')

  if (kind === 'hackathon' && !HACKATHON.test(name) && !HACKATHON_BRANDS.test(name)) {
    return 'kind diz hackathon e o nome não diz'
  }
  const inferred = deriveEventKind(signals)
  if (kind === 'conference' && inferred.kind === 'meetup' && inferred.confident) {
    return 'kind diz conferência, mas nome e sinais indicam meetup'
  }
  return null
}

/**
 * The three calendars: slug for the URL and the feed, label for the reader.
 * One table so the page, the `.ics` and the RSS cannot disagree about which
 * word means which kind.
 */
export const KIND_PAGES = {
  conference: {
    slug: 'conferencias',
    label: 'Conferências',
    singular: 'conferência',
    title: 'Conferências de tecnologia no Brasil',
    description: 'Congressos, simpósios e conferências de tecnologia no Brasil: datas, local, ingressos e prazos de submissão.',
    feed: 'Conferências',
  },
  meetup: {
    slug: 'meetups',
    label: 'Meetups',
    singular: 'meetup',
    title: 'Meetups de tecnologia no Brasil',
    description: 'Encontros de comunidade, user groups e meetups de tecnologia no Brasil, com data, local e inscrição.',
    feed: 'Meetups',
  },
  hackathon: {
    slug: 'hackathons',
    label: 'Hackathons',
    singular: 'hackathon',
    title: 'Hackathons de tecnologia no Brasil',
    description: 'Hackathons, datathons e maratonas de programação no Brasil, com prazo de inscrição, prêmio e formato.',
    feed: 'Hackathons',
  },
} as const satisfies Record<EventKind, Record<string, string>>

/**
 * The kind as one reader-facing tag: `Conferência`, `Meetup`, `Hackathon`.
 *
 * The tag classifies a single event, so it uses the singular from `KIND_PAGES`
 * and only raises the first letter: the page table keeps its words in sentence
 * case for prose, and a card tag that read `conferência` would start a line in
 * the middle of a sentence.
 */
export function kindTagLabel(kind: EventKind | null | undefined): string | null {
  if (!kind) return null
  const { singular } = KIND_PAGES[kind]
  return singular.charAt(0).toUpperCase() + singular.slice(1)
}

/** `conferencias` -> `conference`, or null when the slug is not a kind. */
export function kindFromSlug(slug: string): EventKind | null {
  const normalized = slug.trim().toLowerCase()
  for (const [kind, page] of Object.entries(KIND_PAGES) as [EventKind, typeof KIND_PAGES[EventKind]][]) {
    if (page.slug === normalized) return kind
  }
  return null
}
