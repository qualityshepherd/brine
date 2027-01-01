import { unit as test } from '../testpup.js'
import { readFile } from 'node:fs/promises'
import worker from '../../worker/index.js'

// the real index.html, served the way the ASSETS binding would
const assets = {
  fetch: async () => new Response(await readFile(new URL('../../assets/index.html', import.meta.url)), { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
const get = (path, env) => worker.fetch(new Request(`https://brine.dev${path}`), { ASSETS: assets, ...env }, { waitUntil () {} })

test('contact: /contact sends you to the address in wrangler.toml', async t => {
  const res = await get('/contact', { CONTACT_EMAIL: 'hi@brine.dev' })
  t.is(res.status, 302)
  t.is(res.headers.get('location'), 'mailto:hi@brine.dev')
})

test('contact: no address set, no redirect to nowhere', async t => {
  t.is((await get('/contact', {})).status, 404)
})

// getting hammered: CONTACT_EMAIL = "" takes the address off everything, and
// the podcast's address doesn't sneak back in as a fallback
test('contact: blank means no address anywhere, even with a podcast email', async t => {
  const env = { CONTACT_EMAIL: '', PODCAST_EMAIL: 'ping@brine.dev' }
  t.is((await get('/contact', env)).status, 404)
  const html = await (await get('/', env)).text()
  t.falsy(html.includes('rel="me" href="mailto:'), 'no rel=me email')
  t.falsy(html.includes('ping@brine.dev'))
})

test('contact: the homepage\'s rel=me is that same address, for indieauth', async t => {
  const html = await (await get('/', { CONTACT_EMAIL: 'hi@brine.dev' })).text()
  t.truthy(html.includes('<link rel="me" href="mailto:hi@brine.dev">'))
  t.falsy(html.includes('ping@brine.dev'), 'no second copy of the address in the page')
})
