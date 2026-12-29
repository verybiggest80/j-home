// 讓 APP 沒網路也打得開。帳目資料由 Firebase 自己存，這裡只存畫面程式。
const CACHE = 'shell-v1'
const HOME = new URL('./', self.location).href
self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil((async () => {
    const page = await fetch(HOME, { cache: 'no-cache' })
    const files = [...(await page.clone().text()).matchAll(/"\.\/(assets\/[^"]+)"/g)].map((m) => HOME + m[1])
    const cache = await caches.open(CACHE)
    await cache.put(HOME, page)
    await cache.addAll(files)
  })())
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  const save = (key, res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))) }
    return res
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => save(HOME, r)).catch(async () => (await caches.match(HOME)) ?? Response.error()))
  } else if (url.pathname.includes('/assets/')) {
    // 檔名帶版本，內容不會變，先用存好的
    e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((r) => save(e.request, r))))
  } else {
    e.respondWith(fetch(e.request).then((r) => save(e.request, r)).catch(async () => (await caches.match(e.request)) ?? Response.error()))
  }
})
