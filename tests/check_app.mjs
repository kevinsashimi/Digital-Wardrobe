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
page.on('dialog', (d) => (errors.push(`The browser asked: ${d.message()}`), d.accept()))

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
/** From the wardrobe to the edit page of an item, and back again */
const edit = async (name) => {
  await page.getByRole('link', { name, exact: true }).click()
  await button('Edit').click()
  await page.getByLabel('Name').waitFor()
}
const leave = async () => {
  await page.waitForTimeout(150)
  await button('Done').click()
  await button('Edit').waitFor()
  await button('Back').click()
  await page.locator('.tabs').waitFor()
}
const names = () => page.locator('.grid .name').allTextContents()

/** Draws a stand-in garment, larger than the app stores. */
async function picture(name, cloth, back, type = 'image/png') {
  const url = await page.evaluate(([cloth, back, type]) => {
    const c = Object.assign(document.createElement('canvas'), { width: 2400, height: 3000 })
    const x = c.getContext('2d')
    if (back) { x.fillStyle = back; x.fillRect(0, 0, 2400, 3000) }
    x.fillStyle = cloth
    x.fill(new Path2D(`M900 500 300 850l250 480 200-90v${back ? 1300 : 1900}h900V1240l200 90 250-480-600-350c-120 200-480 200-600 0Z`))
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
    assert.deepEqual((await names()).sort(), ['Bottoms', 'Navy Top', 'Outerwear'])
  })

  await step('edits a garment and keeps it after a reload', async () => {
    await edit('Navy Top')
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
    await leave()
  })

  await step('filters by category, colour, occasion and missing details', async () => {
    await button('Bottoms').click()
    await page.getByText('1 item', { exact: true }).waitFor()
    await button('All').click()
    await button('Filter').click()
    await button('Navy').click()
    await page.getByText('1 item', { exact: true }).waitFor()
    assert.deepEqual(await names(), ['Navy tee'])
    await button('Work').click()
    await page.getByText('0 items').waitFor()
    await button('Filter (2)').click() // can be cleared without opening the filters
    await button('Clear filters').click()
    await page.getByText('3 items').waitFor()
    assert.equal(await button('Clear filters').count(), 0)
    await button('Filter').click()
    await button('Navy').click()
    await button('Work').click()
    await button('Show everything').click()
    await page.getByText('3 items').waitFor()
    await page.getByRole('button', { name: /Missing details/ }).click()
    await page.getByText('2 items').waitFor()
    await shot('4-filters')
    await button('Clear filters').click()
    await page.getByText('3 items').waitFor()
  })

  await step('imports a flat-lay, compares, rejects, then accepts', async () => {
    const clearCut = await picture('flat.png', '#27365e', null)
    await edit('Navy tee')
    await choose(button('Import flat-lay'), clearCut)
    await page.getByText('Is it the same item?').waitFor()
    await shot('5-compare')
    const [photo, question, use] = await Promise.all(
      [page.locator('.compare'), page.getByText('Is it the same item?'), button('Use flat-lay')].map((l) => l.boundingBox()),
    )
    assert(photo.width > 340 && question.width > 200, 'the pictures and the question use the width of the screen')
    assert(question.y >= photo.y + photo.height && use.y >= question.y + question.height, 'one below the other')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    await button('Reject').click()
    await button('Edit').click()
    await choose(button('Import flat-lay'), clearCut)
    await button('Use flat-lay').click()
    await page.locator('.gallery-count').getByText('1/2').waitFor()
    // A see-through background must become white, not black.
    const corner = await page.locator('.gallery-shot.flat img').evaluate(async (img) => {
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

  await step('gives a flat-lay even margins, even when it touches the edge', async () => {
    const room = await page.locator('.gallery-shot.flat img').evaluate(async (img) => {
      await img.decode()
      const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight })
      const x = c.getContext('2d')
      x.drawImage(img, 0, 0)
      const d = x.getImageData(0, 0, c.width, c.height).data
      let [l, t, r, b] = [c.width, c.height, 0, 0]
      for (let y = 0; y < c.height; y += 2)
        for (let i = 0; i < c.width; i += 2)
          if (d[(y * c.width + i) * 4] < 150) (l = Math.min(l, i)), (t = Math.min(t, y)), (r = Math.max(r, i)), (b = Math.max(b, y))
      return [l, t, c.width - r, c.height - b].map((n) => Math.round((100 * n) / Math.max(c.width, c.height)))
    })
    for (const m of room) assert(m >= 5 && m <= 11, `margins in percent: ${room}`)
  })

  await step('shows an item like a shop does: flat-lay first, facts below, swipe for the photo', async () => {
    const facts = await page.locator('.facts').innerText()
    for (const f of ['Tops', 'Navy', 'Plain', 'Casual, Sport', 'Light', 'Yes']) assert(facts.includes(f), f)
    assert.equal(await page.getByLabel('Name').count(), 0, 'nothing to edit by accident')
    const first = page.locator('.gallery-shot').first()
    assert.match(await first.getAttribute('class'), /flat/)
    await shot('item')
    const cdp = await context.newCDPSession(page)
    await cdp.send('Input.synthesizeScrollGesture', { x: 330, y: 300, xDistance: -260, yDistance: 0, speed: 1500 })
    await page.locator('.gallery-count').getByText('2/2').waitFor()
    await shot('item-photo')
    await page.locator('.gallery-thumbs button').first().click()
    await page.locator('.gallery-count').getByText('1/2').waitFor()
  })

  await step('enlarges pictures, swipes between them, zooms, and closes with Back', async () => {
    await page.getByRole('button', { name: 'Enlarge picture 1' }).click()
    const viewer = page.getByRole('dialog')
    await viewer.waitFor()
    const on = (n) => viewer.getByText(`${n}/2`, { exact: true }).waitFor()
    await on(1)
    await shot('viewer')
    // A real swipe, as a finger makes it
    const cdp = await context.newCDPSession(page)
    const swipe = (from, to) => cdp.send('Input.synthesizeScrollGesture', { x: from, y: 450, xDistance: to - from, yDistance: 0, speed: 1500 })
    await swipe(340, 80)
    await on(2)
    await swipe(80, 340)
    await on(1)
    const size = () => viewer.locator('.slide img').nth(0).evaluate((i) => Math.round(i.getBoundingClientRect().width))
    const normal = await size()
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
    await touch('touchStart', [180, 400], [210, 400])
    for (let i = 1; i <= 6; i++) await touch('touchMove', [180 - i * 12, 400], [210 + i * 12, 400])
    await touch('touchEnd')
    assert((await size()) > normal * 2, 'pinching enlarges')
    await shot('viewer-zoomed')
    await page.keyboard.press('ArrowRight')
    await on(2)
    await page.waitForTimeout(400)
    await page.keyboard.press('ArrowLeft')
    await on(1)
    await page.waitForTimeout(500) // until it has slid into place
    assert.equal(await size(), normal, 'opens at normal size again')
    for (let i = 0; i < 2; i++) {
      await touch('touchStart', [195, 420])
      await touch('touchEnd')
    }
    await page.waitForTimeout(100)
    assert((await size()) > normal * 2, 'a double tap enlarges')
    await page.goBack()
    await viewer.waitFor({ state: 'detached' })
    await button('Edit').waitFor()
    await page.getByRole('button', { name: 'Enlarge picture 1' }).click()
    await viewer.waitFor()
    await page.reload()
    await viewer.waitFor()
    await viewer.getByRole('button', { name: 'Close' }).click()
    await viewer.waitFor({ state: 'detached' })
    await button('Edit').waitFor()
  })

  await step('remembers brands, offers them, and filters by them', async () => {
    const brand = page.getByLabel('Brand', { exact: true })
    await button('Edit').click()
    await brand.fill('  Jack   Wolfskin ')
    await brand.blur()
    await leave()
    await edit('Outerwear')
    await brand.click()
    await page.getByRole('option', { name: /Jack Wolfskin/ }).waitFor()
    await brand.pressSequentially('ja')
    await shot('brand')
    await page.getByRole('option', { name: /Jack Wolfskin/ }).click()
    assert.equal(await brand.inputValue(), 'Jack Wolfskin')
    await leave()
    await edit('Bottoms')
    await brand.click()
    await page.getByRole('option', { name: /Jack Wolfskin/ }).waitFor() // the known brands are there
    await brand.fill('jack wolfskin')
    await brand.press('Enter')
    assert.equal(await brand.inputValue(), 'Jack Wolfskin', 'uses the spelling already known')
    await brand.fill('Uniqlo')
    await brand.press('Enter')
    await leave()
    await button('Filter').click()
    await button('Jack Wolfskin').click()
    await page.getByText('2 items', { exact: true }).waitFor()
    await button('Uniqlo').click()
    await page.getByText('3 items', { exact: true }).waitFor()
    await button('Jack Wolfskin').click()
    await page.getByText('1 item', { exact: true }).waitFor()
    await shot('brand-filter')
    await button('Uniqlo').click()
    await button('No brand').click()
    await page.getByText('0 items').waitFor()
    await button('Clear filters').click()
    await button('Filter').click()
  })

  await step('makes tags, filters by them, renames, combines and deletes them', async () => {
    const field = page.getByLabel('New tag')
    const tag = (name) => page.locator('.chips', { hasText: 'Tags' }).getByRole('button', { name, exact: true })
    const window = page.getByRole('alertdialog')
    await edit('Navy tee')
    await button('Add a tag').click()
    await field.fill('  Needs   ironing ')
    await field.press('Enter')
    await tag('Needs ironing').waitFor()
    await field.fill('Gift, japan trip')
    await shot('tags-new')
    await button('Add').click()
    await tag('japan trip').waitFor()
    await field.fill('NEEDS IRONING') // the same tag
    await field.press('Enter')
    await field.fill('Too tight')
    await page.getByLabel('Name').click() // leaving the field keeps it
    await tag('Too tight').waitFor()
    await field.waitFor({ state: 'detached' })
    assert.deepEqual(await page.locator('.chips', { hasText: 'Tags' }).getByRole('button').allTextContents(), ['Gift', 'japan trip', 'Needs ironing', 'Too tight', ''])
    await tag('Too tight').click() // taken off, but still there to choose
    await page.waitForFunction(() => [...document.querySelectorAll('.chips button')].some((b) => b.textContent === 'Too tight' && b.getAttribute('aria-pressed') === 'false'))
    await shot('tags')
    await button('Done').click()
    await page.getByText('Needs ironing, Gift, japan trip').waitFor()
    await button('Back').click()
    await edit('Bottoms')
    await tag('Gift').click()
    await leave()

    await button('Filter').click()
    assert.equal(await tag('Too tight').count(), 0, 'only tags that would find something')
    await tag('Gift').click()
    await page.getByText('2 items', { exact: true }).waitFor()
    await tag('Gift').click()
    await tag('japan trip').click()
    await page.getByText('1 item', { exact: true }).waitFor()
    await shot('tags-filter')

    await button('Settings').click()
    const row = (name) => page.locator('.tag-list').getByRole('button', { name: new RegExp(`^${name}`) })
    const pick = async (name, what) => {
      await row(name).click()
      await page.locator('dialog.menu').getByRole('button', { name: what }).click()
    }
    await button('Manage tags (4)').click()
    await row('Too tight').click()
    assert.equal(await page.locator('dialog.menu').getByRole('button', { name: 'Show items' }).count(), 0, 'nothing to show')
    await page.locator('dialog.menu').getByRole('button', { name: 'Cancel' }).click()
    await button('Most used').click()
    assert.deepEqual(await page.locator('.tag-list button').allInnerTexts().then((t) => t.map((x) => x.replace(/\s*\n\s*/, ': '))), ['Gift: 2 items', 'japan trip: 1 item', 'Needs ironing: 1 item', 'Too tight: 0 items'])
    await button('Name').click()
    await pick('japan trip', 'Rename')
    await page.getByLabel('New name for japan trip').fill('Japan 2027')
    await button('Save').click()
    await row('Japan 2027').waitFor()
    await pick('Too tight', 'Rename')
    await page.getByLabel('New name for Too tight').fill('gift')
    await button('Save').click()
    await window.getByText('That tag exists already').waitFor()
    await window.getByRole('button', { name: 'Combine' }).click()
    await row('Too tight').waitFor({ state: 'detached' })
    await shot('tags-settings')
    await pick('Needs ironing', 'Delete')
    await window.getByText('It will be removed from 1 item. The items themselves will stay.').waitFor()
    await window.getByRole('button', { name: 'Delete' }).click()
    await row('Needs ironing').waitFor({ state: 'detached' })
    await button('Back').click()
    await button('Manage tags (2)').waitFor()
    await button('Back').click()
    await page.getByText('3 items', { exact: true }).waitFor() // the renamed tag no longer filters
    await page.getByRole('link', { name: 'Navy tee' }).click()
    await page.getByText('Gift, Japan 2027').waitFor()
    await button('Back').click()
    await page.locator('.tabs').waitFor()
  })

  await step('keeps the condition of an item, and filters by it', async () => {
    const chips = page.locator('.chips', { has: page.locator('legend', { hasText: /^Condition$/ }) })
    const pressed = (name, on) => page.waitForFunction(([n, o]) => [...document.querySelectorAll('.chips button')].some((b) => b.textContent === n && b.getAttribute('aria-pressed') === o), [name, String(on)])
    await page.getByRole('link', { name: 'Navy tee' }).click()
    assert.match(await page.locator('.facts').innerText(), /Condition\s+Not set/)
    await button('Edit').click()
    assert.deepEqual(await chips.getByRole('button').allTextContents(), ['New', 'Good', 'Worn'])
    await chips.getByRole('button', { name: 'New' }).click()
    await pressed('New', true)
    await chips.getByRole('button', { name: 'Worn' }).click() // one at a time
    await pressed('Worn', true)
    await pressed('New', false)
    await shot('condition')
    await button('Done').click()
    await page.locator('.facts').getByText('Worn', { exact: true }).waitFor()
    await button('Back').click()
    await edit('Bottoms')
    await chips.getByRole('button', { name: 'Good' }).click()
    await pressed('Good', true)
    await leave()
    await button('Filter').click()
    assert.deepEqual(await chips.getByRole('button').allTextContents(), ['Good', 'Worn'], 'only what would find something')
    await chips.getByRole('button', { name: 'Worn' }).click()
    await page.getByText('1 item', { exact: true }).waitFor()
    await chips.getByRole('button', { name: 'Good' }).click()
    await page.getByText('2 items', { exact: true }).waitFor()
    await shot('condition-filter')
    await button('Clear filters').click()
    await edit('Bottoms')
    await chips.getByRole('button', { name: 'Good' }).click() // off again
    await pressed('Good', false)
    await leave()
  })

  await step('stays tidy with many tags', async () => {
    const chips = page.locator('.chips', { hasText: 'Tags' }).locator('div > button')
    const many = Array.from({ length: 14 }, (_, i) => `Tag ${String.fromCharCode(65 + i)}`)
    await edit('Navy tee')
    await button('Add a tag').click()
    for (const part of [many.slice(0, 7), many.slice(7)]) {
      await page.getByLabel('New tag').fill(part.join(','))
      await page.getByLabel('New tag').press('Enter')
      await page.locator('.chips').getByRole('button', { name: part.at(-1), exact: true }).waitFor()
    }
    await page.getByLabel('Name').click()
    await leave()
    await edit('Bottoms') // has Gift
    await page.locator('.chips').getByRole('button', { name: 'Gift', exact: true }).waitFor()
    assert.deepEqual(await chips.allTextContents(), ['Gift', 'Japan 2027', 'Tag A', 'Tag B', 'Tag C', 'Tag D', 'Tag E', 'Tag F', 'Tag G', ''])
    await button('Add a tag').click()
    await page.getByLabel('New tag').pressSequentially('tag n')
    await shot('tags-suggest')
    await page.getByRole('option', { name: /Tag N/ }).click()
    await page.locator('.chips').getByRole('button', { name: 'Tag N', exact: true }).waitFor()
    await page.getByLabel('New tag').press('Escape')
    await page.locator('.chips').getByRole('button', { name: 'Tag N', exact: true }).click() // taken off, but it stays in sight
    await page.waitForTimeout(200)
    assert.equal(await page.locator('.chips').getByRole('button', { name: 'Tag N', exact: true }).getAttribute('aria-pressed'), 'false')
    await leave()
    await button('Filter').click()
    assert.equal(await chips.count(), 9)
    await button('Show all (16)').click()
    await button('Tag N').click()
    await button('Show fewer').click()
    assert.equal(await chips.count(), 10, 'a chosen tag stays in sight')
    await button('Clear filters').click()
    await button('Settings').click()
    await shot('tags-in-settings')
    await button('Manage tags (16)').scrollIntoViewIfNeeded()
    await shot('tags-in-settings')
    await button('Manage tags (16)').click()
    await shot('tags-page')
    await page.getByLabel('Search tags').fill('gif')
    assert.equal(await page.locator('.tag-list li').count(), 1)
    await page.locator('.tag-list button').click()
    await shot('tags-menu')
    await button('Show items').click()
    await page.getByText('2 items', { exact: true }).waitFor()
    await page.goBack()
    await page.locator('.tag-list').waitFor()
    await page.goto(`${site}/test/#/`)
    await button('Clear filters').click()
    await page.getByText('3 items', { exact: true }).waitFor()
  })

  await step('gives items a type within their category, and filters by it', async () => {
    const chips = (label) => page.locator('.chips', { has: page.locator('legend', { hasText: new RegExp(`^${label}$`) }) })
    const type = (name) => chips('Type').getByRole('button', { name, exact: true })
    const on = (name) => page.waitForFunction((n) => [...document.querySelectorAll('.chips [aria-pressed=true]')].some((b) => b.textContent === n), name)
    await edit('Bottoms')
    await type('Chinos').click()
    await on('Chinos')
    await shot('type')
    await button('Done').click()
    await page.getByRole('heading', { name: 'Chinos', exact: true }).waitFor() // no name yet, so the type describes it
    await button('Edit').click()
    await chips('Category').getByRole('button', { name: 'Shoes' }).click()
    await type('Slippers').waitFor()
    assert.equal(await chips('Type').locator('[aria-pressed=true]').count(), 0, 'another category clears the type')
    await chips('Category').getByRole('button', { name: 'Bottoms' }).click()
    await type('Shorts').click()
    await on('Shorts')
    await leave()
    await edit('Navy tee')
    await type('T-shirt').click()
    await on('T-shirt')
    await leave()
    await button('Filter').click()
    assert.equal(await chips('Type').count(), 0, 'types need a category')
    await button('Bottoms').click()
    assert.deepEqual(await chips('Type').getByRole('button').allTextContents(), ['Shorts'], 'only types that are there')
    await type('Shorts').click()
    await page.getByText('1 item', { exact: true }).waitFor()
    await button('Filter (1)').waitFor()
    await shot('type-filter')
    await page.locator('.tabs').getByRole('button', { name: 'Tops' }).click()
    await button('Filter').waitFor() // another category starts afresh
    await type('T-shirt').waitFor()
    await button('All').click()
    await page.getByText('3 items', { exact: true }).waitFor()
    await edit('Shorts')
    await type('Shorts').click() // off again
    await leave()
    await page.getByRole('link', { name: 'Bottoms', exact: true }).waitFor()
  })

  await step('switches between day, night and automatic, and remembers it', async () => {
    const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const [day, night] = ['rgb(255, 255, 255)', 'rgb(17, 21, 28)']
    await page.goto(`${site}/test/#/settings`)
    assert.equal(await ground(), day)
    await button('Night').click()
    assert.equal(await ground(), night)
    await shot('appearance')
    await page.reload()
    await button('Night').waitFor()
    assert.equal(await ground(), night, 'remembered')
    await page.emulateMedia({ colorScheme: 'dark' })
    await button('Day').click()
    assert.equal(await ground(), day, 'day even when the device is dark')
    await button('Automatic').click()
    assert.equal(await ground(), night, 'follows the device')
    await page.emulateMedia({ colorScheme: 'light' })
    assert.equal(await ground(), day)
  })

  await step('works with no connection: opens, adds, edits', async () => {
    await context.setOffline(true)
    await page.goto(`${site}/test/`)
    await page.getByText('3 items').waitFor()
    await button('Add').click()
    await choose(page.locator('dialog.menu').getByRole('button', { name: 'Choose from gallery' }), await picture('coat.png', '#444', '#ddd'))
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
    await page.getByText('Is it the same item?').waitFor()
    await button('Use flat-lay').click()
    await context.setOffline(false)
  })

  await step('adds photos with one box, moves them by press and hold, deletes them, and keeps one', async () => {
    const window = page.locator('dialog.ask')
    const say = async (name) => {
      await window.getByRole('button', { name, exact: true }).click()
      await window.waitFor({ state: 'detached' })
    }
    const pictures = () => page.locator('[data-picture]').evaluateAll((all) => all.map((e) => e.dataset.picture))
    const count = (n) => page.waitForFunction((n) => document.querySelectorAll('[data-picture]').length === n, n)
    await page.goto(`${site}/test/#/`)
    await page.getByRole('link', { name: 'Navy tee' }).click()
    await page.locator('.gallery-thumbs').waitFor()
    assert.equal((await page.locator('.gallery').innerText()).trim(), '1/2', 'no labels, and nothing to add here')
    await button('Edit').click()
    await count(2)
    assert.equal(await page.locator('.photo.more').count(), 1, 'one box to add with')
    await button('Add photos').click()
    await shot('photos-add')
    await choose(window.getByRole('button', { name: 'Choose from gallery' }), [await picture('back.png', '#101a33', '#b9a88f'), await picture('worn.png', '#7a539c', '#8c8f96')])
    await count(4)
    await page.getByText('Press and hold a picture').waitFor()
    assert.equal((await page.locator('.photos ul').innerText()).trim(), '', 'pictures have no labels')
    const before = await pictures()
    await shot('photos')

    // A finger that holds, then drags the last picture to the front
    const cdp = await context.newCDPSession(page)
    const centre = async (n) => {
      const b = await page.locator('[data-picture]').nth(n).boundingBox()
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] })
    const [from, to] = [await centre(3), await centre(0)]
    await touch('touchStart', from)
    await page.waitForTimeout(450)
    await page.locator('.photos li.held').waitFor()
    for (let k = 1; k <= 8; k++) {
      await touch('touchMove', { x: from.x + ((to.x - from.x) * k) / 8, y: from.y + ((to.y - from.y) * k) / 8 })
      await page.waitForTimeout(16)
    }
    await shot('photos-drag')
    await touch('touchEnd')
    await page.locator('.photos li.held').waitFor({ state: 'detached' })
    const after = [before[3], before[0], before[1], before[2]]
    await page.waitForFunction((want) => [...document.querySelectorAll('[data-picture]')].map((e) => e.dataset.picture).join() === want, after.join())
    await page.waitForTimeout(150)
    assert.equal(await window.count(), 0, 'letting go is not a tap')
    // A quick swipe over the pictures scrolls the page and moves nothing
    await cdp.send('Input.synthesizeScrollGesture', { x: from.x, y: from.y + 100, xDistance: 0, yDistance: -120, speed: 1200 })
    assert(await page.evaluate(() => scrollY > 40), 'the page still scrolls')
    await page.evaluate(() => scrollTo(0, 0))
    assert.deepEqual(await pictures(), after)
    await button('Done').click()
    await page.locator('.gallery-count').getByText('1/4').waitFor()
    await shot('item-many')
    await page.reload()
    await button('Edit').click()
    await count(4)
    assert.deepEqual(await pictures(), after, 'the order is remembered')

    // Without touch: the same through the menu of a picture
    await button('Navy tee, picture 2').click()
    await shot('photos-menu')
    await say('Show first')
    await page.waitForFunction((want) => [...document.querySelectorAll('[data-picture]')].map((e) => e.dataset.picture).join() === want, before.slice(0, 1).concat(before[3], before[1], before[2]).join())

    await button('Delete picture 2').click()
    await say('Cancel')
    for (let left = 4; left > 1; left--) {
      await button('Delete picture 2').click()
      await say('Delete')
      await count(left - 1)
    }
    await button('Delete picture 1').click()
    await window.getByText('This is the only picture').waitFor()
    await say('OK')
    assert.equal((await pictures()).length, 1, 'the last picture stays')
    const stored = await page.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const get = (t) => new Promise((r) => (db.transaction(t).objectStore(t).getAll().onsuccess = (e) => r(e.target.result)))
      const used = (await get('garments')).flatMap((g) => [...g.pictures, ...g.pending].flatMap((p) => [p.full, p.thumb]))
      const kept = (await get('images')).map((i) => i.id)
      db.close()
      return [used.sort().join(), kept.sort().join()]
    })
    assert.equal(stored[0], stored[1], 'deleted pictures leave nothing behind')
    await button('Done').click()
    await button('Back').click()
    await page.locator('.tabs').waitFor()
  })

  await step('suggests outfits for an item, swaps, saves and shows them', async () => {
    const other = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, serviceWorkers: 'block' })
    const page = await other.newPage()
    page.setDefaultTimeout(5000)
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name) => page.getByRole('button', { name, exact: true })
    const nav = (name) => page.locator('.nav').getByRole('button', { name })
    await page.goto(`${site}/test/#/outfits`)
    await page.getByText('Add at least a top, a bottom').waitFor()
    await nav('Wardrobe').click()
    // Two tops, two bottoms, two pairs of shoes and a jacket. One has a flat-lay, as the others keep their photo.
    const clothes = [['Tops', 'Shirt', 'White'], ['Tops', 'Polo', 'Navy'], ['Bottoms', 'Chinos', 'Beige'], ['Bottoms', 'Jeans', 'Grey'], ['Shoes', 'Loafers', 'Brown'], ['Shoes', 'Trainers', 'White'], ['Outerwear', 'Blazer', 'Navy']]
    const [c] = await Promise.all([page.waitForEvent('filechooser'), button('Add photos').click()])
    await c.setFiles(await Promise.all(clothes.map((_, i) => picture(`${i}.png`, `hsl(${i * 47} 40% 45%)`, '#ddd'))))
    for (const [category, type, colour] of clothes) {
      await page.getByText('What is this?').waitFor()
      for (const b of [category, type, colour, 'Plain', 'Casual', 'Smart', 'Light']) await button(b).click()
      await page.getByRole('button', { name: /^(Next item|Done)$/ }).click()
    }
    await page.locator('.grid').waitFor()
    await page.getByRole('link', { name: 'Beige Chinos' }).click()
    const board = page.locator('.reel .board').first()
    await board.waitFor()
    const swaps = () => board.getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))
    const before = await swaps()
    assert(before.length >= 2 && !before.includes('Swap Beige Chinos'), 'the item itself stays')
    const top = before.find((n) => /Shirt|Polo/.test(n))
    await board.getByRole('button', { name: top }).click()
    await board.getByRole('button', { name: /Shirt/.test(top) ? 'Swap Navy Polo' : 'Swap White Shirt' }).waitFor()
    assert.deepEqual((await swaps()).filter((n) => !/Shirt|Polo/.test(n)), before.filter((n) => n !== top), 'only that piece changes')
    await button('Smart').click()
    await page.locator('.with .pills [aria-pressed=true]').getByText('Smart').waitFor()
    await button('Add to Outfits').click()
    await button('Saved').waitFor()
    await page.getByText(/^Added “/).waitFor()
    await page.locator('.mine .outfit-card').waitFor()
    await button('Shuffle').click()
    await button('Add to Outfits').waitFor() // what is saved does not come back as an idea

    await nav('Outfits').click()
    await page.getByText('An idea for today').waitFor()
    assert.equal(await page.locator('.outfit-card').count(), 1)
    const saved = await page.locator('.outfit-card b').innerText()
    await button(`Favourite: ${saved}`).click()
    await page.locator('.card-love.on').waitFor()
    await button('Favourites').click()
    assert.equal(await page.locator('.outfit-card').count(), 1)

    // Make one: lock the shoes, let chance do the rest, and save it under a name
    await button('Add').click()
    await page.locator('dialog.menu').getByRole('button', { name: 'Create your own outfit' }).click()
    const picked = (slot) => page.getByRole('region', { name: slot, exact: true }).locator('.mix-track [aria-pressed=true]').getAttribute('aria-label')
    await page.getByRole('region', { name: 'Shoes' }).getByRole('button', { name: 'White Trainers' }).click()
    await page.waitForFunction(() => document.querySelector('[aria-label=Shoes] .mix-track [aria-pressed=true]').getAttribute('aria-label') === 'White Trainers')
    await page.waitForTimeout(500)
    await button('Lock shoes').click()
    const had = [await picked('Top'), await picked('Bottom')]
    for (let i = 0; i < 4; i++) await button('Surprise me').click().then(() => page.waitForTimeout(450))
    assert.equal(await picked('Shoes'), 'White Trainers', 'locked')
    assert(had.every(Boolean))
    // A swipe chooses too
    await page.getByRole('region', { name: 'Top' }).locator('.mix-track').evaluate((t) => t.scrollTo({ left: t.scrollLeft > 70 ? 0 : 148 }))
    const topNow = await picked('Top')
    await page.waitForFunction((was) => document.querySelector('[aria-label=Top] .mix-track [aria-pressed=true]').getAttribute('aria-label') !== was, topNow)
    await button('Save outfit').click()
    await page.getByRole('dialog').getByLabel('Name').fill('  My   own <b>one</b> ')
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('heading', { name: 'My own <b>one</b>' }).waitFor()
    await shot('outfit-page')

    await button('Try a variation').click()
    await page.getByRole('region', { name: 'Top' }).waitFor()
    assert.equal(await page.locator('.mix-lock[aria-pressed=false]').count(), 1, 'all but one piece is locked')
    await button('Back').click()
    await button('Edit').click()
    await page.getByRole('heading', { name: 'Edit outfit' }).waitFor()
    await button('Save outfit').click()
    assert.equal(await page.getByRole('dialog').getByLabel('Name').inputValue(), 'My own <b>one</b>')
    await page.getByRole('dialog').getByLabel('Name').fill('Renamed')
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('heading', { name: 'Renamed' }).waitFor()

    // An item that goes leaves a gap, and Back from it returns here
    await page.locator('.parts').getByRole('button', { name: /White Trainers/ }).click()
    await button('Edit').click()
    await button('Delete').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('heading', { name: 'Renamed' }).waitFor()
    await page.getByText('1 item is no longer in your wardrobe.').waitFor()
    await button('Delete').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('heading', { name: 'Outfits', exact: true }).waitFor()
    await button('All').click()
    assert.deepEqual(await page.locator('.outfit-card b').allInnerTexts(), [saved])
    await page.goBack()
    await other.close()
  })

  await step('marks favourites with a heart, and shows only those', async () => {
    await page.goto(`${site}/test/#/`)
    await page.getByRole('link', { name: 'Navy tee' }).click()
    const heart = page.getByRole('button', { name: 'Favourite' })
    assert.equal(await heart.getAttribute('aria-pressed'), 'false')
    await heart.click()
    await page.locator('.round.loved').waitFor()
    await shot('item-loved')
    await button('Back').click()
    await page.getByRole('link', { name: /Navy tee/ }).getByRole('img', { name: 'Favourite' }).waitFor()
    assert.equal(await page.locator('.love').count(), 1)
    await shot('wardrobe-loved')
    await button('Filter').click()
    await page.getByRole('button', { name: 'Favourites (1)' }).click()
    await page.getByText('1 item', { exact: true }).waitFor()
    assert.deepEqual(await names(), ['Navy tee'])
    await button('Clear filters').click()
    await button('Filter').click()
  })

  await step('goes back the way it came, and never to something that was closed', async () => {
    const at = () => page.evaluate(() => location.hash.replace(/[0-9a-f-]{36}/g, 'ID'))
    const was = (hash) => page.waitForFunction((h) => location.hash.replace(/[0-9a-f-]{36}/g, 'ID') === h, hash)
    await page.getByRole('link', { name: /Navy tee/ }).click()
    await button('Edit').click()
    await was('#/garment/ID/edit')
    await button('Done').click()
    await was('#/garment/ID')
    await button('Back').click()
    await was('#/')
    await page.getByRole('link', { name: /Navy tee/ }).click()
    await button('Edit').click()
    await page.reload()
    await page.getByLabel('Name').waitFor()
    await page.goBack() // the phone's own button
    await was('#/garment/ID')
    await button('Edit').waitFor()
    await page.goBack()
    await was('#/')
    assert.equal(await at(), '#/')
  })

  await step('deletes, and returns to the wardrobe', async () => {
    await page.getByRole('link', { name: /Navy tee/ }).click()
    await button('Edit').click()
    await button('Delete').click()
    const window = page.getByRole('alertdialog')
    await window.getByText('Delete “Navy tee”?').waitFor()
    await shot('ask')
    await window.getByRole('button', { name: 'Cancel' }).click()
    await window.waitFor({ state: 'detached' })
    await button('Delete').click()
    await page.keyboard.press('Escape')
    await window.waitFor({ state: 'detached' })
    await page.getByLabel('Name').waitFor()
    await button('Delete').click()
    await window.getByRole('button', { name: 'Delete' }).click()
    await page.locator('.tabs').waitFor()
    await page.getByText('3 items', { exact: true }).waitFor()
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
      for (const where of ['list', 'garment', 'edit']) {
        if (where === 'garment') await link.click().then(() => button('Edit').waitFor())
        if (where === 'edit') await button('Edit').click().then(() => page.getByLabel('Name').waitFor())
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        assert(extra <= 0, `${where} at ${w}: ${extra}px too wide`)
        await shot(`9-${where}-${w}`)
      }
    }
  })

  await step('finds duplicates by photo and by details, and goes on after deleting one', async () => {
    const other = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    const page = await other.newPage()
    page.setDefaultTimeout(5000)
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name) => page.getByRole('button', { name, exact: true })
    const look = async () => {
      await page.goto(`${site}/test/#/settings`)
      await button('Find duplicates').click()
    }
    await page.goto(`${site}/test/#/`)
    const [c] = await Promise.all([page.waitForEvent('filechooser'), button('Add photos').click()])
    // The first photo twice, once compressed again as a chat app would, and two different grey pairs
    const again = await page.evaluate(async (b) => {
      const p = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))]))
      const k = new OffscreenCanvas(p.width * 0.7, p.height * 0.7)
      k.getContext('2d').drawImage(p, 0, 0, k.width, k.height)
      const out = new Uint8Array(await (await k.convertToBlob({ type: 'image/jpeg', quality: 0.5 })).arrayBuffer())
      return btoa(String.fromCharCode(...out))
    }, photos[0].buffer.toString('base64'))
    await c.setFiles([photos[0], { name: 'again.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(again, 'base64') }, await picture('x.png', '#777a80', '#d9d2c4'), await picture('y.png', '#686b73', '#5e7f6f')])
    for (const [kind, ...more] of [['Tops'], ['Tops'], ['Bottoms', 'Jeans', 'Grey', 'Plain'], ['Bottoms', 'Jeans', 'Grey', 'Plain']]) {
      await page.getByText('What is this?').waitFor()
      await button(kind).click()
      for (const m of more) await button(m).click()
      await page.getByRole('button', { name: /^(Next item|Done)$/ }).click()
    }
    await page.locator('.grid').waitFor()
    await look()
    await page.getByText('Same photo', { exact: true }).waitFor()
    assert.deepEqual(await page.locator('.alike h2').allTextContents(), ['Same photo', 'Same type, colours and pattern'])
    assert.deepEqual(await page.locator('.alike .name').allTextContents(), ['Top', 'Top', 'Grey Jeans', 'Grey Jeans'])
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/duplicates.png` })
    await page.locator('.alike .tile').nth(3).click()
    await button('Edit').click()
    await page.getByLabel('Brand', { exact: true }).fill('Uniqlo')
    await page.waitForTimeout(150)
    await button('Done').click()
    await button('Back').click() // to the duplicates, not to the wardrobe
    await page.locator('.alike small').getByText('Uniqlo').waitFor()
    assert.equal(await page.locator('.alike').count(), 2, 'a brand on one of them only settles nothing')
    await page.locator('.alike .tile').nth(1).click()
    await button('Edit').click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.getByText('Same photo', { exact: true }).waitFor({ state: 'detached' })
    await page.locator('.alike').waitFor()
    await page.locator('.alike .tile').nth(0).click()
    await button('Edit').click()
    await page.getByLabel('Brand', { exact: true }).fill('Levis')
    await page.waitForTimeout(150)
    await button('Done').click()
    await button('Back').click()
    await page.getByText('No duplicates found.').waitFor()
    await button('Back').click()
    await button('Find duplicates').waitFor()
    if (process.env.SHOTS) await button('Find duplicates').scrollIntoViewIfNeeded().then(() => page.screenshot({ path: `${process.env.SHOTS}/items.png` }))
    await other.close()
  })

  await step('keeps the buttons well inside the photo on every screen, below the clock of an installed app', async () => {
    const cdp = await context.newCDPSession(page)
    for (const [w, h, clock] of [[390, 844, 0], [390, 844, 47], [744, 1133, 24], [820, 1180, 0], [820, 1180, 24], [1180, 820, 24], [1440, 900, 0]]) {
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: clock } })
      await page.setViewportSize({ width: w, height: h })
      await page.goto(`${site}/test/#/`)
      await page.locator('.grid a').first().click()
      await page.locator('.gallery-frame').waitFor()
      const [top, left, right, y] = await page.evaluate(() => {
        const f = document.querySelector('.gallery-frame').getBoundingClientRect()
        const [a, b] = [...document.querySelectorAll('.item-top .round')].map((e) => e.getBoundingClientRect())
        return [a.top - f.top, a.left - f.left, f.right - b.right, a.top]
      })
      assert(top >= 12 && top <= clock + 24 && left >= 12 && right >= 12, `at ${w} with ${clock}: ${top} ${left} ${right}`)
      assert(y >= clock + 10, `at ${w}: under the clock`)
    }
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
  })

  await step('works with a mouse: one add button, arrows, and dragging without holding', async () => {
    const desk = await browser.newContext({ viewport: { width: 1600, height: 900 } })
    const page = await desk.newPage()
    page.setDefaultTimeout(4000)
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name) => page.getByRole('button', { name, exact: true })
    await page.goto(`${site}/test/#/`)
    await page.getByText('Start with a few clothes').waitFor()
    assert.equal(await button('Take photo').count(), 0)
    const [c] = await Promise.all([page.waitForEvent('filechooser'), button('Add photos').click()])
    await c.setFiles(photos[0])
    await button('Tops').click()
    await button('Done').click()
    await page.locator('.grid').waitFor()
    const box = async (s) => page.locator(s).first().boundingBox()
    assert.equal(Math.round((await box('.bar h1')).x), Math.round((await box('.grid')).x), 'the title lines up with the clothes')
    await page.locator('.grid a').first().click()
    await button('Edit').click()
    const [more] = await Promise.all([page.waitForEvent('filechooser'), button('Add photos').click()])
    await more.setFiles([photos[1], photos[0]])
    await page.waitForFunction(() => document.querySelectorAll('[data-picture]').length === 3)
    await page.getByText('Drag a picture to move it').waitFor()
    const pictures = () => page.locator('[data-picture]').evaluateAll((all) => all.map((e) => e.dataset.picture))
    const before = await pictures()
    const centre = async (n) => {
      const b = await page.locator('[data-picture]').nth(n).boundingBox()
      return [b.x + b.width / 2, b.y + b.height / 2]
    }
    const to = await centre(0)
    await page.mouse.move(...(await centre(2)))
    await page.mouse.down()
    await page.mouse.move(...to, { steps: 8 })
    await page.mouse.up()
    await page.waitForFunction((id) => document.querySelector('[data-picture]').dataset.picture === id, before[2])
    assert.equal(await page.locator('dialog.ask').count(), 0, 'letting go is not a click')
    await button('Done').click()
    await page.locator('.gallery-frame').hover()
    await button('Next picture').click()
    await page.getByText('2/3', { exact: true }).waitFor()
    await page.waitForTimeout(400)
    await button('Enlarge picture 2').click()
    const viewer = page.getByRole('dialog')
    await viewer.getByRole('button', { name: 'Next picture' }).click()
    await viewer.getByText('3/3', { exact: true }).waitFor()
    assert.equal(await viewer.getByRole('button', { name: 'Next picture' }).count(), 0)
    await desk.close()
  })

  assert.deepEqual(errors, [], 'no errors in the browser')
  console.log('ALL OK')
} finally {
  await browser.close()
  server.close()
  if (!process.exitCode) await rm('dist-check', { recursive: true, force: true })
}
