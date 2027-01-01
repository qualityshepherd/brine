import { getRssPosts, getSettings } from './posts.js'
import { cached } from './edge.js'
import { escXml, stripTags, contactEmail } from './utils.js'

const extractFirstImg = (html = '') => {
  const m = html.match(/<img[^>]+src="([^"]+)"/)
  return m ? m[1] : ''
}

const resolveUrl = (url, base) => {
  if (!url) return ''
  if (url.startsWith('http://') || url.startsWith('https://')) return url
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const rfc822 = (dateStr) => {
  const d = dateStr ? new Date(dateStr) : new Date()
  if (isNaN(d)) return rfc822()
  const dd = String(d.getUTCDate()).padStart(2, '0')
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  const ss = String(d.getUTCSeconds()).padStart(2, '0')
  return `${DAYS[d.getUTCDay()]}, ${dd} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${hh}:${mm}:${ss} GMT`
}

// the blog's picture, beside its name in readers (and blogroll)
const channelImage = cfg => {
  const base = `https://${cfg.domain}`
  return cfg.siteImage
    ? `
  <image>
    <url>${escXml(resolveUrl(cfg.siteImage, base))}</url>
    <title>${escXml(cfg.title)}</title>
    <link>${escXml(base)}</link>
  </image>`
    : ''
}

const channelOpen = (cfg, selfUrl) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
  <title>${escXml(cfg.title)}</title>
  <link>https://${escXml(cfg.domain)}</link>
  <description>${escXml(cfg.description)}</description>
  <language>${escXml(cfg.language || 'en-us')}</language>
  <lastBuildDate>${rfc822()}</lastBuildDate>
  <atom:link href="${escXml(selfUrl)}" rel="self" type="application/rss+xml"/>${channelImage(cfg)}`

const podChannelOpen = (cfg, selfUrl) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0">
<channel>
  <title>${escXml(cfg.title)}</title>
  <link>https://${escXml(cfg.domain)}</link>
  <description>${escXml(cfg.description)}</description>
  <language>${escXml(cfg.language || 'en-us')}</language>
  <lastBuildDate>${rfc822()}</lastBuildDate>
  <atom:link href="${escXml(selfUrl)}" rel="self" type="application/rss+xml"/>
  <itunes:author>${escXml(cfg.title)}</itunes:author>
  <itunes:summary>${escXml(stripTags(cfg.description))}</itunes:summary>
  <itunes:explicit>false</itunes:explicit>
  <itunes:category text="${escXml(cfg.podcastCategory || 'Technology')}"/>
  <itunes:image href="${escXml(cfg.image || cfg.siteImage || '')}"/>${cfg.podcastEmail
? `
  <itunes:owner>
    <itunes:name>${escXml(cfg.title)}</itunes:name>
    <itunes:email>${escXml(cfg.podcastEmail)}</itunes:email>
  </itunes:owner>`
: ''}`

const channelClose = () => '\n</channel>\n</rss>'

// readers download the whole file every poll: the newest posts are enough
const FEED_ITEMS = 20

// feed only, never the site: a thank you, and a way to write back
const feedNote = (post, email) => {
  const link = email ? ` <a href="mailto:${email}?subject=${encodeURIComponent(`Re: ${post.title || ''}`)}">Email me</a>` : ''
  return `<hr><p>RSS is the best and so are you!${link}</p>`
}

const postItem = (post, baseUrl, email = '') => {
  const url = `${baseUrl}/posts/${post.slug}`
  const safeHtml = (post.html || '')
    .replace(/<break>/gi, '')
    .replace(/src="(?!https?:\/\/)\/?/g, `src="${baseUrl}/`)
    .replace(/]]>/g, ']]&gt;')
  const summary = post.description || safeHtml.replace(/<[^>]+>/g, '').slice(0, 280)
  // the post's own image only: the site image belongs to the channel
  const imgUrl = resolveUrl(extractFirstImg(safeHtml), baseUrl)
  return `
  <item>
    <title>${escXml(post.title)}</title>
    <link>${url}</link>
    <guid isPermaLink="true">${url}</guid>
    <pubDate>${rfc822(post.date)}</pubDate>
    <description>${escXml(summary)}</description>
    <content:encoded><![CDATA[${safeHtml}${feedNote(post, email)}]]></content:encoded>${imgUrl ? `\n    <media:content url="${escXml(imgUrl)}" medium="image"/>` : ''}${(post.tags || []).map(tag => `\n    <category>${escXml(tag)}</category>`).join('')}
  </item>`
}

const podItem = (post, baseUrl) => {
  const url = `${baseUrl}/posts/${post.slug}`
  const safeHtml = (post.html || '')
    .replace(/<break>/gi, '')
    .replace(/src="(?!https?:\/\/)\/?/g, `src="${baseUrl}/`)
    .replace(/]]>/g, ']]&gt;')
  const audio = post.audioUrl || ''
  const audioUrl = audio.startsWith('http') ? audio : `${baseUrl}${audio.startsWith('/') ? audio : `/${audio}`}`
  const summary = post.description || safeHtml.replace(/<[^>]+>/g, '').slice(0, 280)
  return `
  <item>
    <title>${escXml(post.title)}</title>
    <link>${url}</link>
    <guid isPermaLink="true">${url}</guid>
    <pubDate>${rfc822(post.date)}</pubDate>
    <description>${escXml(summary)}</description>
    <content:encoded><![CDATA[${safeHtml}]]></content:encoded>
    <enclosure url="${escXml(audioUrl)}" length="0" type="audio/mpeg"/>
    <itunes:title>${escXml(post.title)}</itunes:title>
    <itunes:summary>${escXml(stripTags(summary))}</itunes:summary>
    <itunes:explicit>false</itunes:explicit>
  </item>`
}

const buildCfg = (env, settings) => ({
  title: env.SITE_TITLE || 'feedi',
  description: env.SITE_DESCRIPTION || '',
  domain: env.DOMAIN_NAME || '',
  language: 'en-us',
  image: settings.podcastImage || env.PODCAST_IMAGE || '',
  siteImage: settings.siteImage || '',
  podcastCategory: settings.podcastCategory || env.PODCAST_CATEGORY || '',
  podcastEmail: settings.podcastEmail || env.PODCAST_EMAIL || '',
  // where feed readers write back; the podcast's address unless told otherwise
  contactEmail: contactEmail(env, settings.podcastEmail || env.PODCAST_EMAIL || '')
})

// a feed's xml from its posts, newest first
export const feedXml = (path, allPosts, cfg) => {
  const base = `https://${cfg.domain}`
  const selfUrl = `${base}${path}`
  if (path === '/rss/pod') {
    return podChannelOpen(cfg, selfUrl) + allPosts.filter(post => post.audioUrl).map(post => podItem(post, base)).join('') + channelClose()
  }
  // everything: unlisted, every post ever
  const posts = path === '/rss/everything' ? allPosts : (path === '/rss/blog' ? allPosts.filter(post => !post.audioUrl) : allPosts).slice(0, FEED_ITEMS)
  return channelOpen(cfg, selfUrl) + posts.map(post => postItem(post, base, cfg.contactEmail)).join('') + channelClose()
}

// built once per data center, then a copy for 5 minutes: readers poll all day
export const handleRss = async (req, env, ctx) => {
  const path = new URL(req.url).pathname
  if (!['/rss/blog', '/rss/pod', '/rss/all', '/rss/everything'].includes(path)) return null

  return cached(req, ctx, async () => {
    const [settings, allPosts] = await Promise.all([getSettings(env.DB), getRssPosts(env.DB)])
    return new Response(feedXml(path, allPosts, buildCfg(env, settings)), {
      headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' }
    })
  })
}
