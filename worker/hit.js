// chalk does the classifying. this only skips what isn't a visit and names
// brine.dev's feed routes, which only brine.dev knows
const SKIP_PATHS = [
  '/api', '/assets', '/images', '/index.json', '/uploads'
]

const SKIP_EXTENSIONS = [
  '.avif', '.bak', '.css', '.gif', '.ico', '.gz', '.jpg', '.jpeg', '.js',
  '.map', '.mp3', '.mp4', '.otf', '.pdf', '.png', '.rar', '.svg', '.tar', '.ttf',
  '.webm', '.webp', '.woff', '.woff2', '.zip'
]

export const shouldSkip = (path) => {
  if (SKIP_PATHS.some(p => path.startsWith(p))) return true
  const lower = path.toLowerCase().split('?')[0]
  return SKIP_EXTENSIONS.some(e => lower.endsWith(e))
}

const identifyRssFeed = (path) => {
  if (path.startsWith('/rss/') || (path.startsWith('/assets/rss/') && path.endsWith('.xml'))) {
    return path.split('/').pop().replace('.xml', '')
  }
  return null
}

export async function trackHit (req, env, status) {
  // a fork with no CHALK_URL sends nothing anywhere
  if (!env.CHALK_URL || !env.CHALK_HIT_SECRET) return

  const url = new URL(req.url)
  const path = url.searchParams.get('path') || (url.pathname + (url.search || ''))
  if (path.length > 500) return
  if (req.headers.get('cookie')?.includes('feedi_skip=1')) return

  const ip = req.headers.get('cf-connecting-ip') || ''
  if (!ip) return

  const rssFeed = identifyRssFeed(path)
  if (!rssFeed && shouldSkip(path)) return

  const ua = req.headers.get('user-agent') || ''
  const cf = req.cf || {}

  const referer = req.headers.get('referer') || ''
  let referrer = ''
  try {
    if (referer && new URL(referer).hostname !== new URL(req.url).hostname) referrer = referer
  } catch {}

  await fetch(env.CHALK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hit-secret': env.CHALK_HIT_SECRET },
    body: JSON.stringify({
      domain: env.DOMAIN_NAME,
      path,
      referrer,
      ua,
      ip,
      country: cf.country,
      city: cf.city,
      region: cf.region,
      asn: cf.asn,
      as_organization: cf.asOrganization,
      http_protocol: cf.httpProtocol,
      rss_feed: rssFeed,
      status,
      ts: Date.now(),
      signals: hitSignals(req)
    })
  }).catch(() => {})
}

// what a browser sends opening a page and a script often doesn't, for chalk
// to weigh. all of it is already on the request: no extra fetch, no write
export const hitSignals = (req) => {
  const header = name => req.headers.get(name) || undefined
  const cf = req.cf || {}
  return {
    fetchMode: header('sec-fetch-mode'),
    fetchDest: header('sec-fetch-dest'),
    fetchSite: header('sec-fetch-site'),
    fetchUser: header('sec-fetch-user'),
    lang: header('accept-language'),
    accept: header('accept'),
    encoding: cf.clientAcceptEncoding || header('accept-encoding'),
    clientHints: header('sec-ch-ua'),
    platform: header('sec-ch-ua-platform'),
    upgrade: header('upgrade-insecure-requests'),
    priority: cf.requestPriority || header('priority'),
    tlsVersion: cf.tlsVersion,
    tlsGroup: cf.tlsClientKeyExchangeGroup,
    tlsCiphers: cf.tlsClientCiphersSha1,
    tlsExtensions: cf.tlsClientExtensionsSha1,
    tlsHelloLength: cf.tlsClientHelloLength,
    rtt: cf.clientTcpRtt ?? cf.clientQuicRtt
  }
}
