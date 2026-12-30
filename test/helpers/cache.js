// caches.default as workers gives it, in memory: match and put by url. no
// expiry here (cloudflare honors max-age); tests only care hit or miss
export const makeCache = () => {
  const store = new Map()
  return {
    store,
    match: async req => {
      const hit = store.get(new Request(req).url)
      return hit ? new Response(hit.body, { status: hit.status, headers: hit.headers }) : undefined
    },
    put: async (req, res) => {
      store.set(new Request(req).url, { body: await res.text(), status: res.status, headers: [...res.headers] })
    }
  }
}

// set caches.default for the length of fn, like the workers runtime has it
export const withCache = async (cache, fn) => {
  const before = globalThis.caches
  globalThis.caches = { default: cache }
  try { return await fn() } finally {
    if (before === undefined) delete globalThis.caches
    else globalThis.caches = before
  }
}
