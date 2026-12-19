import { unit as test } from '../testpup.js'
import { markdownSlug, pageMarkdown } from '../../worker/seo.js'

const page = { slug: 'blogroll', type: 'page', status: 'published', markdown: '# Blogroll\n\n- https://adactio.com' }

test('markdownSlug: a page path ending in .md names its page', t => {
  t.is(markdownSlug('/blogroll.md'), 'blogroll')
})

test('markdownSlug: nested paths and the repo readme are not pages', t => {
  t.is(markdownSlug('/posts/blogroll.md'), null)
  t.is(markdownSlug('/README.md'), null)
})

test('pageMarkdown: a published page is served as its markdown', async t => {
  const res = pageMarkdown(page)
  t.is(res.status, 200)
  t.ok(res.headers.get('Content-Type').startsWith('text/markdown'))
  t.is(await res.text(), page.markdown)
})

test('pageMarkdown: drafts, posts and missing pages are not found', t => {
  t.is(pageMarkdown({ ...page, status: 'draft' }).status, 404)
  t.is(pageMarkdown({ ...page, type: 'post' }).status, 404)
  t.is(pageMarkdown(null).status, 404)
})
