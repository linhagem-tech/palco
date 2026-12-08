<template>
  <header class="border-b border-border bg-surface" @keydown.esc="closeAll">
    <div class="mx-auto flex w-full max-w-[1120px] items-center gap-2 px-4 py-2 sm:px-6">
      <NuxtLink
        to="/"
        class="flex min-h-11 items-center gap-2 rounded-sm text-ink transition-colors duration-150 hover:text-accent"
      >
        <BrandSeal :size="24" decorative />
        <BrandWordmark :size="20" />
      </NuxtLink>

      <nav aria-label="Navegação principal" class="ml-auto hidden items-center md:flex">
        <template v-for="item in NAV_ITEMS" :key="item.to">
          <div v-if="isNavGroup(item)" class="relative" data-nav-group>
            <button
              type="button"
              class="inline-flex min-h-11 items-center gap-1.5 rounded-sm px-3 font-pixel text-base text-ink-muted transition-colors duration-150 hover:text-accent"
              :class="isGroupCurrent(item) ? 'text-accent' : undefined"
              :aria-expanded="openGroup === item.label"
              :aria-controls="groupId(item.label)"
              @click="toggleGroup(item.label)"
            >
              {{ item.label }}
              <svg
                width="8"
                height="5"
                viewBox="0 0 8 5"
                fill="currentColor"
                shape-rendering="crispEdges"
                aria-hidden="true"
                focusable="false"
                class="transition-transform duration-150"
                :class="openGroup === item.label ? 'rotate-180' : undefined"
              >
                <path d="M0 0h8L4 4z" />
              </svg>
            </button>

            <ul
              v-show="openGroup === item.label"
              :id="groupId(item.label)"
              class="absolute left-0 top-full z-50 flex min-w-[11rem] flex-col border border-border bg-surface py-1"
            >
              <li v-for="child in item.children" :key="child.to">
                <NuxtLink
                  :to="child.to"
                  class="flex min-h-11 items-center rounded-sm px-3 font-pixel text-base text-ink-muted transition-colors duration-150 hover:text-accent"
                  :class="isCurrent(child) ? 'text-accent' : undefined"
                  :aria-current="isCurrent(child) ? 'page' : undefined"
                >
                  {{ child.label }}
                </NuxtLink>
              </li>
            </ul>
          </div>

          <NuxtLink
            v-else
            :to="item.to"
            class="inline-flex min-h-11 items-center rounded-sm px-3 font-pixel text-base text-ink-muted transition-colors duration-150 hover:text-accent"
            :class="isCurrent(item) ? 'text-accent' : undefined"
            :aria-current="isCurrent(item) ? 'page' : undefined"
            :target="item.external ? '_blank' : undefined"
            :rel="item.external ? 'noopener noreferrer' : undefined"
          >
            {{ item.label }}
          </NuxtLink>
        </template>
      </nav>

      <div class="ml-auto flex items-center gap-1 md:ml-2 md:gap-2">
        <ColorModeSwitch />
        <button
          type="button"
          class="inline-flex h-11 w-11 items-center justify-center rounded-sm border border-border-strong text-ink transition-colors duration-150 hover:text-accent md:hidden"
          :aria-expanded="isMenuOpen"
          aria-controls="mobile-nav"
          :aria-label="isMenuOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação'"
          @click="toggleMenu"
        >
          <svg
            v-if="isMenuOpen"
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="square"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M5 5 15 15M15 5 5 15" />
          </svg>
          <svg
            v-else
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="currentColor"
            shape-rendering="crispEdges"
            aria-hidden="true"
            focusable="false"
          >
            <rect x="3" y="5" width="14" height="2" />
            <rect x="3" y="9" width="14" height="2" />
            <rect x="3" y="13" width="14" height="2" />
          </svg>
        </button>
      </div>
    </div>

    <div v-show="isMenuOpen" id="mobile-nav" class="border-t border-border md:hidden">
      <nav aria-label="Navegação principal" class="mx-auto w-full max-w-[1120px] px-4 py-2 sm:px-6">
        <ul class="flex flex-col">
          <li v-for="item in NAV_ITEMS" :key="item.to">
            <template v-if="isNavGroup(item)">
              <p
                class="px-2 pt-2 font-pixel text-xs tracking-[0.2em] text-ink-muted uppercase"
                :id="`${groupId(item.label)}-mobile`"
              >
                {{ item.label }}
              </p>
              <ul :aria-labelledby="`${groupId(item.label)}-mobile`" class="flex flex-col pl-4">
                <li v-for="child in item.children" :key="child.to">
                  <NuxtLink
                    :to="child.to"
                    class="flex min-h-11 items-center rounded-sm px-2 font-pixel text-base text-ink-muted transition-colors duration-150 hover:text-accent"
                    :class="isCurrent(child) ? 'text-accent' : undefined"
                    :aria-current="isCurrent(child) ? 'page' : undefined"
                  >
                    {{ child.label }}
                  </NuxtLink>
                </li>
              </ul>
            </template>

            <NuxtLink
              v-else
              :to="item.to"
              class="flex min-h-11 items-center rounded-sm px-2 font-pixel text-base text-ink-muted transition-colors duration-150 hover:text-accent"
              :class="isCurrent(item) ? 'text-accent' : undefined"
              :aria-current="isCurrent(item) ? 'page' : undefined"
              :target="item.external ? '_blank' : undefined"
              :rel="item.external ? 'noopener noreferrer' : undefined"
            >
              {{ item.label }}
            </NuxtLink>
          </li>
        </ul>
      </nav>
    </div>
  </header>
</template>

<script setup lang="ts">
import { isNavGroup, NAV_ITEMS, type NavGroup, type NavItem } from '~/utils/nav'

const route = useRoute()
const isMenuOpen = ref(false)
/** Label of the submenu that is open, or null: one at a time, like the mobile menu. */
const openGroup = ref<string | null>(null)

function normalizePath(path: string): string {
  return path.replace(/\/+$/, '') || '/'
}

function isCurrent(item: NavItem): boolean {
  const path = normalizePath(route.path)
  const target = normalizePath(item.to)

  return item.exact ? path === target : path === target || path.startsWith(`${target}/`)
}

/** A group is current when the reader is on one of its pages, never on its own. */
function isGroupCurrent(group: NavGroup): boolean {
  return group.children.some(child => isCurrent(child))
}

/** One id per disclosure, derived from its label so the DOM and the model agree. */
function groupId(label: string): string {
  return `nav-${label.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()}`
}

function toggleMenu(): void {
  isMenuOpen.value = !isMenuOpen.value
}

function closeMenu(): void {
  isMenuOpen.value = false
}

function toggleGroup(label: string): void {
  openGroup.value = openGroup.value === label ? null : label
}

function closeGroups(): void {
  openGroup.value = null
}

function closeAll(): void {
  closeMenu()
  closeGroups()
}

/** A pointer outside the open submenu closes it, as it would in any menu. */
function onPointerDown(event: PointerEvent): void {
  const target = event.target as Element | null
  if (!target?.closest('[data-nav-group]')) closeGroups()
}

watch(openGroup, open => {
  if (open) document.addEventListener('pointerdown', onPointerDown)
  else document.removeEventListener('pointerdown', onPointerDown)
})

onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))

watch(() => route.fullPath, closeAll)
</script>
