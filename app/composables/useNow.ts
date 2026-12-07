/**
 * The reader's clock, shared by every component that asks whether something is
 * past, open or still to come.
 *
 * A static build bakes its own build date into the HTML: the payload carries
 * `events:listing-now`, so a deploy on the 3rd keeps calling the 4th "amanhã"
 * until the next deploy. The build date is the right first value — it is what
 * the prerendered HTML says, so hydration matches — and the browser's clock
 * takes over immediately after mount (see `plugins/now.client.ts`).
 *
 * Pass `now.value` into the date helpers instead of letting them call
 * `new Date()`: a default argument is read once, inside a computed that never
 * invalidates again, which is how a CFP badge stayed "aberto" after the closing
 * date.
 */

/** How often a standing page re-reads the clock. Coarser than a minute would
 * leave "hoje" wrong across midnight for up to that interval. */
export const NOW_REFRESH_MS = 60_000

export const NOW_STATE_KEY = 'events:listing-now'

export function useNow(): Ref<Date> {
  return useState<Date>(NOW_STATE_KEY, () => new Date())
}
