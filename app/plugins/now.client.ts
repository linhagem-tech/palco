/**
 * Replaces the build's clock with the reader's, as soon as the app is mounted.
 *
 * It has to be after mount, never during setup: the prerendered HTML was
 * produced with the build date, and a first client render that already says
 * "Já aconteceu" where the HTML says "Em 3 dias" is a hydration mismatch.
 * `app:mounted` fires once the markup is claimed, so the correction is a normal
 * reactive update.
 *
 * A page left open has to stay honest too — a tab from yesterday must not keep
 * calling yesterday's event "amanhã" — so it re-reads the clock every minute,
 * and at once when the tab becomes visible or regains focus, which is when a
 * reader comes back to it.
 */

export default defineNuxtPlugin((nuxtApp) => {
  const now = useNow()

  const refresh = () => {
    now.value = new Date()
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') refresh()
  }

  nuxtApp.hook('app:mounted', () => {
    refresh()
    // The app lives as long as the document: the timer dies with the page, and
    // nothing else owns this state, so there is nothing to unregister.
    setInterval(refresh, NOW_REFRESH_MS)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', refresh)
  })
})
