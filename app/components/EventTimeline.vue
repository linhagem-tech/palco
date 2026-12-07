<template>
  <ol class="timeline relative flex list-none flex-col gap-6 pl-6">
    <TimelineItem
      v-if="event.c4p"
      :date="event.c4p.startDate"
      :end-date="event.c4p.endDate"
      title="Chamada de trabalhos"
      :active="c4pActive"
    >
      <template #description>
        <p class="mb-1">
          {{ c4pStateLabel }}
        </p>
        <a
          v-if="c4pActive && c4pHref"
          :href="c4pHref"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex min-h-11 items-center font-body text-sm font-semibold text-accent transition-colors duration-150 hover:text-accent-strong sm:min-h-10"
        >
          Enviar proposta
          <span class="sr-only">(abre em nova aba)</span>
        </a>
      </template>
    </TimelineItem>

    <TimelineItem
      v-for="(stage, index) in event.stages ?? []"
      :key="`${stage.kind}-${index}`"
      :date="stage.startDate"
      :end-date="stage.endDate"
      :timezone="event.timezone"
      :title="stage.kind === 'submissions' ? 'Submissões' : 'Final'"
      :active="stageStates[index] === 'active'"
    >
      <template #description>
        <p v-if="stage.startDate && !isDateOnlyValue(stage.startDate)">{{ formatEventDateTime(stage.startDate, event.timezone) }}</p>
        <p v-if="stage.endDate && !isDateOnlyValue(stage.endDate) && stage.endDate !== stage.startDate">Até {{ formatEventDateTime(stage.endDate, event.timezone) }}</p>
        <p v-if="stage.location">{{ stage.location }}</p>
        <a v-if="sanitizeExternalUrl(stage.url)" :href="sanitizeExternalUrl(stage.url) ?? undefined" target="_blank" rel="noopener noreferrer" class="font-semibold text-accent hover:text-accent-strong">Detalhes<span class="sr-only"> (abre em nova aba)</span></a>
      </template>
    </TimelineItem>

    <TimelineItem
      v-if="hasTickets"
      :date="event.tickets?.startDate"
      :end-date="event.tickets?.endDate"
      title="Ingressos"
      :active="ticketsActive"
    >
      <template #description>
        <p class="mb-1 tabular-nums">
          {{ priceLabel }}
        </p>
        <p class="mb-1">
          {{ ticketStateLabel }}
        </p>
        <a
          v-if="ticketsHref"
          :href="ticketsHref"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex min-h-11 items-center font-body text-sm font-semibold text-accent transition-colors duration-150 hover:text-accent-strong sm:min-h-10"
        >
          Ver ingressos
          <span class="sr-only">(abre em nova aba)</span>
        </a>
      </template>
    </TimelineItem>

    <TimelineItem
      :date="event.startDate"
      :end-date="event.endDate"
      :timezone="event.timezone"
      :title="event.name"
      :active="ongoing"
    >
      <template #description>
        <p>{{ placeLabel }}</p>
      </template>
    </TimelineItem>
  </ol>
</template>

<script setup lang="ts">
/**
 * Event timeline (DESIGN.md §2): sticky inside the event page column, dates in
 * pixel type with tabular numerals, and every external link sanitized here so a
 * placeholder URL can never render as an anchor.
 */
import type { TechEvent } from '~/types/event'
import { useNow } from '~/composables/useNow'
import {
  formatEventDateTime,
  formatPrice,
  getStageWindowState,
  getTicketStatus,
  isC4pActive,
  isEventOngoing,
  sanitizeExternalUrl,
  type TicketStatus,
} from '~/utils/event-time'

const props = defineProps<{
  event: TechEvent
}>()

// The reader's clock: "acontecendo agora" and "vendas encerradas" must expire
// on the reader's calendar, not on the deploy's.
const now = useNow()

const TICKET_STATES: Record<TicketStatus, string> = {
  free: 'Entrada gratuita',
  upcoming: 'Vendas abrem em breve',
  available: 'Ingressos à venda',
  sold_out: 'Ingressos esgotados',
  closed: 'Vendas encerradas',
  tbd: 'Vendas a definir',
  none: 'Vendas não informadas',
}

const c4pHref = computed(() => sanitizeExternalUrl(props.event.c4p?.url))
const ticketsHref = computed(() => sanitizeExternalUrl(props.event.tickets?.url))

const c4pActive = computed(() => isC4pActive(props.event.c4p, now.value, props.event.timezone ?? undefined))
const ongoing = computed(() => isEventOngoing(props.event, now.value))
const c4pStateLabel = computed(() =>
  c4pActive.value ? 'Recebendo propostas' : 'Submissões encerradas',
)

const stageStates = computed(() => (props.event.stages ?? []).map(stage => getStageWindowState(stage, now.value, props.event.timezone ?? undefined)))
const hasTickets = computed(() => Boolean(props.event.tickets || props.event.price) && !(props.event.stages?.length && !props.event.tickets?.startDate && !props.event.tickets?.endDate))
const isDateOnlyValue = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)

const ticketStatus = computed<TicketStatus>(() => getTicketStatus(props.event, now.value))
const ticketsActive = computed(() =>
  ticketStatus.value === 'available' || ticketStatus.value === 'sold_out',
)
const ticketStateLabel = computed(() => TICKET_STATES[ticketStatus.value])
const priceLabel = computed(() => formatPrice(props.event))

const placeLabel = computed(() => {
  const place = [props.event.city, props.event.venue].filter(Boolean).join(' · ')
  if (place) return place
  if (props.event.format === 'online') return 'Evento online'
  return 'Local a definir'
})
</script>

<style scoped>
/* Rail at 2 px in the strong border token, so the timeline reads as a drawn
   element instead of a faint rule. The marker sits at -24 px because the list
   pads 24 px on the left (see TimelineItem's positioning contract). */
.timeline::before {
  content: '';
  position: absolute;
  top: 6px;
  bottom: 6px;
  left: 3px;
  width: 2px;
  background-color: var(--border-strong);
}

:deep(.timeline-item) {
  position: relative;
}

:deep(.timeline-marker) {
  position: absolute;
  top: 8px;
  left: -25px;
  width: 10px;
  height: 10px;
  background-color: var(--surface);
  border: 2px solid var(--border-strong);
}

:deep(.timeline-marker[data-active='true']) {
  background-color: var(--accent);
  border-color: var(--accent);
}
</style>
