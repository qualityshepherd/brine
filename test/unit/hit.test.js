import { createServer } from 'node:http'
import { unit as test } from '../testpup.js'
import { shouldSkip, trackHit } from '../../worker/hit.js'

test('shouldSkip: skips static extensions', t => { t.ok(shouldSkip('/assets/css/style.css')) })
test('shouldSkip: skips png', t => { t.ok(shouldSkip('/apple-touch-icon.png')) })
test('shouldSkip: skips mp3', t => { t.ok(shouldSkip('/pods/episode.mp3')) })
test('shouldSkip: skips js by extension', t => { t.ok(shouldSkip('/src/app.js')) })
test('shouldSkip: skips js sourcemaps', t => { t.ok(shouldSkip('/src/app.js.map')) })
test('shouldSkip: skips /api paths', t => { t.ok(shouldSkip('/api/posts')) })
test('shouldSkip: does not skip /favicon locally (chalk classifies it centrally)', t => { t.falsy(shouldSkip('/favicon')) })
test('shouldSkip: does not skip /sitemap.xml locally (chalk classifies it centrally)', t => { t.falsy(shouldSkip('/sitemap.xml')) })
test('shouldSkip: skips /uploads paths', t => { t.ok(shouldSkip('/uploads/abc123.png')) })
test('shouldSkip: skips /images paths', t => { t.ok(shouldSkip('/images/cover.jpg')) })
test('shouldSkip: skips /index.json', t => { t.ok(shouldSkip('/index.json')) })
test('shouldSkip: normal path is not skipped', t => { t.falsy(shouldSkip('/')) })
test('shouldSkip: extension check ignores query string', t => { t.ok(shouldSkip('/style.css?v=2')) })

// a real server standing in for chalk, keeping what it was sent
const chalk = async () => {
  const hits = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      hits.push({ secret: req.headers['x-hit-secret'], ...JSON.parse(body) })
      res.end('ok')
    })
  })
  await new Promise(resolve => server.listen(0, resolve))
  return { hits, url: `http://127.0.0.1:${server.address().port}/hit`, close: () => new Promise(resolve => server.close(resolve)) }
}

// chrome opening a page: the headers and connection chalk weighs
const browserVisit = (url) => {
  const req = new Request(url, {
    headers: { 'cf-connecting-ip': '203.0.113.9', 'user-agent': 'Mozilla/5.0', 'sec-fetch-mode': 'navigate', 'accept-language': 'en-US,en;q=0.9', 'sec-ch-ua': '"Chromium";v="131"' }
  })
  Object.defineProperty(req, 'cf', { value: { tlsClientKeyExchangeGroup: 'X25519MLKEM768', clientTcpRtt: 22 } })
  return req
}

// sends one request through trackHit, returns what chalk got
const sendHit = async (req, env = {}, status) => {
  const chalkServer = await chalk()
  try {
    await trackHit(req, { CHALK_URL: chalkServer.url, CHALK_HIT_SECRET: 'secret', DOMAIN_NAME: 'brine.dev', ...env }, status)
    return chalkServer.hits
  } finally { await chalkServer.close() }
}

const visit = (path, headers = { 'cf-connecting-ip': '1.2.3.4' }) => new Request(`https://brine.dev${path}`, { headers })

test('trackHit: forwards raw signal to chalk', async t => {
  const [hit] = await sendHit(visit('/', { 'cf-connecting-ip': '1.2.3.4', 'user-agent': 'Mozilla/5.0' }))
  t.is(hit.secret, 'secret')
  t.is(hit.domain, 'brine.dev')
  t.is(hit.path, '/')
  t.is(hit.ip, '1.2.3.4')
  t.is(hit.ua, 'Mozilla/5.0')
})

test('trackHit: forwards the response status when provided', async t => {
  const [hit] = await sendHit(visit('/nonexistent'), {}, 404)
  t.is(hit.status, 404)
})

test('trackHit: identifies personal rss feed paths', async t => {
  const [hit] = await sendHit(visit('/rss/main.xml'))
  t.is(hit.rss_feed, 'main')
})

test('trackHit: does not forward asset requests', async t => {
  t.is((await sendHit(visit('/assets/css/style.css'))).length, 0)
})

test('trackHit: does nothing without CHALK_HIT_SECRET configured', async t => {
  t.is((await sendHit(visit('/'), { CHALK_HIT_SECRET: undefined })).length, 0)
})

// a fork with no CHALK_URL sends nothing anywhere
test('trackHit: does nothing without CHALK_URL configured', async t => {
  t.is((await sendHit(visit('/'), { CHALK_URL: undefined })).length, 0)
})

test('trackHit: does nothing without a resolvable IP', async t => {
  t.is((await sendHit(visit('/', {}))).length, 0)
})

test('trackHit: respects feedi_skip cookie', async t => {
  t.is((await sendHit(visit('/', { 'cf-connecting-ip': '1.2.3.4', cookie: 'feedi_skip=1' }))).length, 0)
})

// what a browser sends and a script often doesn't, for chalk to weigh
test('trackHit: sends what the browser sent', async t => {
  const [hit] = await sendHit(browserVisit('https://brine.dev/'))
  t.is(hit.signals.fetchMode, 'navigate')
  t.is(hit.signals.lang, 'en-US,en;q=0.9')
  t.is(hit.signals.clientHints, '"Chromium";v="131"')
  t.is(hit.signals.tlsGroup, 'X25519MLKEM768')
  t.is(hit.signals.rtt, 22)
})
