# ADR 005 — The clock belongs to the reader, and the site rebuilds daily

- **Status:** accepted
- **Date:** 2026-12-07

## Context

The site is prerendered at build time and served as static files. Every date it
derives — whether an event is past, how many days away it is, whether a CFP is
still open, how many events are "por vir" — was computed once, on the build
machine, and then serialized into the page payload as
`events:listing-now`.

The consequence showed up four days after the first real deploy: the home page
still advertised events that had already happened, an event page kept saying
"Em 3 dias" for something a day away, and the hero counted a past event as
upcoming. Nothing about the content was wrong; the site simply believed it was
still the 3rd of December.

Two secondary defects came from the same root:

- Date-only values were parsed as `12:00Z`, so an event dated today became past
  at 09:00 in São Paulo, and a CFP with a date-only deadline closed mid-morning
  on its own deadline day.
- Components asked the date helpers for the time without passing one, so
  `isC4pActive(c4p)` read `new Date()` once inside a computed that never
  invalidated again: the badge was frozen for the life of the page, and, worse,
  computed with a different clock than the server render had used.

## Decision

**1. One `now`, owned by the reader.** `composables/useNow.ts` exposes the
shared `useState('events:listing-now')`. Its first value is the build's date —
exactly what the prerendered HTML says, so hydration matches. A client plugin
(`plugins/now.client.ts`) replaces it on `app:mounted`, re-reads it every
minute, and re-reads it immediately when the tab becomes visible or regains
focus. Nothing updates the state during setup: doing so would render one thing
where the HTML says another.

**2. Every consumer passes that clock explicitly.** No component calls the
helpers with their default `now`. A default argument is read once, inside a
computed, and never again — that is a freeze with extra steps.

**3. A date-only value means the whole day, in the event's zone.** Start edges
resolve to 00:00:00.000 and end edges to 23:59:59.999 local to
`event.timezone`, which is what a reader means by "the 12th". Datetimes keep
their own offset.

**4. The build still has to be rebuilt for the parties that cannot run
JavaScript.** A browser can correct itself; a `.ics` subscriber, the RSS feed,
`sitemap.xml`, the share cards and a search crawler cannot. `deploy.yml` gains a
daily schedule, so no static artefact is ever more than a day behind.

## Consequences

- A page left open overnight is correct in the morning, and an event's own day
  keeps it in the agenda until the day is over where the event happens.
- The prerendered HTML remains a snapshot. For a reader without JavaScript it is
  at most one day old, which is the cost of a static host and is bounded by the
  daily rebuild.
- Relative labels are calendar-day based, so "amanhã" at 23:00 still means
  tomorrow, not "in two days" by millisecond division.
- The calendar page's "today" is the reader's UTC day, not their local day; that
  is a separate defect, recorded as debt, not fixed here.
- GitHub disables a scheduled workflow after 60 days without repository
  activity. The daily rebuild is therefore a cap that assumes the repository is
  alive; if a quarter passes with no commit, the cap is gone and nothing warns.
- The day boundary samples the zone offset at noon of that day. A zone with a
  DST transition inside the same day is an hour off at the edge; no Brazilian
  zone has one, and the schema allows any IANA name.
