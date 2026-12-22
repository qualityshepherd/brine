import { unit as test } from '../testpup.js'
import { feedXml } from '../../worker/rss.js'

const cfg = { title: 'brine.dev', description: 'd', domain: 'brine.dev', contactEmail: 'ping@brine.dev' }
const posts = n => Array.from({ length: n }, (_, i) => ({
  slug: `p${i}`,
  title: `Post & ${i}`,
  html: `<p>words ${i}</p>`,
  date: new Date(Date.UTC(2026, 11, 1) - i * 86400000).toISOString()
}))
const items = xml => xml.match(/<item>/g)?.length || 0

// readers poll the whole file every time: the blog feeds carry the latest 20
test('rss feed: blog and all carry the newest 20 posts', t => {
  t.is(items(feedXml('/rss/blog', posts(30), cfg)), 20)
  t.is(items(feedXml('/rss/all', posts(30), cfg)), 20)
  t.match(feedXml('/rss/blog', posts(30), cfg), /\/posts\/p0</)
})

// podcast apps use the feed as the archive: every episode stays
test('rss feed: the podcast keeps every episode', t => {
  const eps = posts(30).map(p => ({ ...p, audioUrl: `/audio/${p.slug}.mp3` }))
  t.is(items(feedXml('/rss/pod', eps, cfg)), 30)
})

// unlisted: the whole blog and podcast, for a reader or a backup
test('rss feed: everything carries every post', t => {
  const eps = posts(30).map((p, i) => i % 2 ? { ...p, audioUrl: `/audio/${p.slug}.mp3` } : p)
  t.is(items(feedXml('/rss/everything', eps, cfg)), 30)
})

// in the feed only: a note, and an email link with the post in the subject
test('rss feed: each post ends with a note and an email me link', t => {
  const xml = feedXml('/rss/blog', posts(1), cfg)
  t.match(xml, /RSS is the best and so are you!/)
  t.match(xml, /<a href="mailto:ping@brine\.dev\?subject=Re%3A%20Post%20%26%200">Email me<\/a>/)
})

test('rss feed: no contact email, the note stays and the link goes', t => {
  const xml = feedXml('/rss/blog', posts(1), { ...cfg, contactEmail: '' })
  t.match(xml, /RSS is the best and so are you!/)
  t.falsy(xml.includes('mailto:'))
})

test('rss feed: podcast episodes get no note', t => {
  const eps = posts(1).map(p => ({ ...p, audioUrl: '/audio/x.mp3' }))
  t.falsy(feedXml('/rss/pod', eps, cfg).includes('RSS is the best'))
})

// the feed's picture: what readers (and blogroll) show beside the blog
test('rss feed: the site image is the channel image', t => {
  const xml = feedXml('/rss/blog', posts(1), { ...cfg, siteImage: '/images/me.jpg' })
  t.match(xml, /<channel>[\s\S]*<image>\s*<url>https:\/\/brine\.dev\/images\/me\.jpg<\/url>\s*<title>brine\.dev<\/title>\s*<link>https:\/\/brine\.dev<\/link>\s*<\/image>[\s\S]*<item>/)
})

test('rss feed: no site image, no channel image', t => {
  t.falsy(feedXml('/rss/blog', posts(1), cfg).includes('<image>'))
})

// the site image is the blog's picture, not every post's: a post without an
// image of its own sends none, so readers don't show the logo under it
test('rss feed: a post with no image of its own gets no media image', t => {
  const xml = feedXml('/rss/blog', posts(1), { ...cfg, siteImage: '/images/me.jpg' })
  t.falsy(xml.includes('<media:content'))
})

test('rss feed: a post with an image sends that one', t => {
  const withImage = posts(1).map(post => ({ ...post, html: '<p>words</p><img src="/images/fences.jpg">' }))
  t.match(feedXml('/rss/blog', withImage, { ...cfg, siteImage: '/images/me.jpg' }), /<media:content url="https:\/\/brine\.dev\/images\/fences\.jpg" medium="image"\/>/)
})
