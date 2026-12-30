import { test as nodeTest, after } from 'node:test'
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer'
import fs from 'node:fs/promises'
import path from 'node:path'

// https://github.com/qualityshepherd/testpup

const anyError = () => true

function assertDsl (t) {
  t.is = (actual, expected, msg) => assert.strictEqual(actual, expected, msg)
  t.not = (actual, expected, msg) => assert.notStrictEqual(actual, expected, msg)
  t.deepEqual = (actual, expected, msg) => assert.deepStrictEqual(actual, expected, msg)
  t.ok = (val, msg) => assert.ok(val, msg)
  t.truthy = t.ok
  t.falsy = (val, msg) => assert.ok(!val, msg)
  t.match = (text, re, msg) => assert.match(text, re, msg)
  // a string is your message; a regex, class or function is what it must throw.
  // node reads a lone string as both, and errors when they're the same
  t.throws = (fn, expected, msg) => typeof expected === 'string'
    ? assert.throws(fn, anyError, expected)
    : assert.throws(fn, expected ?? anyError, msg)
  t.throwsAsync = (promise, expected, msg) => typeof expected === 'string'
    ? assert.rejects(promise, anyError, expected)
    : assert.rejects(promise, expected ?? anyError, msg)
  t.pass = () => {}
  t.fail = (msg) => assert.fail(msg)
  t.contains = (hay, needle, msg) => {
    assert.ok(hay?.includes(needle), msg || `Expected "${hay}" to contain "${needle}"`)
  }
}

function puppeteerDsl (t, page, browser) {
  Object.assign(t, {
    page,
    browser,
    goto: (url) => page.goto(url),
    url: () => page.url(),
    eval: (fn, ...args) => page.evaluate(fn, ...args),
    wait: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
    // waits till you could see it, not just till it's in the page
    waitFor: (sel, opts) => page.waitForSelector(sel, { visible: true, ...opts }),
    waitForNav: (opts) => page.waitForNavigation({ waitUntil: 'networkidle2', ...opts }),
    type: async (sel, txt) => { await page.waitForSelector(sel, { visible: true }); await page.type(sel, txt) },
    // a locator waits till it's visible, on screen, holding still and enabled,
    // and tries again if the page swaps it out mid-click
    waitAndClick: async (sel, opts = {}) => {
      const locator = page.locator(sel).setVisibility('visible')
      await (opts.timeout ? locator.setTimeout(opts.timeout) : locator).click()
    },
    exists: (sel) => page.$(sel).then(el => !!el),
    count: (sel) => page.$$eval(sel, els => els.length),
    getText: (sel) => page.$eval(sel, el => el.textContent),
    hasClass: (sel, cls) => page.$eval(sel, (el, className) => el.classList.contains(className), cls),
    refresh: () => page.reload({ waitUntil: 'networkidle0' }),
    inDom: async (sel) => { try { return !!(await page.$(sel)) } catch { return false } },
    isVisible: async (sel) => {
      try {
        const el = await page.$(sel)
        if (!el) return false
        return await page.$eval(sel, el => {
          const style = window.getComputedStyle(el)
          return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetParent !== null
        })
      } catch { return false }
    }
  })
}

export { before, after, beforeEach, afterEach, test } from 'node:test'

// one browser per test file, started on first use. each test gets its own
// incognito context: its own cookies, storage and cache, without a launch
let shared
const browserFor = options => (shared ??= puppeteer.launch({
  headless: options.headless ?? (process.env.HEADLESS !== '0'),
  slowMo: options.slowMo ?? (process.env.SLOWMO ? Number(process.env.SLOWMO) : 0),
  args: ['--no-sandbox']
}))
// closes it when the file's done. a suite that closed it already is fine
after(async () => { if (shared) await (await shared).close().catch(() => {}) })

export async function launchBrowser (options = {}) {
  const browser = await browserFor(options)
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  page.on('dialog', dialog => dialog.dismiss())
  page.setDefaultTimeout(options.timeout ?? 10000)
  const t = { context, close: () => context.close() }
  assertDsl(t)
  puppeteerDsl(t, page, browser)
  return t
}

export function unit (name, testFn) {
  return nodeTest(name, async (t) => {
    assertDsl(t)
    await testFn(t)
  })
}

// yellow, unless color is off. the test runs in a child process that can't
// see your terminal, so NO_COLOR is how to say no
const yellow = text => process.env.NO_COLOR || process.env.NODE_DISABLE_COLORS ? text : `\x1b[33m${text}\x1b[39m`

// a failed try runs again, up to retries more times. a pass after a fail still
// passes, so the run keeps rolling, but it says it was flaky and why
export async function withRetries (run, { retries = 2, retryDelay = 1000, onFlaky = () => {} } = {}) {
  let lastError
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await run(attempt === retries)
      if (lastError) onFlaky(`⚠ flaky: passed on try ${attempt + 1} of ${retries + 1}. last fail: ${lastError.message}`)
      return
    } catch (err) {
      lastError = err
      if (attempt === retries) throw err
      await new Promise(resolve => setTimeout(resolve, retryDelay))
    }
  }
}

export const screenshotName = (name, now) =>
  `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${now}.png`

export function e2e (name, testFn, options = {}) {
  return nodeTest(name, async (node) => {
    await withRetries(async (lastTry) => {
      const t = await launchBrowser(options)
      try {
        await testFn(t)
      } catch (err) {
        if (lastTry) {
          const errDir = path.join(process.cwd(), 'test/errors')
          await fs.mkdir(errDir, { recursive: true })
          await t.page.screenshot({ path: path.join(errDir, screenshotName(name, Date.now())), fullPage: true }).catch(() => {})
        }
        throw err
      } finally {
        await t.close()
      }
    }, { retries: options.retries, retryDelay: options.retryDelay, onFlaky: msg => node.diagnostic(yellow(msg)) })
  })
}
