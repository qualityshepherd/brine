import { readFileSync } from 'node:fs'
import { unit as test } from '../testpup.js'
import { addSecurityHeaders } from '../../worker/security.js'

const csp = async (type = 'text/html') =>
  addSecurityHeaders(new Response('x', { headers: { 'Content-Type': type } })).headers.get('Content-Security-Policy')

const directive = (policy, name) => policy.split(';').map(s => s.trim()).find(s => s.startsWith(name + ' '))

// the blogroll embed loads from there and asks there for a post's mentions
test('csp: blogroll.brine.dev can load its embed and fetch mentions', async t => {
  const policy = await csp()
  t.contains(directive(policy, 'script-src'), 'https://blogroll.brine.dev')
  t.contains(directive(policy, 'connect-src'), 'https://blogroll.brine.dev')
})

test('csp: discover stays allowed while both embeds run', async t => {
  const policy = await csp()
  t.contains(directive(policy, 'script-src'), 'https://discover.brine.dev')
  t.contains(directive(policy, 'connect-src'), 'https://discover.brine.dev')
})

test('csp: only html gets security headers', async t => {
  t.is(await csp('application/json'), null)
})

// posts render client-side, so the embed has to wait to be called per post
test('index.html: the blogroll embed loads in manual mode', t => {
  const tag = readFileSync(new URL('../../assets/index.html', import.meta.url), 'utf8').match(/<script[^>]*blogroll\.brine\.dev\/embed\.js[^>]*>/)
  t.ok(tag, 'embed tag present')
  t.contains(tag[0], 'data-manual')
})
