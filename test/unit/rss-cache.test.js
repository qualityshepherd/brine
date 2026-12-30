import { unit as test } from '../testpup.js'
import { handleRss } from '../../worker/rss.js'
import { makeDb } from '../helpers/db.js'
import { makeCache, withCache } from '../helpers/cache.js'

// readers poll every feed all day, and every poll used to read every post.
// a feed is the same for everyone until a post goes up: one build, then copies
const POST = "INSERT INTO posts (slug, title, html, markdown, status, type, date, updated_at, author) VALUES ('hello', 'Hello', '<p>hi</p>', 'hi', 'published', 'post', '2026-12-30', '2026-12-30', 'brine')"

test('rss: a feed is built once, then served from the cache without the database', async t => {
  const db = makeDb()
  db.sqlite.exec(POST)
  const env = { DB: db, DOMAIN_NAME: 'brine.example' }
  await withCache(makeCache(), async () => {
    const first = await handleRss(new Request('https://brine.example/rss/blog'), env, null)
    const built = db.queries
    const second = await handleRss(new Request('https://brine.example/rss/blog'), env, null)
    t.is(db.queries, built)
    t.is(await second.text(), await first.text())
    t.contains(second.headers.get('Content-Type'), 'application/rss+xml')
  })
})

test('rss: each feed is its own copy', async t => {
  const db = makeDb()
  db.sqlite.exec(POST)
  const env = { DB: db, DOMAIN_NAME: 'brine.example' }
  await withCache(makeCache(), async () => {
    await handleRss(new Request('https://brine.example/rss/blog'), env, null)
    const built = db.queries
    await handleRss(new Request('https://brine.example/rss/everything'), env, null)
    t.ok(db.queries > built)
  })
})
