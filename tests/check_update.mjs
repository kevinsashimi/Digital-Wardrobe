// Checks that one tap on Update leads to the newest version, whatever was missed. Builds the app three times.
//   NODE_PATH=$(npm root -g) node tests/check_update.mjs
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'

const { chromium } = createRequire(import.meta.url)('playwright')
const folder = await mkdtemp(join(tmpdir(), 'versions-'))
for (const v of ['v1', 'v2', 'v3'])
  await promisify(execFile)('npx', ['vite', 'build', '--outDir', join(folder, v), '--emptyOutDir'], { env: { ...process.env, VITE_VERSION: `version-${v}` } })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' }
/** Each check has a site of its own, so that they can run side by side. */
async function site() {
  const s = { live: 'v1', slow: 0, off: false }
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname.replace('/Digital-Wardrobe/test/', '') || 'index.html'
    if (s.off) return req.socket.destroy()
    if (s.slow) await new Promise((r) => setTimeout(r, s.slow))
    try {
      const body = await readFile(join(folder, s.live, path))
      res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((r) => server.listen(0, r))
  return Object.assign(s, { url: `http://localhost:${server.address().port}/Digital-Wardrobe/test/`, close: () => (server.closeAllConnections(), server.close()) })
}
const browser = await chromium.launch()
const button = (page) => page.getByRole('button', { name: 'Update', exact: true })
const running = (page) => page.evaluate(async () => (await (await fetch(document.querySelector('script[type=module]').src)).text()).match(/version-(v\d)/)[1])

/** An app on version 1 that has downloaded version 2, and is left open */
async function behind() {
  const s = await site()
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  await page.goto(s.url)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  s.live = 'v2'
  await page.reload()
  await button(page).waitFor()
  assert.equal(await running(page), 'v1')
  return { s, page, context }
}
async function tap(page) {
  await Promise.all([page.waitForEvent('load', { timeout: 45_000 }), button(page).click()])
  await page.getByText('Start with a few clothes').waitFor()
}

const checks = {
  'one tap leads to the newest version, though another was downloaded before': async () => {
    const { s, page, context } = await behind()
    s.live = 'v3'
    s.slow = 400
    await button(page).click()
    await page.getByText('Getting the latest version.').waitFor()
    assert(await page.getByRole('button', { name: 'Updating' }).isDisabled())
    await page.waitForEvent('load', { timeout: 45_000 })
    s.slow = 0
    assert.equal(await running(page), 'v3')
    await page.waitForTimeout(2500)
    assert.equal(await button(page).count(), 0, 'and it does not ask again')
    await context.close()
    s.close()
  },
  'without anything newer it is just as quick': async () => {
    const { s, page, context } = await behind()
    const began = Date.now()
    await tap(page)
    assert.equal(await running(page), 'v2')
    assert(Date.now() - began < 5000)
    await context.close()
    s.close()
  },
  'without a connection it uses the version it has': async () => {
    const { s, page, context } = await behind()
    s.live = 'v3'
    s.off = true
    await tap(page)
    assert.equal(await running(page), 'v2')
    await context.setOffline(true)
    await page.reload()
    await page.getByText('Start with a few clothes').waitFor()
    await context.close()
    s.close()
  },
  'when the site does not answer, it stops waiting': async () => {
    const { s, page, context } = await behind()
    s.live = 'v3'
    s.slow = 60_000
    const began = Date.now()
    await tap(page)
    assert.equal(await running(page), 'v2')
    assert(Date.now() - began < 14_000, `took ${Date.now() - began} ms`)
    await context.close()
    s.close()
  },
}
await Promise.all(
  Object.entries(checks).map(([name, work]) =>
    work().then(() => console.log(`OK    ${name}`), (e) => ((process.exitCode = 1), console.log(`FAIL  ${name}\n${e.message}`))),
  ),
)
await browser.close()
await rm(folder, { recursive: true, force: true })
if (!process.exitCode) console.log('ALL OK')
process.exit()
