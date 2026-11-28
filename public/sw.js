// Keeps the shell and visited pages on disk:
// - /_astro/ hashed assets: cache-first (immutable).
// - /static/, /link-previews/, and HTML pages: stale-while-revalidate so
//   navigations paint from disk immediately while refreshing in the background.
// - Explicit reloads (Cmd+R / F5) bypass the stale page cache and fetch fresh.
// - Videos use byte-range (206) streaming and are never passed to Cache.put().
const version = "shell-v3"
const immutable = /^\/_astro\//
const refreshing = /^\/(static|link-previews)\//
const nonHtml =
  /\.(xml|json|md|txt|pdf|png|jpe?g|webp|avif|svg|mp4|zip|ico|webmanifest)$/i
const maxImmutableEntries = 200
const maxPageEntries = 60

self.addEventListener("install", () => self.skipWaiting())

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== version)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

async function trimCache(cache, pattern, limit) {
  const keys = await cache.keys()
  const matched = keys.filter((req) => pattern.test(new URL(req.url).pathname))
  if (matched.length <= limit) return
  await Promise.all(
    matched.slice(0, matched.length - limit).map((req) => cache.delete(req)),
  )
}

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET" || request.headers.has("range")) return
  const url = new URL(request.url)
  if (url.origin !== location.origin) return

  const isImmutable = immutable.test(url.pathname)
  const isRefreshing = refreshing.test(url.pathname)
  const isPage =
    !isImmutable &&
    !isRefreshing &&
    !url.search &&
    !nonHtml.test(url.pathname) &&
    (request.mode === "navigate" ||
      (request.headers.get("accept")?.includes("text/html") ?? false))

  if (!isImmutable && !isRefreshing && !isPage) return

  // Normalize HTML page cache keys by pathname so background prefetches
  // and real document navigations share the exact same entry.
  const cacheKey = isPage ? new Request(url.origin + url.pathname) : request
  const forceFresh =
    isPage && (request.cache === "reload" || request.cache === "no-cache")

  event.respondWith(
    caches.open(version).then(async (cache) => {
      const cached = await cache.match(cacheKey)
      if (cached && isImmutable) return cached

      const network = fetch(request)
        .then(async (response) => {
          const validHtml =
            !isPage ||
            (!response.redirected &&
              (response.headers.get("content-type")?.includes("text/html") ??
                false))
          // Only cache complete 200 responses; Cache.put() rejects 206 partial responses.
          if (
            response.status === 200 &&
            response.type === "basic" &&
            validHtml
          ) {
            await cache.put(cacheKey, response.clone())
            if (isImmutable)
              void trimCache(cache, immutable, maxImmutableEntries)
            else if (isPage)
              void trimCache(
                cache,
                {
                  test: (p) =>
                    !immutable.test(p) &&
                    !refreshing.test(p) &&
                    !nonHtml.test(p),
                },
                maxPageEntries,
              )
          }
          return response
        })
        .catch(() => cached)

      if (cached && !forceFresh) {
        event.waitUntil(network)
        return cached
      }
      return network
    }),
  )
})
