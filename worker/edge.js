// A feed kept per data center, so a reader's poll doesn't rebuild it from the
// database. The worker still runs; a hit just skips D1. Only a 200 is kept,
// for as long as its own max-age says. Copied from blogroll's edge.js.
export const cached = async (req, ctx, make) => {
  const cache = globalThis.caches?.default
  if (!cache) return make()
  const key = new Request(req.url)
  const hit = await cache.match(key)
  if (hit) return hit
  const res = await make()
  if (res.status !== 200) return res
  const put = cache.put(key, res.clone())
  if (ctx?.waitUntil) ctx.waitUntil(put)
  else await put
  return res
}
