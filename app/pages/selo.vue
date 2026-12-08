<template>
  <div class="flex flex-col gap-10">
    <section class="flex flex-col gap-6 border-b border-border pb-10">
      <p class="font-body text-xs font-semibold tracking-[0.2em] text-ink-muted uppercase">
        Para quem organiza
      </p>

      <h1 class="max-w-[20ch] font-pixel text-4xl font-bold leading-[1.1] text-ink sm:text-5xl">
        O selo de origem do seu evento
      </h1>

      <p class="max-w-prose font-body text-base text-ink-muted sm:text-lg">
        Um bloco de <code class="rounded-[2px] bg-surface-raised px-1 py-0.5 text-ink">JSON-LD</code>
        colado na página oficial do evento faz três coisas de uma vez — e nenhuma delas rastreia
        ninguém.
      </p>

      <ul class="flex max-w-prose flex-col gap-2 font-body text-sm text-ink-muted">
        <li>
          <span class="font-semibold text-ink">Prova de controle.</span>
          Quem colou o bloco na página controla aquele site, então o evento deixa de depender
          de a curadoria acreditar no envio.
        </li>
        <li>
          <span class="font-semibold text-ink">Re-verificação sem trabalho.</span>
          A verificação semanal já lê a página oficial e já entende
          <code class="rounded-[2px] bg-surface-raised px-1 py-0.5 text-ink">JSON-LD</code>
          <code class="rounded-[2px] bg-surface-raised px-1 py-0.5 text-ink">Event</code>: com
          o bloco, data e local são lidos do dado, não inferidos do texto.
        </li>
        <li>
          <span class="font-semibold text-ink">Mudança detectada.</span>
          Quando a data muda no bloco, a diferença aparece no relatório antes de virar erro na
          agenda.
        </li>
      </ul>
    </section>

    <section class="flex flex-col gap-4">
      <h2 class="font-pixel text-2xl font-bold text-ink">
        Gere o bloco do seu evento
      </h2>

      <label class="flex max-w-prose flex-col gap-1 font-body text-sm">
        <span class="font-semibold text-ink">Evento</span>
        <select
          v-model="selectedPath"
          class="min-h-11 rounded-[2px] border border-border-strong bg-surface px-3 font-body text-sm text-ink"
        >
          <option value="" disabled>
            Escolha um evento da agenda
          </option>
          <option v-for="entry in options" :key="entry.path" :value="entry.path">
            {{ entry.name }} · {{ entry.startDate ?? 'sem data' }}
          </option>
        </select>
      </label>

      <p v-if="!snippet" class="max-w-prose font-body text-sm text-ink-muted">
        O bloco abaixo é montado no seu navegador a partir do registro publicado; nada é enviado
        para lugar nenhum.
      </p>

      <template v-else>
        <div class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex min-h-11 items-center rounded-[2px] border border-accent bg-accent px-4 font-body text-sm font-semibold text-surface transition-colors duration-150 hover:border-accent-strong hover:bg-accent-strong sm:min-h-10"
              @click="copySnippet"
            >
              {{ copied ? 'Copiado' : 'Copiar bloco' }}
            </button>
            <NuxtLink
              :to="selectedPath"
              class="inline-flex min-h-11 items-center rounded-[2px] border border-border-strong bg-surface px-4 font-body text-sm font-semibold text-ink transition-colors duration-150 hover:border-accent hover:text-accent sm:min-h-10"
            >
              Ver a página do evento
            </NuxtLink>
          </div>

          <pre class="overflow-x-auto rounded-[3px] border border-border bg-surface-raised p-4 font-mono text-xs leading-relaxed text-ink"><code>{{ snippet }}</code></pre>
        </div>

        <p class="max-w-prose font-body text-sm text-ink-muted">
          O bloco pode conviver com o que a sua página já publica; se ela já tem um
          <code class="rounded-[2px] bg-surface-raised px-1 py-0.5 text-ink">Event</code> em
          JSON-LD, o nosso verificador usa o que estiver lá. Se você não pode editar o site,
          um link para a página do evento no palco serve como prova.
        </p>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
/**
 * `/selo`: the discoverable half of the origin badge.
 *
 * The snippet is generated in the browser from the record that is already
 * published, so the page stays static: the build embeds the list, the reader
 * picks an event, and the JSON-LD is assembled locally. Nothing is sent
 * anywhere, and nothing here is an analytics pixel — the badge only ever adds
 * structured data to the organiser's own page.
 */
import type { TechEvent } from '~/types/event'
import { sortEventsForListing } from '~/utils/event-time'

const SITE_URL = 'https://palco.dev.br'

const { data: events } = await useAsyncData<TechEvent[]>(
  'events:selo',
  async () => {
    const rows = await queryCollection('events').all()
    return rows.filter((row: { path: string }) => /^\/events\/\d{4}\//.test(row.path)) as unknown as TechEvent[]
  },
)

const options = computed(() =>
  sortEventsForListing((events.value ?? []).filter(event => event.startDate)).slice(0, 200),
)

const selectedPath = ref('')
const copied = ref(false)

const selected = computed(() => (events.value ?? []).find(event => event.path === selectedPath.value) ?? null)

const attendanceMode = computed(() => {
  const format = selected.value?.format
  if (format === 'online') return 'https://schema.org/OnlineEventAttendanceMode'
  if (format === 'hybrid') return 'https://schema.org/MixedEventAttendanceMode'
  return 'https://schema.org/OfflineEventAttendanceMode'
})

/** Only the fields the schema publishes; a missing value is omitted, not faked. */
function eventJsonLd(): Record<string, unknown> {
  const event = selected.value
  if (!event) return {}

  const place: Record<string, unknown> = { '@type': 'Place' }
  if (event.venue) place.name = event.venue
  const address: Record<string, unknown> = { '@type': 'PostalAddress', addressCountry: event.country ?? 'BR' }
  if (event.city) address.addressLocality = event.city
  if (event.state) address.addressRegion = event.state
  place.address = address

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.name,
    startDate: event.startDate,
    ...(event.endDate ? { endDate: event.endDate } : {}),
    eventAttendanceMode: attendanceMode.value,
    eventStatus: 'https://schema.org/EventScheduled',
    location: place,
    url: `${SITE_URL}${event.path}`,
  }
}

const snippet = computed(() => (selected.value ? JSON.stringify(eventJsonLd(), null, 2) : ''))

async function copySnippet(): Promise<void> {
  if (!snippet.value) return
  try {
    await navigator.clipboard.writeText(snippet.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  }
  catch {
    copied.value = false
  }
}

useSeoMeta({
  title: 'Selo de origem · palco.dev',
  description: 'Gere o bloco JSON-LD que prova que o evento é seu e deixa a verificação do palco.dev automática.',
  ogType: 'website',
  ogSiteName: 'palco.dev',
  ogTitle: 'Selo de origem do seu evento',
  ogDescription: 'Um bloco de JSON-LD na página oficial: prova de controle e verificação automática, sem rastreamento.',
  ogUrl: `${SITE_URL}/selo`,
  ogImage: `${SITE_URL}/img/og-default.png`,
  ogLocale: 'pt_BR',
  twitterCard: 'summary_large_image',
})

useHead({
  link: [{ rel: 'canonical', href: `${SITE_URL}/selo` }],
})
</script>
