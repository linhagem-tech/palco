import { describe, expect, it } from 'vitest'

import { isNavGroup, KIND_NAV, NAV_ITEMS } from '../app/utils/nav'
import { EVENT_KINDS, KIND_PAGES } from '../shared/event-kind'

describe('the header navigation', () => {
  it('keeps the seal, the year and the submit link out of the header', () => {
    // Each of the three has a home elsewhere: the footer links the seal and the
    // issue template, the archive lists the year. The header is a hierarchy.
    const destinations = NAV_ITEMS.map(item => item.to)
    expect(destinations).not.toContain('/selo')
    expect(destinations).not.toContain('/events/2027')
    expect(destinations.some(to => to.includes('issues/new'))).toBe(false)
  })

  it('puts the three calendars under Eventos, in the order the kinds declare', () => {
    const eventos = NAV_ITEMS.find(item => item.label === 'Eventos')
    expect(eventos && isNavGroup(eventos)).toBe(true)
    if (!eventos || !isNavGroup(eventos)) return

    expect(eventos.children.map(child => child.label)).toEqual(
      EVENT_KINDS.map(kind => KIND_PAGES[kind].label),
    )
    expect(eventos.children.map(child => child.to)).toEqual(
      EVENT_KINDS.map(kind => `/${KIND_PAGES[kind].slug}`),
    )
  })

  it('derives the children from the kind table instead of restating it', () => {
    expect(KIND_NAV.map(child => child.to)).toEqual(
      EVENT_KINDS.map(kind => `/${KIND_PAGES[kind].slug}`),
    )
  })

  it('gives every item one label and one destination', () => {
    const labels = NAV_ITEMS.map(item => item.label)
    expect(new Set(labels).size).toBe(labels.length)

    for (const item of NAV_ITEMS) {
      const leaves = isNavGroup(item) ? item.children : [item]
      for (const leaf of leaves) {
        expect(leaf.label.trim()).not.toBe('')
        expect(leaf.to.startsWith('/') || /^https:\/\//.test(leaf.to)).toBe(true)
        expect(Boolean(leaf.external)).toBe(!leaf.to.startsWith('/'))
      }
    }
  })
})
