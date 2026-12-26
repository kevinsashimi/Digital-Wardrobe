// Uses the built app the way its owner would, in a real browser.
//   NODE_PATH=$(npm root -g) npm run check
// Needs Playwright with Chromium. Set SHOTS=<folder> to keep screenshots.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { readFile, rm } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'

const { chromium } = createRequire(import.meta.url)('playwright')
const run = promisify(execFile)
const build = (dir, env) =>
  run('npx', ['vite', 'build', '--outDir', dir, '--emptyOutDir'], { env: { ...process.env, ...env } })
await build('dist-check/test1', { VITE_CHANNEL: 'test', VITE_VERSION: 'one' })
await build('dist-check/test2', { VITE_CHANNEL: 'test', VITE_VERSION: 'two' })
await build('dist-check/real', { VITE_CHANNEL: 'real', VITE_VERSION: 'one' })

// Serves the folders as GitHub Pages does.
let current = 'test1'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const server = createServer(async (req, res) => {
  const [, channel, path] = new URL(req.url, 'http://x').pathname.match(/^\/Digital-Wardrobe\/(test|app)\/(.*)$/) ?? []
  try {
    const file = join('dist-check', channel === 'app' ? 'real' : current, path || 'index.html')
    const body = await readFile(file)
    res.writeHead(req.method === 'GET' ? 200 : 405, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((r) => server.listen(0, r))
const site = `http://localhost:${server.address().port}/Digital-Wardrobe`

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
const page = await context.newPage()
page.setDefaultTimeout(4000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text()) && errors.push(m.text()))
page.on('dialog', (d) => d.accept())

const shot = async (name) => process.env.SHOTS && page.waitForTimeout(150).then(() => page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }))
const step = async (name, work) => {
  try {
    await work()
    console.log(`OK    ${name}`)
  } catch (e) {
    await page.screenshot({ path: 'dist-check/failed.png' })
    console.log(`FAIL  ${name}\n${e.message}\n${errors.join('\n')}`)
    process.exitCode = 1
    throw e
  }
}
const button = (name) => page.getByRole('button', { name, exact: true })
const names = () => page.locator('.grid .name').allTextContents()

/** Draws a stand-in garment, larger than the app stores. */
async function picture(name, cloth, back, type = 'image/png') {
  const url = await page.evaluate(([cloth, back, type]) => {
    const c = Object.assign(document.createElement('canvas'), { width: 2400, height: 3000 })
    const x = c.getContext('2d')
    if (back) { x.fillStyle = back; x.fillRect(0, 0, 2400, 3000) }
    x.fillStyle = cloth
    x.fill(new Path2D('M900 500 300 850l250 480 200-90v1300h900V1240l200 90 250-480-600-350c-120 200-480 200-600 0Z'))
    return c.toDataURL(type)
  }, [cloth, back, type])
  return { name, mimeType: type, buffer: Buffer.from(url.split(',')[1], 'base64') }
}
const choose = async (trigger, files) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), trigger.click()])
  await chooser.setFiles(files)
}

try {
  await step('opens empty and becomes ready for offline use', async () => {
    await page.goto(`${site}/test/`)
    await page.getByText('Start with a few clothes').waitFor()
    await page.evaluate(() => navigator.serviceWorker.ready)
    await shot('1-empty')
  })

  const photos = [
    await picture('navy.png', '#27365e', '#b9a88f'),
    await picture('red.png', '#b5342f', '#8c8f96'),
    await picture('green.png', '#53704a', '#c9c3b8'),
  ]
  await step('adds several photos at once, and reports one it cannot read', async () => {
    await choose(button('Add photos'), [...photos, { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no') }])
    await page.getByText('broken.jpg: This picture could not be read').waitFor()
    assert.equal(await page.locator('.grid li').count(), 3)
  })

  await step('stores shrunken copies', async () => {
    const sizes = await page.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const all = db.transaction('images').objectStore('images').getAll()
      const rows = await new Promise((r) => (all.onsuccess = () => r(all.result)))
      db.close()
      return Promise.all(rows.map(async (r) => (await createImageBitmap(r.blob)).height))
    })
    assert.deepEqual(sizes.sort((a, b) => a - b), [480, 480, 480, 1600, 1600, 1600])
  })

  await step('asks for the category, then the details, for each new item', async () => {
    await page.getByText('Continue').click()
    await page.getByText('2 more').waitFor()
    await shot('2-sort')
    await button('Shoes').click() // a wrong tap, corrected on the same screen
    await button('Next item').waitFor()
    await button('Tops').click()
    await button('Navy').click()
    await button('Plain').click()
    await button('Casual').click()
    await button('Light').click()
    await shot('2-details')
    await button('Next item').click()
    await page.getByText('1 more').waitFor()
    await button('Bottoms').click()
    await button('Next item').click()
    await page.getByText('What is this?').waitFor()
    await button('Outerwear').click()
    assert.equal(await button('Navy').getAttribute('aria-pressed'), 'false', 'details start empty for the next item')
    await button('Done').click()
    await page.getByText('3 items').waitFor()
    assert.deepEqual((await names()).sort(), ['Bottoms', 'Navy top', 'Outerwear'])
  })

  await step('edits a garment and keeps it after a reload', async () => {
    await page.getByRole('link', { name: 'Navy top' }).click()
    await page.getByLabel('Name').fill('Navy tee')
    await button('Sport').click()
    await page.getByLabel('Good in the rain').check()
    await page.waitForTimeout(150) // a save takes a few milliseconds
    await page.reload()
    assert.equal(await page.getByLabel('Name').inputValue(), 'Navy tee')
    for (const b of ['Tops', 'Navy', 'Plain', 'Casual', 'Sport', 'Light'])
      assert.equal(await button(b).getAttribute('aria-pressed'), 'true', b)
    assert(await page.getByLabel('Good in the rain').isChecked())
    await shot('3-garment')
  })

  await step('filters by category, colour, occasion and missing details', async () => {
    await button('Back').click()
    await button('Bottoms').click()
    await page.getByText('1 item', { exact: true }).waitFor()
    await button('All').click()
    await button('Filter').click()
    await button('Navy').click()
    await page.getByText('1 item', { exact: true }).waitFor()
    assert.deepEqual(await names(), ['Navy tee'])
    await button('Work').click()
    await page.getByText('0 items').waitFor()
    await button('Clear filters').click()
    await page.getByRole('button', { name: /Missing details/ }).click()
    await page.getByText('2 items').waitFor()
    await shot('4-filters')
    await button('Clear filters').click()
    await page.getByText('3 items').waitFor()
  })

  await step('imports a flat-lay, compares, rejects, then accepts', async () => {
    const clearCut = await picture('flat.png', '#27365e', null)
    await page.getByRole('link', { name: 'Navy tee' }).click()
    await choose(button('Import flat-lay'), clearCut)
    await page.getByText('Is it the same garment?').waitFor()
    await shot('5-compare')
    await button('Reject').click()
    await choose(button('Import flat-lay'), clearCut)
    await button('Use flat-lay').click()
    await page.getByText('Change the flat-lay').waitFor()
    // A see-through background must become white, not black.
    const corner = await page.locator('.big.flat img').evaluate(async (img) => {
      await img.decode()
      const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')
      c.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1)
      return [...c.getImageData(0, 0, 1, 1).data]
    })
    assert.deepEqual(corner, [255, 255, 255, 255])
    const left = await page.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const count = db.transaction('images').objectStore('images').count()
      const n = await new Promise((r) => (count.onsuccess = () => r(count.result)))
      db.close()
      return n
    })
    assert.equal(left, 8, 'rejected pictures are not left behind')
  })

  await step('works with no connection: opens, adds, edits', async () => {
    await context.setOffline(true)
    await page.goto(`${site}/test/`)
    await page.getByText('3 items').waitFor()
    await choose(button('Add photos'), await picture('coat.png', '#444', '#ddd'))
    await page.getByText('What is this?').waitFor()
    await button('Outerwear').click()
    await button('Done').click()
    await page.getByText('4 items').waitFor()
    await page.waitForFunction(() => [...document.querySelectorAll('.pic img')].length === 4 && [...document.querySelectorAll('.pic img')].every((i) => i.naturalWidth))
    await shot('6-wardrobe-offline')
  })

  await step('receives a picture shared from another app, offline', async () => {
    await page.evaluate(async (bytes) => {
      const form = Object.assign(document.createElement('form'), { method: 'POST', enctype: 'multipart/form-data', action: 'share' })
      const input = Object.assign(document.createElement('input'), { type: 'file', name: 'photos' })
      const data = new DataTransfer()
      data.items.add(new File([new Uint8Array(bytes)], 'x.png', { type: 'image/png' }))
      input.files = data.files
      form.append(input)
      document.body.append(form)
      form.submit()
    }, [...(await picture('s.png', '#b5342f', '#fff')).buffer])
    await page.getByText('Or use it as the flat-lay for').waitFor()
    await shot('7-shared')
    await page.locator('.grid button').first().click()
    await page.getByText('Is it the same garment?').waitFor()
    await button('Use flat-lay').click()
    await context.setOffline(false)
  })

  await step('archives, restores and deletes', async () => {
    await page.goto(`${site}/test/#/`)
    await page.getByRole('link', { name: 'Navy tee' }).click()
    await button('Archive').click()
    await button('Return to wardrobe').waitFor()
    await button('Back').click()
    await page.getByText('3 items').waitFor()
    await button('Filter').click()
    await page.getByRole('button', { name: /Archived \(1\)/ }).click()
    await page.getByRole('link', { name: 'Navy tee' }).click()
    await button('Return to wardrobe').click()
    await button('Delete').click()
    await page.locator('.grid').or(page.locator('.none')).waitFor()
    assert(!(await names()).includes('Navy tee'))
  })

  await step('keeps the real version’s wardrobe separate', async () => {
    const other = await context.newPage()
    await other.goto(`${site}/app/`)
    await other.getByText('Start with a few clothes').waitFor()
    await other.evaluate(() => navigator.serviceWorker.ready)
    await other.close()
  })

  await step('offers a new version, and updating keeps the clothes', async () => {
    await page.goto(`${site}/test/#/settings`)
    await page.getByText('one', { exact: true }).waitFor()
    current = 'test2'
    await button('Check for updates').click()
    await page.getByText('A new version is ready.').waitFor()
    await shot('8-update')
    await button('Update').click()
    await page.getByText('two', { exact: true }).waitFor()
    await page.locator('dd').first().filter({ hasText: /^3$/ }).waitFor()
    await context.setOffline(true)
    await page.reload()
    await page.getByText('two', { exact: true }).waitFor()
    await context.setOffline(false)
  })

  await step('fits phone and tablet widths without sideways scrolling', async () => {
    for (const [w, h] of [[360, 740], [820, 1180], [1180, 820]]) {
      await page.setViewportSize({ width: w, height: h })
      await page.goto(`${site}/test/#/`)
      const link = page.locator('.grid a').first()
      await link.waitFor()
      for (const where of ['list', 'garment']) {
        if (where === 'garment') await link.click().then(() => page.getByLabel('Name').waitFor())
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        assert(extra <= 0, `${where} at ${w}: ${extra}px too wide`)
        await shot(`9-${where}-${w}`)
      }
    }
  })

  assert.deepEqual(errors, [], 'no errors in the browser')
  console.log('ALL OK')
} finally {
  await browser.close()
  server.close()
  if (!process.exitCode) await rm('dist-check', { recursive: true, force: true })
}
