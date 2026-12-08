/**
 * The header navigation, as data.
 *
 * The three forms live one level down: a reader who wants meetups does not
 * first want a page explaining that there are three kinds, so `Eventos` is a
 * disclosure with the three calendars inside it and the home page stays on the
 * wordmark. The list is derived from `KIND_PAGES`, so a fourth kind cannot be
 * added without appearing under the same label it carries everywhere else.
 *
 * The seal, the year and the submit link are deliberately absent. Each one is a
 * single destination that the body or the footer already offers — the seal is
 * for organisers and sits there, the year is one archive row, and submitting is
 * an issue template the footer links. A header that lists every page stops
 * being a hierarchy and becomes an index.
 */

import { EVENT_KINDS, KIND_PAGES } from '#shared/event-kind'

export interface NavLeaf {
  label: string
  to: string
  /** True when only the exact path counts as current, as on the home page. */
  exact: boolean
  external?: boolean
}

export interface NavGroup extends NavLeaf {
  children: readonly NavLeaf[]
}

export type NavItem = NavLeaf | NavGroup

/** `true` when the item carries a submenu; a typed guard, not a check on length. */
export function isNavGroup(item: NavItem): item is NavGroup {
  return 'children' in item
}

/** The three calendars, in the order `EVENT_KINDS` declares. */
export const KIND_NAV: readonly NavLeaf[] = EVENT_KINDS.map(kind => ({
  label: KIND_PAGES[kind].label,
  to: `/${KIND_PAGES[kind].slug}`,
  exact: false,
}))

export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Eventos', to: '/', exact: true, children: KIND_NAV },
  { label: 'Calendário', to: '/calendario', exact: false },
  { label: 'Arquivo', to: '/arquivo', exact: false },
  { label: 'Sem data', to: '/sem-data', exact: false },
  { label: 'Sobre', to: '/sobre', exact: false },
]
