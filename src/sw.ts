/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { putInInbox } from './inbox'

declare const self: ServiceWorkerGlobalScope

// Keeps the whole app on the device, so it opens with no connection.
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

// A picture shared from another app. It never leaves the device: this worker answers, not a server.
registerRoute(
  ({ url }) => url.pathname === `${import.meta.env.BASE_URL}share`,
  async ({ request }) => {
    const form = await request.formData()
    const files = form.getAll('photos').filter((f): f is File => f instanceof File && f.type.startsWith('image/'))
    await putInInbox(files)
    return Response.redirect(`${import.meta.env.BASE_URL}#/shared`, 303)
  },
  'POST',
)

// A new version waits until the owner taps Update.
self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting()
})
