// security headers for html responses. the mention embeds load from
// discover and blogroll, and fetch each post's mentions from there
const EMBEDS = 'https://discover.brine.dev https://blogroll.brine.dev'

export const addSecurityHeaders = (res) => {
  if (!res) return res
  const ct = res.headers.get('Content-Type') || ''
  if (!ct.includes('text/html')) return res
  const h = new Headers(res.headers)
  h.set('Content-Security-Policy', `default-src 'self'; script-src 'self' 'unsafe-inline' ${EMBEDS}; style-src 'self' 'unsafe-inline'; img-src * data: blob:; media-src *; connect-src 'self' ${EMBEDS}; frame-src https://www.youtube.com https://player.vimeo.com; frame-ancestors 'none'`)
  h.set('X-Content-Type-Options', 'nosniff')
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  return new Response(res.body, { status: res.status, headers: h })
}
