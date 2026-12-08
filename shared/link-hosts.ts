/** Hosts that aggregate events rather than represent their organisers. */
export const AGGREGATOR_HOSTS = ['divulga.dev', 'raw.githubusercontent.com', 'agenda-tech-brasil'] as const

/**
 * Aggregators that live on a shared host, where only the repository path says
 * whose data it is. GitHub serves every project, so `github.com` cannot be an
 * aggregator by hostname alone: the PR radar reads the submission queue of the
 * `agenda-tech-brasil` repository (`<repo>/pull/<n>.diff`), which is that
 * community's list of events, never the event's own site.
 */
const AGGREGATOR_PATHS: Record<string, readonly string[]> = {
  'github.com': ['/agenda-tech-brasil/'],
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  }
  catch {
    return ''
  }
}

/** Aggregator pages are useful provenance, but not reader-facing event links. */
export function isAggregatorUrl(url: string | null | undefined): boolean {
  if (!url) return false
  const host = hostOf(url)
  if (AGGREGATOR_HOSTS.some(entry => host === entry || host.endsWith(`.${entry}`))) return true

  // Own keys only: `host` is attacker-controlled, and `AGGREGATOR_PATHS['constructor']`
  // or `['__proto__']` would hand back a prototype member instead of a path list.
  if (!Object.hasOwn(AGGREGATOR_PATHS, host)) return false
  const prefixes = AGGREGATOR_PATHS[host]
  if (!prefixes) return false

  let pathname: string
  try {
    pathname = new URL(url).pathname.toLowerCase()
  }
  catch {
    return false
  }
  return prefixes.some(prefix => pathname.startsWith(prefix))
}

/**
 * `divulga.dev` is provenance the curator needs, not a credit a reader should be
 * given: the operator asked for that list to be invisible, not for every
 * aggregator to lose its attribution. A community list such as
 * `agenda-tech-brasil` keeps naming the source of its facts. Used by
 * `normalize.ts` when the generated body credits providers.
 */
const DIVULGA_PROVIDER = 'divulga.dev'

export function isDivulgaProvider(provider: string | null | undefined): boolean {
  if (!provider) return false
  const name = provider.trim().toLowerCase().replace(/^www\./, '')
  return name === DIVULGA_PROVIDER || name.endsWith(`.${DIVULGA_PROVIDER}`)
}
