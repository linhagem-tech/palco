<template>
  <div class="flex flex-col gap-10">
    <section class="flex flex-col gap-6 border-b border-border pb-10">
      <p class="font-body text-xs font-semibold tracking-[0.2em] text-ink-muted uppercase">
        Agenda por formato
      </p>

      <h1 class="max-w-[20ch] font-pixel text-4xl font-bold leading-[1.1] text-ink sm:text-5xl">
        {{ page.title }}
      </h1>

      <p class="max-w-prose font-body text-base text-ink-muted sm:text-lg">
        {{ page.description }}
      </p>

      <dl class="flex flex-wrap items-end gap-x-10 gap-y-4">
        <div class="flex flex-col gap-0.5">
          <dd class="font-pixel text-3xl font-bold leading-none text-ink tabular-nums">
            {{ stats.upcoming }}
          </dd>
          <dt class="font-body text-sm text-ink-muted">
            {{ stats.upcoming === 1 ? `próxima ${page.singular}` : 'por vir' }}
          </dt>
        </div>
        <div class="flex flex-col gap-0.5">
          <dd class="font-pixel text-3xl font-bold leading-none text-ink tabular-nums">
            {{ stats.cities }}
          </dd>
          <dt class="font-body text-sm text-ink-muted">
            {{ stats.cities === 1 ? 'cidade' : 'cidades' }}
          </dt>
        </div>
      </dl>

      <div class="flex flex-wrap items-center gap-2">
        <a
          :href="icsHref"
          class="inline-flex min-h-11 items-center rounded-[2px] border border-accent bg-accent px-4 font-body text-sm font-semibold text-surface transition-colors duration-150 hover:border-accent-strong hover:bg-accent-strong sm:min-h-10"
        >
          Assinar em .ics
        </a>
        <a
          :href="rssHref"
          class="inline-flex min-h-11 items-center rounded-[2px] border border-border-strong bg-surface px-4 font-body text-sm font-semibold text-ink transition-colors duration-150 hover:border-accent hover:text-accent sm:min-h-10"
        >
          RSS
        </a>
        <NuxtLink
          to="/"
          class="inline-flex min-h-11 items-center rounded-[2px] border border-border-strong bg-surface px-4 font-body text-sm font-semibold text-ink transition-colors duration-150 hover:border-accent hover:text-accent sm:min-h-10"
        >
          Toda a agenda
        </NuxtLink>
      </div>
    </section>

    <section
      v-if="deadlines.length"
      aria-labelledby="prazos"
      class="flex flex-col gap-3 rounded-[3px] border border-border bg-surface-raised p-4"
    >
      <h2 id="prazos" class="font-pixel text-lg font-bold text-ink">
        {{ deadlineHeading }}
      </h2>
      <ul class="flex flex-col gap-2">
        <li
          v-for="entry in deadlines"
          :key="entry.path"
          class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 font-body text-sm"
        >
          <NuxtLink :to="entry.path" class="font-semibold text-ink underline-offset-4 hover:text-accent hover:underline">
            {{ entry.name }}
          </NuxtLink>
          <span class="tabular-nums text-ink-muted">
            {{ entry.label }}
          </span>
        </li>
      </ul>
    </section>

    <EventsGrid
      v-model:query="query"
      v-model:category="category"
      v-model:format="formatFilter"
      v-model:only-cfp="onlyCfp"
      v-model:only-free="onlyFree"
      v-model:view-mode="viewMode"
      :events="events ?? []"
      :loading="isLoading"
      :error="loadError"
      :retry="refresh"
      :show-archive="false"
      hide-tbd
    />
  </div>
</template>

<script setup lang="ts">
/**
 * One calendar per event form: conferences, meetups and hackathons.
 *
 * The three pages share everything except the filter, the words and the
 * deadline block: a conference highlights the call for papers, a hackathon
 * highlights the registration window, a meetup has neither and says nothing.
 *
 * `kind` is a curated field on every record (shared/event-kind.ts explains how
 * it is decided), so the page filters on the stored value instead of re-deriving
 * it at render — a reader and the `.ics` must never disagree about which
 * calendar an event is on.
 */
import type { EventKind } from '#shared/event-kind'
import type { TechEvent } from '~/types/event'
import { KIND_PAGES } from '#shared/event-kind'
import { useEventFilters } from '~/composables/useEventFilters'
import { useNow } from '~/composables/useNow'
import { formatNumericDate, isEventPast, isEventTbd } from '~/utils/event-time'

const props = defineProps<{ kind: EventKind }>()

const SITE_URL = 'https://palco.dev.br'
const page = computed(() => KIND_PAGES[props.kind])

const { query, category, format: formatFilter, onlyCfp, onlyFree, viewMode } = useEventFilters()

const { data: events, status, error, refresh } = await useAsyncData<TechEvent[]>(
  () => `events:kind:${props.kind}`,
  async () => {
    const rows = await queryCollection('events').all()
    return rows
      .filter((row: { path: string }) => /^\/events\/\d{4}\//.test(row.path))
      .filter((row: { kind?: string | null }) => row.kind === props.kind)
      .map((row: unknown) => row as TechEvent)
  },
  { watch: [() => props.kind] },
)

const isLoading = computed(() => status.value === 'pending')
const loadError = computed(() => error.value?.message ?? null)

const now = useNow()

const stats = computed(() => {
  const upcoming = (events.value ?? []).filter(event => !isEventPast(event, now.value) && !isEventTbd(event))
  const cities = new Set(upcoming.map(event => event.city).filter(Boolean))
  return { upcoming: upcoming.length, cities: cities.size }
})

/**
 * The window a reader has to act on, per form: the call for papers closes for a
 * conference, the registration closes for a hackathon, and a meetup has none —
 * it is first come, first seated.
 */
const deadlineHeading = computed(() =>
  props.kind === 'hackathon' ? 'Inscrições abertas até' : 'Chamadas abertas até',
)

const deadlines = computed(() => {
  const at = now.value.getTime()
  const entries: { path: string, name: string, at: number, label: string }[] = []

  for (const event of events.value ?? []) {
    const window = props.kind === 'hackathon' ? event.tickets : props.kind === 'conference' ? event.c4p : null
    const closing = props.kind === 'hackathon'
      ? event.stages?.find(stage => stage.kind === 'submissions')?.endDate ?? window?.endDate
      : window?.endDate
    if (!closing) continue
    const parsed = Date.parse(closing.length === 10 ? `${closing}T23:59:59-03:00` : closing)
    if (Number.isNaN(parsed) || parsed < at) continue
    entries.push({
      path: event.path,
      name: event.name,
      at: parsed,
      label: formatNumericDate(closing, event.timezone ?? undefined),
    })
  }

  return entries.sort((left, right) => left.at - right.at).slice(0, 6)
})

const icsHref = computed(() => `/ics/tipo/${page.value.slug}.ics`)
const rssHref = computed(() => `/rss/${page.value.slug}.xml`)
const canonical = computed(() => `${SITE_URL}/${page.value.slug}`)

useSeoMeta({
  title: () => `${page.value.label} · palco.dev`,
  description: () => page.value.description,
  ogType: 'website',
  ogSiteName: 'palco.dev',
  ogTitle: () => page.value.title,
  ogDescription: () => page.value.description,
  ogUrl: canonical,
  ogImage: `${SITE_URL}/img/og-default.png`,
  ogImageAlt: () => `palco.dev, ${page.value.label.toLowerCase()} de tecnologia no Brasil`,
  ogLocale: 'pt_BR',
  twitterCard: 'summary_large_image',
})

useHead({
  link: computed(() => [
    { rel: 'canonical', href: canonical.value },
    {
      rel: 'alternate',
      type: 'text/calendar',
      title: `palco.dev · ${page.value.label}`,
      href: icsHref.value,
    },
    {
      rel: 'alternate',
      type: 'application/rss+xml',
      title: `palco.dev · ${page.value.label}`,
      href: rssHref.value,
    },
  ]),
})
</script>
