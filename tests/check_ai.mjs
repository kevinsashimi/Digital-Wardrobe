// Checks automatic details and flat-lays against a stand-in for OpenAI. Nothing is sent or charged.
//   npm run build && NODE_PATH=$(npm root -g) node tests/check_ai.mjs
import assert from 'node:assert/strict'
import { add, check, finish, png, url, change, fact, says, write } from './lib.mjs'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const tee = { is_clothing: true, view: 'front', name: 'Navy striped tee', category: 'tops', type: 'tshirt', colours: [{ colour: 'white', share: 35 }, { colour: 'navy', share: 60 }, { colour: 'red', share: 5 }], pattern: 'stripes', material: 'cotton', warmth: 1, occasions: ['casual'], rain: false }

/** Answers in place of OpenAI. `calls` records what was asked. */
function standIn(box, over = {}) {
  const ai = { calls: { models: 0, details: 0, flatlay: 0 }, bodies: [], ...over }
  box.prepare = (context) =>
    context.route('https://api.openai.com/**', async (route) => {
      const req = route.request()
      const send = (status, body) =>
        route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {})
      const kind = req.url().endsWith('/models') ? 'models' : req.url().endsWith('/responses') ? 'details' : 'flatlay'
      ai.calls[kind]++
      if (req.headers().authorization !== 'Bearer sk-good-1234') return send(401, { error: { code: 'invalid_api_key' } })
      if (kind === 'models') return send(200, { data: [] })
      // Which photos show the same item: each by itself, unless a check says otherwise
      if (kind === 'details' && req.postData().includes('numbered photos')) {
        ai.calls.details--
        ai.matched = (ai.matched ?? 0) + 1
        const n = +/There are (\d+) photos/.exec(req.postData())[1]
        const answer = ai.match?.(n) ?? { items: Array.from({ length: n }, (_, i) => ({ photos: [{ n: i + 1, view: 'front' }], sure: true, category: 'tops', name: 'Tee' })) }
        return send(200, { output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(answer) }] }], usage: {} })
      }
      ai.bodies.push([kind, req.postDataBuffer()])
      const special = await ai[kind]?.(ai.calls[kind])
      if (special === 'drop') return route.abort()
      if (special) return send(...special)
      if (kind === 'details')
        return send(200, {
          output: [
            { type: 'reasoning' },
            { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(tee) }] },
            { type: 'message', content: [{ type: 'output_text', text: 'Done.' }] },
          ],
          usage: { input_tokens: 2000, output_tokens: 200 },
        })
      return send(200, { data: [{ b64_json: png.toString('base64') }], usage: { input_tokens: 1000, output_tokens: 1500 } })
    })
  return box.restart().then(() => ai)
}

const thing = (name, category, type, colour, box, pattern = 'plain') => ({ name, category, type, colour, pattern, box })
/** What the AI really found in two of the sample photos */
const SUIT = {
  worn: true, occasions: ['casual', 'smart'],
  items: [
    thing('Beige overcoat', 'outerwear', 'coat', 'beige', [14, 0, 80, 68]), thing('White crew-neck T-shirt', 'tops', 'tshirt', 'white', [32, 0, 55, 41]), thing('Light blue jeans', 'bottoms', 'jeans', 'lightblue', [26, 39, 62, 90]),
    thing('White lace-up trainers', 'shoes', 'trainers', 'white', [24, 83, 61, 100]), thing('Silver bracelet watch', 'accessories', 'watch', 'metallic', [25, 35, 32, 39]),
  ],
}
const BED = {
  worn: false, occasions: [],
  items: [
    thing('White linen shirt', 'tops', 'shirt', 'white', [0, 10, 71, 66]), thing('Olive T-shirt', 'tops', 'tshirt', 'olive', [19, 12, 49, 59]), thing('Navy baseball cap', 'accessories', 'hat', 'navy', [63, 10, 82, 30]),
    thing('Navy jeans', 'bottoms', 'jeans', 'navy', [43, 36, 93, 94]), thing('Brown leather belt', 'accessories', 'belt', 'brown', [64, 50, 98, 72]), thing('White canvas trainers', 'shoes', 'trainers', 'white', [4, 64, 40, 98]),
  ],
}
/** With something useless first, which must not upset what belongs to what */
const BAGS = {
  worn: false, occasions: [],
  items: [
    thing('Door', 'furniture', 'other', 'brown', [0, 0, 99, 99]), thing('Burgundy tote bag', 'bags', 'tote', 'burgundy', [20, 10, 60, 60]), thing('Black backpack', 'bags', 'backpack', 'black', [2, 12, 18, 50]), thing('Grey crossbody bag', 'bags', 'crossbody', 'grey', [50, 50, 85, 97]),
    { ...thing('Black camera keyring', 'accessories', 'other', 'black', [30, 30, 38, 44]), on: 2 }, { ...thing('Blue ray keyring', 'accessories', 'other', 'blue', [40, 30, 50, 40]), on: 2 }, thing('Brown figure keyring', 'accessories', 'other', 'brown', [84, 70, 90, 88]),
    { ...thing('Brown leather belt', 'accessories', 'belt', 'brown', [90, 5, 97, 45]), on: null },
  ],
}
/** Worn by the owner: some of it is in the wardrobe of `fill` */
const DAY = {
  worn: true, occasions: ['casual'],
  items: [
    thing('Green shirt', 'tops', 'shirt', 'green', [20, 14, 74, 48]), thing('Beige chinos', 'bottoms', 'chinos', 'beige', [28, 46, 68, 88]), thing('Brown loafers', 'shoes', 'loafers', 'brown', [26, 86, 66, 99]),
    thing('Navy jacket', 'outerwear', 'jacket', 'navy', [16, 12, 80, 55]), thing('Grey wool cap', 'accessories', 'hat', 'grey', [36, 1, 62, 11]), thing('Gold hoop earrings', 'accessories', 'jewellery', 'metallic', [40, 9, 56, 13]),
  ],
}
const row = (n, is, sure = true, also = []) => ({ n, is, sure, also })
/** Adds a photo to the day that the diary shows */
async function wearing(page, name = 'mirror-outfit') {
  await page.getByRole('button', { name: /^(Take|Add) a photo/ }).click()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog.menu').getByRole('button', { name: 'Choose from gallery' }).click()])
  await chooser.setFiles(sample(name))
}
/** Gives the clothes of `fill` a picture each */
const dye = (page) =>
  page.evaluate(async () => {
    const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
    const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
    const rows = []
    for (const [i, colour] of ['#2f6b4f', '#eeeeea', '#cdb58d', '#26324f', '#6b4428'].entries()) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: 360 })
      const c = canvas.getContext('2d')
      c.fillStyle = '#fff'
      c.fillRect(0, 0, 300, 360)
      c.fillStyle = colour
      c.fillRect(60, 50, 180, 260)
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg'))
      rows.push({ id: `f${i}`, blob }, { id: `t${i}`, blob })
    }
    const t = db.transaction('images', 'readwrite')
    for (const r of rows) t.objectStore('images').put(r)
    await new Promise((r) => (t.oncomplete = r))
    db.close()
  })
const sample = (name) => new URL(`../samples/several-items/${name}.jpg`, import.meta.url).pathname
/** Everything that is stored, straight from storage */
const stored = (page, ...tables) =>
  page.evaluate(async (tables) => {
    const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
    const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
    const all = await Promise.all(tables.map((t) => new Promise((r) => (db.transaction(t).objectStore(t).getAll().onsuccess = (e) => r(t === 'images' ? e.target.result.length : e.target.result)))))
    db.close()
    return all
  }, tables)
/** Opens the gallery with the button of a page: "Items" or "Wishlist". */
async function gallery(page, half) {
  const side = page.locator('.switch').getByRole('button', { name: half })
  if ((await side.getAttribute('aria-pressed')) !== 'true') await side.click()
  // An empty wardrobe has larger buttons of its own.
  const first = button(page, 'Add photos')
  const add = button(page, half === 'Wishlist' ? 'Add a wish' : 'Add items')
  await add.or(first).waitFor()
  if (await first.count()) return (await Promise.all([page.waitForEvent('filechooser'), first.click()]))[0]
  await add.click()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog.add-sheet').getByRole('button', { name: 'Choose photos' }).click()])
  return chooser
}
/** On the Today page: describes the event, and asks */
async function describe(page, text, ...choices) {
  await page.goto(`${url}#/today`)
  await page.getByRole('button', { name: /^(What is it for\?.*|Choose)$/ }).click()
  for (const c of choices) await button(page, c).click()
  if (text) await page.getByLabel('Or describe it in your own words').fill(text)
  await button(page, 'Ask the AI').click()
}
/** Adds photos as the owner's items or to the wishlist. */
const choose = async (page, half, ...files) => (await gallery(page, half)).setFiles(files)

/** Answers in place of the helper on the PC. */
async function standInPc(box) {
  const pc = { jobs: new Map(), sent: [], queries: [], finish: false, off: false }
  box.prepare = (context) =>
    context.route('https://home-pc.example.ts.net:8443/**', async (route) => {
      const req = route.request()
      const headers = { 'access-control-allow-origin': '*' }
      const send = (status, body) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {})
      if (pc.off) return route.abort()
      if (req.headers().authorization !== `Bearer ${CODE}`) return send(401, {})
      const { pathname, searchParams } = new URL(req.url())
      if (pathname === '/hello') return send(200, { ok: true, problem: null, ...(pc.old ? {} : { kinds: ['details', 'flatlay', 'photo', ...(pc.dated ? [] : ['outfits', 'match', 'matchany']), ...(pc.blind ? [] : ['items']), ...(pc.blind || pc.unworn ? [] : ['worn'])], lists: pc.lists ?? 4, ...(pc.plain ? {} : { about: true }) }) })
      const [, , id, picture] = pathname.split('/')
      if (req.method() === 'PUT') {
        if (pc.old && searchParams.get('kind') === 'photo') return send(400, { error: 'not a request the helper accepts' })
        if (searchParams.get('kind') === 'outfits') {
          pc.wish = JSON.parse(req.postDataBuffer().toString())
          pc.jobs.set(id, 'outfits')
          return send(202, { state: 'queued' })
        }
        assert.equal(req.postDataBuffer().subarray(0, 3).toString('hex'), 'ffd8ff', 'photos are sent as JPEG')
        if (searchParams.get('kind') === 'worn') (pc.sheets ??= []).push(req.postDataBuffer())
        if (searchParams.get('kind').startsWith('match')) {
          ;(pc.overviews ??= []).push([searchParams.get('kind'), req.postDataBuffer()])
          pc.jobs.set(id, searchParams.get('kind'))
          return send(202, { state: 'queued' })
        }
        pc.sent.push(id)
        pc.queries.push(Object.fromEntries(searchParams))
        ;(pc.kinds ??= []).push(searchParams.get('kind'))
        pc.jobs.set(id, searchParams.get('kind'))
        return send(202, { state: 'queued' })
      }
      const kind = pc.jobs.get(id)
      if (!kind) return send(404, {})
      if (req.method() === 'DELETE') return pc.jobs.delete(id), send(200, {})
      if (picture) return route.fulfill({ status: 200, headers, contentType: 'application/octet-stream', body: png })
      if (kind === 'outfits') return send(200, pc.dress ?? { state: 'working' })
      if (kind.startsWith('match')) return send(200, pc.match === null ? { state: 'working' } : { state: 'done', result: pc.match?.(kind) ?? { items: [{ photos: [{ n: 1, view: 'front' }] }] } })
      // For several photos at once, each is asked about first. Unless a check says otherwise, it shows one thing.
      if (kind === 'items' && (pc.things || !pc.found)) {
        const n = pc.sent.filter((x) => pc.queries[pc.sent.indexOf(x)].kind === 'items').indexOf(id)
        const result = pc.things ? pc.things(n) : { worn: false, occasions: [], items: [{ name: 'Thing', category: 'tops', type: 'tshirt', colour: 'navy', pattern: 'plain', box: [5, 5, 95, 95], on: null }] }
        return send(200, result ? { state: 'done', result, picture: false } : { state: 'working' })
      }
      // New things are compared with the wardrobe. Unless a check says otherwise, none of them is there.
      if (kind === 'worn' && !pc.worn) return send(200, { state: 'done', result: { rows: [] }, picture: false })
      if (!pc.finish || pc.hold === kind) return send(200, { state: 'working' })
      const asked = pc.queries[pc.sent.indexOf(id)]
      if (pc.finish === 'no') return send(200, { state: 'failed', result: null, note: 'Hermes did not answer' })
      if (kind === 'items') return send(200, { state: 'done', result: pc.found, picture: false })
      if (kind === 'worn') return send(200, { state: 'done', result: { rows: pc.worn }, picture: false })
      if (asked.several && pc.count > 1) return send(200, { state: 'done', result: { ...tee, items: pc.count }, picture: false })
      if (asked.only) {
        const known = [...SUIT.items, ...BED.items, ...BAGS.items].find((i) => asked.only.toLowerCase().startsWith(i.name.toLowerCase())) ?? { ...BED.items[0], name: asked.only }
        return send(200, { state: 'done', result: kind === 'flatlay' ? null : { ...tee, view: 'worn', name: known.name, category: known.category, type: known.type, colours: [{ colour: known.colour, share: 100 }], pattern: known.pattern }, picture: kind !== 'details' })
      }
      const view = pc.views?.[pc.sent.indexOf(id)] ?? 'front'
      const result = kind === 'flatlay' ? null : { ...tee, view, ...pc.seen, ...pc.each?.[pc.sent.indexOf(id)] }
      if (pc.finish === 'broken') return send(200, { state: 'failed', result: null, note: 'Hermes did not answer' })
      const drawn = kind === 'flatlay' || (kind === 'photo' && (view === 'front' || view === 'back'))
      if (pc.finish === 'fail' && drawn) return send(200, { state: 'failed', result, note: 'Hermes made no picture. It said: no' })
      return send(200, { state: 'done', result, picture: drawn })
    })
  await box.restart()
  return pc
}
const CODE = 'a-code-that-is-long-enough'

async function connect(page) {
  const text = Buffer.from(JSON.stringify({ url: 'https://home-pc.example.ts.net:8443', code: CODE })).toString('base64url')
  await page.goto(`${url}#/pair/${text}`)
  await button(page, 'Connect').click()
  await page.getByText('Done by').waitFor()
  await page.goto(`${url}#/`)
}
async function paired(box) {
  const page = await box.page()
  await connect(page)
  await page.getByText('Start with a few clothes').waitFor()
  return page
}

async function withKey(box, { auto = true } = {}) {
  const page = await box.page()
  await page.goto(`${url}#/settings/ai`)
  await page.getByText('Use an OpenAI key instead').click()
  await page.getByLabel('OpenAI key').fill('sk-good-1234')
  await page.getByRole('button', { name: 'Check and save key' }).click()
  await page.getByText('ends in 1234').waitFor()
  if (!auto) await page.getByLabel('Make flat-lays automatically').uncheck()
  await page.goto(`${url}#/`)
  await page.getByText('Start with a few clothes').waitFor()
  return page
}
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
const button = (page, name) => page.getByRole('button', { name, exact: true })
/** Waits until this many items show their flat-lay first */
const flats = (page, n, timeout = 20000) => page.waitForFunction((n) => document.querySelectorAll('.grid .tile.flat').length === n, n, { timeout })
/** On the page of an item: its flat-lay, and then the photo */
const flatFirst = (page) => page.locator('.gallery-count').getByText('1/2').waitFor({ timeout: 15000 })

/** Three tops, bottoms and shoes, straight into storage */
const clothes = [['tops', 'shirt', 'green', 'Batik Shirt'], ['tops', 'shirt', 'white', 'Linen Shirt'], ['bottoms', 'chinos', 'beige', 'Beige Chinos'], ['bottoms', 'trousers', 'navy', 'Navy Trousers'], ['shoes', 'loafers', 'brown', 'Brown Loafers']]
const fill = (page) =>
  page.evaluate(async (clothes) => {
    const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
    const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
    const t = db.transaction(['garments', 'images'], 'readwrite')
    clothes.forEach(([category, type, colour, name], i) =>
      t.objectStore('garments').put({ id: `c${i}`, name, brand: '', category, type, colours: [colour], pattern: 'plain', warmth: 1, occasions: ['casual', 'smart'], rain: false, condition: null, tags: [], pictures: [{ full: `f${i}`, thumb: `t${i}`, view: 'front', job: null }], pending: [], arranged: false, asked: true, edited: [], favourite: false, created: 100 - i, updated: 1, deleted: null }))
    await new Promise((r) => (t.oncomplete = r))
    db.close()
  }, clothes)
const answer = { outfits: [{ items: [1, 3, 5], why: 'The batik answers the theme.' }, { items: [2, 4, 5, 99], why: 'A lighter look.' }, { items: [5], why: 'Not an outfit.' }] }

const checks = [
  ['AI: puts outfits together for an event in your own words', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    const own = page.getByLabel('Or describe it in your own words')
    await describe(page, 'Beach wedding, <b>batik</b> theme', 'Hot')
    await page.getByText('Looking through your 5 items').waitFor()
    await shot(page, 'dress-asking')
    pc.dress = { state: 'done', result: answer }
    await page.getByText('The batik answers the theme.').waitFor()
    await page.getByText('“Beach wedding, <b>ba…”, hot').waitFor()
    await page.getByText('Picked by AI from your wardrobe').waitFor()
    // Only what is a whole outfit: after the second comes the first again.
    await button(page, 'Another').click()
    await page.getByText('A lighter look.').waitFor()
    await button(page, 'Another').click()
    await page.getByText('The batik answers the theme.').waitFor()
    assert.deepEqual(Object.keys(pc.wish).sort(), ['event', 'items', 'weather'])
    assert.match(pc.wish.items[0], /^Batik Shirt; Shirt; Green/)
    assert.match(pc.wish.weather, /^Hot/)
    await wait(300)
    assert.equal(pc.jobs.size, 0, 'nothing stays on the PC')
    await shot(page, 'dress-ai')
    await button(page, 'Save').click()
    await button(page, 'Saved').waitFor()
    // The longest words these buttons have, also on a narrow phone
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 })
      const room = await page.locator('.today-acts').evaluate((t) =>
        [...t.children].flatMap((b) => {
          const words = document.createRange()
          words.selectNodeContents(b)
          const [box, inside] = [b, words].map((x) => x.getBoundingClientRect())
          return [inside.left - box.left, box.right - inside.right, t.getBoundingClientRect().right - box.right + 6]
        }),
      )
      assert(Math.min(...room) >= 6, `${width}: ${room.map(Math.round)}`)
      await shot(page, `save-ai-${width}`)
    }
    // The event in the owner's own words is recognised.
    const marks = await page.evaluate(async () => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const all = await new Promise((r) => (db.transaction('outfits').objectStore('outfits').getAll().onsuccess = (e) => r(e.target.result)))
      db.close()
      return all.map((o) => o.occasions)
    })
    assert.deepEqual(marks, [['wedding']])

    // While the PC does something else, and calling it off
    pc.dress = { state: 'queued' }
    await describe(page)
    await page.getByText('The Host PC is finishing something else first').waitFor()
    await button(page, 'Cancel').click()
    await own.waitFor()
    await wait(300)
    assert.equal(pc.jobs.size, 0, 'called off on the PC too')

    // Without the PC the app's own rules help, for an event they recognise
    pc.off = true
    await button(page, 'Ask the AI').click()
    await page.getByText('This is the app’s own suggestion for a wedding.').waitFor()
    await page.locator('.today-look .board').waitFor()
    await shot(page, 'dress-failed')
    pc.off = false
    pc.dress = { state: 'failed', note: 'Hermes stopped: no' }
    await button(page, 'Try again').click()
    await page.getByText('The AI on the Host PC stopped').waitFor()
    pc.dated = true
    await button(page, 'Try again').click()
    await page.getByText('The Host PC needs an update').waitFor()
    await describe(page, 'Something with aunt Mei')
    await page.getByText('Choose the occasion that comes closest').waitFor()
    assert.equal(await page.locator('.today .board').count(), 0)
    // An older PC still does everything it did before
    await page.goto(`${url}#/settings/ai`)
    await button(page, 'Check connection').click()
    await page.locator('dd').getByText('Connected', { exact: true }).waitFor()
  }],
  ['AI: is told what suits the owner, never the name, and is not offered what they leave out', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    await page.goto(`${url}#/profile`)
    await page.getByLabel('Name').fill('Zebedee')
    for (const c of ['Male', 'Hot all year', 'Smart']) await button(page, c).click()
    await page.locator('.folds > div > button').first().click()
    await page.locator('.folds .chips').getByRole('button', { name: 'Shirt', exact: true }).click()
    await wait(200)
    const askIt = async () => {
      pc.wish = null
      await describe(page, 'Garden party')
      for (let i = 0; i < 50 && !pc.wish; i++) await wait(100)
      return pc.wish
    }
    const wish = await askIt()
    assert.equal(wish.about, 'male; lives where it is hot all year; likes any of these styles: smart')
    assert(!JSON.stringify(wish).includes('Zebedee'))
    assert(wish.items.length && !wish.items.some((i) => /; Shirt;/.test(i)), wish.items.join(' | '))
    // A PC that has not been updated for profiles still answers.
    pc.plain = true
    await button(page, 'Cancel').click()
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor({ state: 'detached' })
    assert(!('about' in (await askIt())))
  }],
  ['AI: looks at something that might be bought, and makes its flat-lay only once it is', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    const check = async () => {
      await page.goto(`${url}#/wishlist`)
      const chooser = await gallery(page, 'Wishlist')
      await chooser.setFiles([{ name: 'shop.png', mimeType: 'image/png', buffer: png }])
    }
    await check()
    await page.locator('.wishes').getByText('Looking at the photo').click()
    await page.getByText('Looking at the photo.').waitFor()
    pc.finish = true
    await page.locator('.verdict').waitFor()
    await page.getByText('Too early to say').waitFor()
    await wait(300)
    assert.deepEqual(pc.kinds, ['details'], 'only its details are asked for')
    await page.goto(`${url}#/`)
    await page.getByText('5 items', { exact: true }).waitFor()
    await page.goto(`${url}#/wishlist`)
    await page.locator('.wishes button').click()
    await button(page, 'I bought it').click()
    await flatFirst(page)
    assert.deepEqual(pc.kinds, ['details', 'flatlay'])

    // Several at once are looked at one after the other, and listed with their answers.
    const n = pc.sent.length
    pc.finish = false
    pc.each = { [n]: { name: 'White shirt', type: 'shirt', colours: [{ colour: 'white', share: 100 }], pattern: 'plain' }, [n + 1]: { name: 'Lilac polo', type: 'polo', colours: [{ colour: 'purple', share: 100 }], pattern: 'plain' } }
    await page.goto(`${url}#/wishlist`)
    const many = await gallery(page, 'Wishlist')
    await many.setFiles([1, 2].map((i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
    const list = page.locator('.wishes')
    await list.locator('.spin').nth(1).waitFor()
    await shot(page, 'check-several')
    pc.finish = true
    await list.getByRole('button', { name: 'White Shirt Maybe not 1 similar in your wardrobe', exact: true }).waitFor({ timeout: 20000 })
    await list.getByRole('button', { name: /^Lilac Polo Too early to say Makes \d+ new outfits?, goes with \d items?$/ }).waitFor()
    for (const name of ['White Shirt', 'Lilac Polo']) await (await list.getByText(name).click(), await button(page, 'Not for me').click(), await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click(), list.getByText(name).waitFor({ state: 'detached' }))
    pc.each = null

    // Without the PC the photo waits, and the details can be filled in by hand.
    pc.off = true
    await check()
    await page.locator('.wishes button').click()
    await page.getByText(/The AI will look at it later|Looking at the photo\./).waitFor()
    await button(page, 'Fill in the details yourself').click()
    await change(page, 'Category', 'Shoes', 'Boots')
    await change(page, 'Colour', 'Black')
    await page.locator('.verdict').waitFor()
    await button(page, 'Not for me').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    // One the AI cannot make out
    pc.off = false
    pc.seen = { is_clothing: false }
    await check()
    await page.locator('.wishes button').click()
    await page.getByText('No clothing, shoes, bag or accessory was recognised').waitFor({ timeout: 30000 })
    assert.equal(await fact(page, 'Category'), 'Not set') // there to be filled in
    assert.equal(await page.locator('.verdict').count(), 0)
  }],
  ['AI: can be tried as if the PC or the internet were not there, and goes on afterwards', async (box) => {
    const pc = await standInPc(box)
    pc.finish = true
    let asked = 0
    await box.context.route('https://home-pc.example.ts.net:8443/**', (route) => (asked++, route.fallback()))
    const page = await paired(box)
    await fill(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    const pretend = async (what) => {
      await page.goto(`${url}#/settings/try`)
      await page.getByRole('group', { name: 'Pretend that' }).getByRole('button', { name: what, exact: true }).click()
    }
    const badge = page.locator('.bar .test')
    const own = () => describe(page, 'Wedding dinner')
    // --- the PC is off
    await pretend('Host PC is offline')
    await page.getByText('The app now behaves as if this were true').waitFor()
    await shot(page, 'pretend-settings')
    assert.equal(await badge.innerText(), 'Host PC offline')
    await wait(1500)
    asked = 0
    await page.goto(`${url}#/settings/ai`)
    await button(page, 'Check connection').click()
    await page.getByText('The Host PC did not answer. Check that it is on').first().waitFor()
    await page.goto(`${url}#/`)
    const chooser = await gallery(page, 'Items')
    await chooser.setFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }])
    await page.getByText('Details and flat-lays are taking a break').waitFor()
    await page.locator('.pic em').getByText('Waiting', { exact: true }).waitFor()
    await shot(page, 'pretend-pc')
    await own()
    await page.getByText('The AI could not be asked.').waitFor()
    await page.getByText('This is the app’s own suggestion for a wedding.').waitFor()
    // It stays, also after the app was closed.
    await page.reload()
    await page.goto(`${url}#/`)
    await badge.getByText('Host PC offline').waitFor()
    // --- no internet at all
    await pretend('No internet')
    assert.equal(await badge.innerText(), 'No internet')
    await page.goto(`${url}#/settings/version`)
    await button(page, 'Check for updates').click()
    await button(page, 'You are offline').waitFor()
    await page.goto(`${url}#/`)
    await page.locator('.pic em').getByText('Waiting for internet').waitFor()
    await shot(page, 'pretend-net')
    await own()
    await page.getByText('This device has no connection.').waitFor()
    assert.equal(asked, 0, 'nothing reached the PC')
    assert.equal(pc.sent.length, 0)
    // --- and back
    await pretend('All is well')
    assert.equal(await badge.innerText(), 'Test')
    await page.goto(`${url}#/`)
    await flats(page, 1)
    assert.equal(pc.sent.length, 1)
  }],
  ['AI: asks OpenAI for outfits when there is a key instead', async (box) => {
    const ai = await standIn(box, {
      details: () => [200, { output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(answer) }] }], usage: { input_tokens: 20000, output_tokens: 2000 } }],
    })
    const page = await withKey(box)
    await fill(page)
    await page.reload()
    await describe(page, 'Garden party')
    await page.getByText('The batik answers the theme.').waitFor()
    assert.equal(ai.calls.details, 1)
    const sent = JSON.parse(ai.bodies[0][1])
    assert(!sent.input.includes('The wearer:'))
    assert(sent.input.includes('Event: Garden party') && sent.input.includes('1. Batik Shirt') && sent.store === false)
    await page.goto(`${url}#/settings/ai`)
    await page.locator('dd').getByText('US$0.00').waitFor()
  }],
  ['AI: refuses a wrong key, and keeps a right one', async (box) => {
    await standIn(box)
    const page = await box.page()
    await page.goto(`${url}#/settings/ai`)
    await page.getByText('Use an OpenAI key instead').click()
    await page.getByLabel('OpenAI key').fill('sk-bad')
    await button(page, 'Check and save key').click()
    await page.getByText('OpenAI did not accept the key').waitFor()
    await page.getByLabel('OpenAI key').fill('sk-good-1234')
    await button(page, 'Check and save key').click()
    await page.getByText('ends in 1234').waitFor()
    await shot(page, 'ai-settings')
  }],
  ['AI: a photo fills itself in and gets a flat-lay without a question', async (box) => {
    const ai = await standIn(box)
    const page = await withKey(box)
    await add(page, 1, 'Take photo')
    await page.getByText('Navy Striped Tee', { exact: true }).waitFor()
    await flats(page, 1)
    await shot(page, 'ai-wardrobe')
    assert.equal(await page.getByText('to check').count(), 0)
    await page.getByRole('link', { name: 'Navy Striped Tee' }).click()
    await flatFirst(page)
    await shot(page, 'flat-first')
    for (const [row, is] of [['Category', 'Tops'], ['Pattern', 'Stripes'], ['Material', 'Cotton'], ['Warmth', 'Light'], ['Occasion', 'Casual']]) assert.equal(await fact(page, row), is)
    assert.equal(await fact(page, 'Colours'), 'Navy, White', 'a colour on 5% of the item is left out')
    assert.deepEqual(ai.calls, { models: 1, details: 1, flatlay: 1 })
    const [, ask] = ai.bodies.find(([k]) => k === 'details')
    assert.equal(JSON.parse(ask).model, 'gpt-6-luna')
    const [, form] = ai.bodies.find(([k]) => k === 'flatlay')
    for (const part of ['gpt-image-2.6-sunburst', 'name="image[]"', 'Recreate this exact item']) assert(form.includes(part), part)
    await page.goto(`${url}#/settings/ai`)
    await page.getByText('US$0.05').waitFor()
  }],
  ['AI: asks before replacing a flat-lay, and keeps the old one until then', async (box) => {
    const ai = await standIn(box)
    const page = await withKey(box)
    await add(page)
    await flats(page, 1)
    await page.locator('.grid a').click()
    await button(page, 'Photos').click()
    const menu = async () => {
      await button(page, 'Navy Striped Tee, picture 1').click()
      await button(page.locator('.viewer'), 'Make a new flat-lay').click()
    }
    await menu()
    const window = page.getByRole('alertdialog')
    await window.getByText('It will replace the current one').waitFor()
    await shot(page, 'replace')
    await button(window, 'Cancel').click()
    await wait(400)
    assert.equal(ai.calls.flatlay, 1, 'nothing is made without a yes')
    await button(page.locator('.viewer'), 'Make a new flat-lay').click() // still large
    await button(window, 'Make new').click()
    await button(page, 'Done').click()
    await button(page, 'Replace the current one').waitFor()
    await shot(page, 'replace-compare')
    await button(page, 'Keep the current one').click()
    await page.locator('.gallery-count').getByText('1/2').waitFor()
    assert.equal(ai.calls.flatlay, 2)
  }],
  ['AI: several photos are each done once', async (box) => {
    const ai = await standIn(box)
    const page = await withKey(box)
    await add(page, 4)
    await flats(page, 4)
    assert.deepEqual([ai.calls.details, ai.calls.flatlay], [8, 4], 'each is looked at once before it is matched, and described once')
  }],
  ['AI: never changes what the owner has set', async (box) => {
    await standIn(box, { details: () => wait(1500).then(() => null) })
    const page = await withKey(box, { auto: false })
    await box.context.setOffline(true)
    await add(page)
    await page.locator('.grid a').click()
    await page.getByText('The app looks at it as soon as there is internet.').waitFor()
    await button(page, 'Fill it in myself').click()
    await change(page, 'Category', 'Bottoms')
    await change(page, 'Colour', 'Red')
    await box.context.setOffline(false) // and now the AI looks at it, while the owner is still at it
    await page.getByText('Filling in the details').waitFor()
    await says(page, 'Pattern', 'Stripes')
    for (const [row, is] of [['Category', 'Bottoms'], ['Colour', 'Red'], ['Occasion', 'Casual']]) assert.equal(await fact(page, row), is)
  }],
  ['AI: waits while offline, then carries on by itself', async (box) => {
    const ai = await standIn(box)
    const page = await withKey(box)
    await box.context.setOffline(true)
    await add(page)
    await page.getByText('Waiting for internet').waitFor()
    await wait(500)
    assert.equal(ai.calls.details + ai.calls.flatlay, 0)
    await box.context.setOffline(false)
    await flats(page, 1)
  }],
  ['AI: stops when there is no credit, says so, and goes on when asked', async (box) => {
    let empty = true
    const none = () => (empty ? [429, { error: { code: 'insufficient_quota', message: 'x' } }] : null)
    const ai = await standIn(box, { details: none, flatlay: none })
    const page = await withKey(box)
    // With several photos it stops before they are matched, and nothing is lost.
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Add photos').click()])
    await chooser.setFiles(Array.from({ length: 3 }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
    await page.getByText('Your OpenAI account has no credit left').waitFor()
    await wait(500)
    assert(ai.calls.details <= 3 && !ai.calls.flatlay, 'does not keep asking')
    await button(page, 'Match them yourself').click()
    await button(page, 'Create 3 items').click()
    await page.getByText('on hold until something is put right').waitFor()
    await wait(500)
    assert(ai.calls.details <= 4 && ai.calls.flatlay <= 1, 'nor later')
    await shot(page, 'ai-hold')
    empty = false
    await page.getByRole('button', { name: /on hold/ }).click()
    await page.getByText('Your OpenAI account has no credit left').waitFor()
    await button(page, 'Try again').click()
    await page.goto(`${url}#/`)
    await flats(page, 3)
  }],
  ['AI: an unverified account still gets details', async (box) => {
    await standIn(box, { flatlay: () => [403, { error: { message: 'Your organization must be verified to use the model' } }] })
    const page = await withKey(box)
    await add(page)
    await page.getByText('on hold until something is put right').waitFor()
    await page.getByText('Navy Striped Tee', { exact: true }).waitFor()
    await page.goto(`${url}#/settings/ai`)
    await page.getByText('OpenAI wants you to verify your organisation').waitFor()
  }],
  ['AI: never pays twice by itself when closed half-way', async (box) => {
    const ai = await standIn(box, { flatlay: (n) => (n === 1 ? new Promise(() => {}) : null) })
    let page = await withKey(box)
    await add(page)
    await page.getByText('Making flat-lay').waitFor()
    page = await box.restart()
    await page.goto(`${url}#/`)
    await page.getByText('Needs a look').waitFor()
    await wait(400)
    assert.equal(ai.calls.flatlay, 1)
    await page.locator('.grid a').click()
    await page.getByText('may already have charged').waitFor()
    await button(page, 'Try again').click()
    await flatFirst(page)
  }],
  ['AI: two open windows share the work', async (box) => {
    const ai = await standIn(box, { details: () => wait(300).then(() => null) })
    const page = await withKey(box)
    const other = await box.context.newPage()
    await other.goto(`${url}#/`)
    await other.getByText('Start with a few clothes').waitFor()
    await add(page, 2)
    await flats(page, 2)
    await flats(other, 2)
    await other.getByText('Navy Striped Tee', { exact: true }).nth(1).waitFor()
    assert.deepEqual([ai.calls.details, ai.calls.flatlay], [4, 2])
  }],
  ['AI: a photo without clothing is reported, not filed', async (box) => {
    await standIn(box, { details: () => [200, { output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ ...tee, is_clothing: false }) }] }] }] })
    const page = await withKey(box, { auto: false })
    await add(page)
    await page.getByText('Needs a look').waitFor()
    await page.getByText('1 new item to finish').waitFor()
    await page.locator('.grid a').click()
    await page.getByText('No clothing, shoes, bag or accessory was recognised').waitFor()
  }],
  ['AI by PC: connects by link, hands photos over, and collects them later', async (box) => {
    const pc = await standInPc(box)
    let page = await paired(box)
    await add(page, 2)
    await page.getByText('Filling in').first().waitFor()
    await page.locator('.grid a').first().click()
    await page.getByText('Making the details and flat-lay').waitFor()
    await shot(page, 'pc-working')
    await page.locator('.at-work .spin').waitFor()
    assert.deepEqual(pc.queries.map((q) => q.kind), ['items', 'items', 'photo', 'photo'])
    page = await box.restart() // the app is closed while the PC works
    pc.finish = true
    await page.goto(`${url}#/`)
    await flats(page, 2)
    await page.getByText('Navy Striped Tee', { exact: true }).nth(1).waitFor()
    assert.equal(new Set(pc.sent).size, 4, 'nothing is sent twice')
    await wait(300)
    assert.equal(pc.jobs.size, 0, 'the PC is told to delete its copies')
    await page.goto(`${url}#/settings/ai`)
    await button(page, 'Check connection').click()
    await page.locator('dd').getByText('Connected', { exact: true }).waitFor()
    await shot(page, 'pc-settings')
  }],
  ['AI by PC: recognises front and back, makes a flat-lay of each, and leaves other photos alone', async (box) => {
    const pc = await standInPc(box)
    pc.views = ['back', 'front', 'worn', 'other']
    pc.finish = true
    const page = await paired(box)
    await add(page) // the back happens to be photographed first
    await flats(page, 1)
    await page.locator('.grid a').click()
    await button(page, 'Photos').click()
    const more = async (what, n) => {
      await button(page, 'Add photos').click()
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog.menu').getByRole('button', { name: what }).click()])
      await chooser.setFiles(Array.from({ length: n }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
    }
    await more('Choose from gallery', 3)
    await page.waitForFunction(() => document.querySelectorAll('[data-picture]').length === 5)
    for (let i = 0; i < 100 && (pc.sent.length < 5 || pc.jobs.size); i++) await wait(150)
    await page.locator('.working').waitFor({ state: 'detached' })
    await more('Add a photo of me', 1)
    await page.waitForFunction(() => document.querySelectorAll('[data-picture]').length === 6)
    await wait(500)
    assert.deepEqual(pc.kinds, ['photo', 'details', 'details', 'details', 'flatlay'], 'a photo of the owner is not sent')
    await button(page, 'Done').click()
    await page.locator('.gallery-count').getByText('1/7').waitFor()
    const saved = await page.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const get = db.transaction('garments').objectStore('garments').getAll()
      return new Promise((r) => (get.onsuccess = () => r(get.result[0].pictures.map((p) => `${p.flat ? 'flat ' : ''}${p.view}${p.mine ? ' mine' : ''}`))))
    })
    assert.deepEqual(saved, ['flat front', 'flat back', 'front', 'back', 'worn', 'worn mine', 'other'])
  }],
  ['AI by PC: waits for a helper that must be updated first', async (box) => {
    const pc = await standInPc(box)
    pc.finish = true
    const page = await paired(box)
    pc.old = true
    await add(page)
    await page.getByText('taking a break').waitFor()
    await page.goto(`${url}#/settings/ai`)
    await page.getByText('needs an update').waitFor()
    await page.locator('dd').getByText('Needs attention', { exact: true }).waitFor()
    const lines = await page.locator('.setting dl').first().locator('dt').evaluateAll((all) => all.map((e) => e.getClientRects().length && e.offsetHeight / parseFloat(getComputedStyle(e).lineHeight)))
    assert(lines.every((n) => n < 1.5), 'labels stay on one line')
    await page.locator('.setting dl').first().scrollIntoViewIfNeeded()
    await shot(page, 'pc-old')
    pc.old = false
    await page.goto(`${url}#/`)
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await flats(page, 1)
  }],
  ['AI by PC: hands over and collects many photos, several at once, also when the connection breaks off', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    // How many requests are under way, and photos before anything else
    let now = 0, peak = 0, cut = 0
    const order = []
    await box.context.route('https://home-pc.example.ts.net:8443/jobs/**', async (route) => {
      const method = route.request().method()
      peak = Math.max(peak, ++now)
      if (method !== 'DELETE') order.push(method)
      await wait(150)
      now--
      // The tenth photo is lost on the way
      if (method === 'PUT' && ++cut === 10) return route.abort()
      return route.fallback()
    })
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(60, 80)
      canvas.getContext('2d').fillRect(10, 10, 40, 60)
      const blob = await canvas.convertToBlob({ type: 'image/jpeg' })
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction(['garments', 'images'], 'readwrite')
      for (let i = 0; i < 24; i++) {
        t.objectStore('images').put({ id: `mf${i}`, blob })
        t.objectStore('images').put({ id: `mt${i}`, blob })
        t.objectStore('garments').put({ id: `m${i}`, name: '', brand: '', category: null, type: null, colours: [], pattern: null, warmth: null, occasions: [], rain: false, condition: null, tags: [], pictures: [{ full: `mf${i}`, thumb: `mt${i}`, view: null, job: { kind: 'photo', fill: true, state: 'queued' } }], pending: [], arranged: false, asked: true, edited: [], favourite: false, created: 100 - i, updated: 1, deleted: null })
      }
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    })
    await page.reload()
    for (let i = 0; i < 300 && new Set(pc.sent).size < 24; i++) await wait(100)
    assert.equal(new Set(pc.sent).size, 24, 'all photos arrive')
    assert(pc.sent.length <= 24, 'and each once')
    assert(peak > 3 && peak <= 6, `at once: ${peak}`)
    assert(!order.slice(0, 10).includes('GET'), 'photos go first')
    pc.finish = true
    await flats(page, 24, 45000)
    const items = await page.evaluate(async () => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      return new Promise((r) => (db.transaction('garments').objectStore('garments').getAll().onsuccess = (e) => r(e.target.result.map((g) => [g.name, g.category, g.pictures.filter((p) => p.flat).length, g.pictures.find((p) => p.job)]))))
    })
    assert(items.length === 24 && items.every(([name, category, fresh, job]) => name && category === 'tops' && fresh === 1 && !job), JSON.stringify(items.slice(0, 3)))
    for (let i = 0; i < 50 && pc.jobs.size; i++) await wait(100)
    assert.equal(pc.jobs.size, 0, 'nothing stays on the PC')
  }],
  ['AI by PC: several items in one photo, the owner chooses, and what is worn becomes an outfit', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, count: 5, found: SUIT })
    const page = await paired(box)
    await fill(page)
    // The owner has trainers and a watch like those in the photo already.
    await page.evaluate(async () => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction('garments', 'readwrite').objectStore('garments')
      const one = await new Promise((r) => (t.get('c0').onsuccess = (e) => r(e.target.result)))
      t.put({ ...one, id: 'own-shoes', name: 'My Trainers', category: 'shoes', type: 'trainers', colours: ['white'] })
      t.put({ ...one, id: 'own-watch', name: 'My Watch', category: 'accessories', type: 'watch', colours: ['metallic'] })
      await new Promise((r) => (t.transaction.oncomplete = r))
      db.close()
    })
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    await choose(page, 'Items', sample('fitting-room'))
    const notice = page.getByRole('button', { name: '1 photo shows several items' })
    await notice.waitFor({ timeout: 15000 })
    await page.locator('.pic em').getByText('5 items found').waitFor()
    await shot(page, 'several-wardrobe')
    assert.deepEqual(pc.queries, [{ kind: 'items' }], 'found without anything being made yet')
    await notice.click()
    await page.getByRole('heading', { name: 'Items in This Photo' }).waitFor()
    await button(page, 'Add 3 items and outfit').waitFor()
    await page.getByText('You may already own this: My Trainers').waitFor()
    await page.getByText('Together with what you already own: My Trainers and My Watch').waitFor()
    await page.locator('.founds img').nth(4).waitFor()
    await shot(page, 'several-page')
    // In the photo and in the list, it is the same choice.
    await page.locator('.marked').getByRole('button', { name: '5 Silver bracelet watch' }).click()
    await button(page, 'Add 4 items and outfit').waitFor()
    await page.locator('.founds button').nth(4).click()
    // With nothing ticked, there is no outfit to save either.
    for (const n of [0, 1, 2]) await page.locator('.founds button').nth(n).click()
    assert.equal(await page.locator('.asfit').count(), 0)
    assert(await button(page, 'Add items').isDisabled())
    await page.locator('.founds button').nth(0).click()
    await button(page, 'Add 1 item and outfit').waitFor() // with the two that are owned
    for (const n of [1, 2]) await page.locator('.founds button').nth(n).click()
    await page.locator('.asfit > button').click()
    await button(page, 'Add 3 items').waitFor()
    await page.locator('.asfit > button').click()
    await page.locator('.asfit input').fill('Autumn Walk')
    await page.locator('.asfit input').scrollIntoViewIfNeeded()
    await shot(page, 'several-outfit')
    pc.finish = false
    await button(page, 'Add 3 items and outfit').click()
    await page.getByText('3 new items and 1 outfit. Details and flat-lays are being made.').waitFor()
    assert.equal(await notice.count(), 0)
    await shot(page, 'several-added')
    pc.finish = true
    await flats(page, 3)
    assert.equal(await page.getByText('are being made').count(), 0)
    assert.deepEqual(pc.queries.slice(1).map((q) => q.only).sort(), SUIT.items.slice(0, 3).map((i) => i.name.replace(/(^|[ -])(.)/g, (m) => m.toUpperCase())).sort().map((n) => pc.queries.find((q) => q.only?.toLowerCase() === n.toLowerCase()).only))
    assert(pc.queries.slice(1).every((q) => q.kind === 'photo' && !q.several), JSON.stringify(pc.queries))
    const [garments, outfits, images] = await stored(page, 'garments', 'outfits', 'images')
    const fresh = garments.filter((g) => g.pictures.some((p) => p.only) && !g.deleted)
    assert.equal(fresh.length, 3)
    assert(fresh.every((g) => !g.pending.length && g.pictures[0].flat && g.pictures[0].view === 'front' && g.pictures[1].view === 'worn'), 'drawn from the front, although worn')
    assert(garments.some((g) => g.deleted && !g.pictures.length), 'the photo itself is gone')
    assert.equal(images, 3 * 4, 'and so are its pictures')
    assert.equal(outfits[0].name, 'Autumn Walk')
    assert.deepEqual([...outfits[0].items].sort(), [...fresh.map((g) => g.id), 'own-shoes', 'own-watch'].sort())
    assert.deepEqual(outfits[0].occasions, ['casual', 'smart'])
    await page.goto(`${url}#/outfits`)
    await page.locator('.outfit-card').getByText('Autumn Walk').waitFor()
    await shot(page, 'several-outfits')
  }],
  ['AI by PC: several items for the wishlist, and things laid out are no outfit', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, count: 5, found: SUIT })
    const page = await paired(box)
    await choose(page, 'Wishlist', sample('fitting-room'))
    const row = page.locator('.wishes button').getByText('5 items found in this photo')
    await row.waitFor({ timeout: 15000 })
    await shot(page, 'several-wishlist')
    await row.click()
    await button(page, 'Add 5 to Wishlist').waitFor()
    // A photo that was not meant can go at once, after a question.
    await button(page, 'Delete photo').click()
    await page.getByRole('alertdialog').getByText('Nothing from it has been added yet.').waitFor()
    await shot(page, 'several-delete')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await button(page, 'Delete photo').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.getByText('Nothing here yet.').waitFor()
    const [gone, left] = await stored(page, 'garments', 'images')
    assert(gone.every((g) => g.deleted) && left === 0, 'nothing of it is left')
    assert.equal(pc.queries.length, 2, 'and nothing was made of it')
    pc.queries.length = pc.sent.length = 0
    await choose(page, 'Wishlist', sample('fitting-room'))
    await row.click({ timeout: 15000 })
    await button(page, 'Add 5 to Wishlist').waitFor()
    assert.equal(await page.locator('.asfit').count(), 0, 'nothing that is not owned becomes an outfit')
    for (const n of [1, 3, 4]) await page.locator('.founds button').nth(n).click()
    await shot(page, 'several-wish-page')
    await button(page, 'Add 2 to Wishlist').click()
    await page.locator('.wishes em').nth(1).waitFor({ timeout: 15000 })
    for (let i = 0; i < 100 && pc.queries.length < 4; i++) await wait(100)
    assert.deepEqual(pc.queries.map((q) => q.kind), ['details', 'items', 'details', 'details'], 'no flat-lay before it is bought')
    const names = async () => (await page.locator('.wishes b').allInnerTexts()).sort()
    assert.deepEqual(await names(), ['Beige Overcoat', 'Light Blue Jeans'])
    await page.locator('.wishes button').getByText('Beige Overcoat').click()
    await button(page, 'I bought it').click()
    await flatFirst(page)
    assert.deepEqual([pc.queries.at(-1).kind, pc.queries.at(-1).only], ['flatlay', 'Beige Overcoat'], 'then it is drawn, and only it')

    // On a bed: no outfit. And the owner may say that it is one item after all.
    Object.assign(pc, { count: 6, found: BED })
    await page.goto(`${url}#/`)
    await choose(page, 'Items', sample('clothes-on-bed'))
    await page.getByRole('button', { name: '1 photo shows several items' }).click({ timeout: 15000 })
    await button(page, 'Add 6 items').waitFor()
    assert.equal(await page.locator('.asfit').count(), 0)
    await shot(page, 'several-bed')
    const before = pc.queries.length
    assert.deepEqual(await page.locator('.match-foot button').allInnerTexts(), ['Combine items', 'Add 6 items'])
    for (let n = 0; n < 6; n++) await page.locator('.founds button').nth(n).click()
    assert(await button(page, 'Add items').isDisabled(), 'nothing is ticked, so nothing can be added')
    // All of it is one item.
    await button(page, 'Combine items').click()
    for (let n = 0; n < 6; n++) await page.locator('.founds button').nth(n).click()
    await button(page, 'Combine 6').click()
    assert.deepEqual(await page.locator('.match-foot button').allInnerTexts(), ['Add 1 item'], 'and there is nothing left to combine')
    await button(page, 'Add 1 item').click()
    await page.getByText('White Linen Shirt').waitFor()
    await flats(page, 2)
    assert.deepEqual(pc.queries.slice(before), [{ kind: 'photo', only: 'White Linen Shirt with everything attached to it' }])

    // It was a mistake after all. Meanwhile it has a flat-lay and is part of an outfit.
    await page.getByRole('link', { name: 'White Linen Shirt' }).click()
    await flatFirst(page)
    const one = new URL(page.url()).hash.split('/')[2]
    await page.evaluate(async (id) => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction('outfits', 'readwrite')
      t.objectStore('outfits').put({ id: 'o1', name: 'Old', items: [id], occasions: [], favourite: false, created: 1, updated: 1, deleted: null })
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    }, one)
    await button(page, 'Photos').click()
    await page.getByText('The app found 6 items in one of these photos, and you saved it as one.').waitFor()
    await button(page, 'Choose the items after all').scrollIntoViewIfNeeded()
    await shot(page, 'several-way-back')
    await button(page, 'Choose the items after all').click()
    await button(page, 'Separate White Linen Shirt').click()
    await button(page, 'Add 6 items').waitFor()
    await page.locator('.founds img').nth(5).waitFor()
    await shot(page, 'several-again')
    assert.equal(await button(page, 'Delete photo').count() , 0, 'it is saved already')
    // Going back changes nothing.
    await button(page, 'Back').click()
    await button(page, 'Choose the items after all').click()
    await button(page, 'Separate White Linen Shirt').click()
    for (const n of [2, 3, 4, 5]) await page.locator('.founds button').nth(n).click()
    await button(page, 'Add 2 items').click()
    await page.getByRole('alertdialog').getByText('It is in 1 outfit, and would leave a gap there.').waitFor()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
    await flats(page, 3)
    const [after, kept] = await stored(page, 'garments', 'images')
    assert(after.find((g) => g.id === one).deleted, 'the one item has made way')
    assert.equal(kept, after.filter((g) => !g.deleted).flatMap((g) => [...g.pictures, ...g.pending]).length * 2, 'and no picture is left behind')
  }],
  ['AI by PC: things in one photo that belong together become one item', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, count: 7, found: BAGS })
    const page = await paired(box)
    await choose(page, 'Items', sample('accessories-table'))
    await page.getByRole('button', { name: '1 photo shows several items' }).click({ timeout: 15000 })
    const names = () => page.locator('.founds b').allInnerTexts()
    const numbers = () => page.locator('.marked i').allInnerTexts()
    // What is attached is combined already.
    await button(page, 'Add 5 items').waitFor()
    assert.deepEqual(await names(), ['Burgundy Tote Bag', 'Black Backpack', 'Grey Crossbody Bag', 'Brown Figure Keyring', 'Brown Leather Belt'])
    await page.locator('.founds').getByText('with Black Camera Keyring and Blue Ray Keyring').waitFor()
    assert.deepEqual(await numbers(), ['1', '2', '3', '1', '1', '4', '5'], 'the same number for what belongs together')
    await page.locator('.founds img').nth(6).waitFor()
    await shot(page, 'combined')
    await page.evaluate(() => scrollTo(0, 9999))
    await shot(page, 'combined-list')
    // The rest by hand, in the photo or the list. Back only leaves the combining.
    await button(page, 'Combine items').click()
    await page.locator('.founds button').nth(1).click()
    await page.goBack()
    await button(page, 'Add 5 items').waitFor()
    await button(page, 'Combine items').click()
    assert(await button(page, 'Combine').isDisabled(), 'starts with nothing')
    await page.locator('.marked').getByRole('button', { name: '4 Brown Figure Keyring' }).click()
    assert(await button(page, 'Combine').isDisabled(), 'one thing cannot be combined')
    await page.locator('.founds button').nth(2).click()
    await shot(page, 'combining')
    await button(page, 'Combine 2').click()
    await button(page, 'Add 4 items').waitFor()
    await page.locator('.founds').getByText('with Brown Figure Keyring').waitFor()
    assert.deepEqual(await numbers(), ['1', '2', '3', '1', '1', '3', '4'])
    // Apart and together again, and something that has others already takes them along
    await button(page, 'Separate Burgundy Tote Bag').click()
    await button(page, 'Add 6 items').waitFor()
    await button(page, 'Combine items').click()
    for (const n of [0, 3, 4]) await page.locator('.founds button').nth(n).click()
    await button(page, 'Combine 3').click()
    await button(page, 'Add 4 items').waitFor()
    await page.locator('.founds > li > button[aria-pressed]').nth(3).click()
    await button(page, 'Add 3 items').click()
    await page.getByText('3 new items.').waitFor()
    await flats(page, 3)
    const asked = pc.queries.slice(2).map((q) => `${q.kind} ${q.only}`).sort()
    assert.deepEqual(asked, ['photo Black Backpack', 'photo Burgundy Tote Bag with Black Camera Keyring and Blue Ray Keyring', 'photo Grey Crossbody Bag with Brown Figure Keyring'])
    const [all] = await stored(page, 'garments')
    assert.deepEqual(all.filter((g) => !g.deleted).map((g) => g.name).sort(), ['Black Backpack', 'Burgundy Tote Bag', 'Grey Crossbody Bag'], 'named after the main thing')

    // Saved as one before, and now only part of it is meant: still the same item.
    await page.evaluate(async (found) => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction(['garments', 'outfits'], 'readwrite')
      const all = await new Promise((r) => (t.objectStore('garments').getAll().onsuccess = (e) => r(e.target.result)))
      const g = all.find((x) => x.name === 'Black Backpack')
      const p = g.pictures.find((x) => !x.flat)
      delete p.only
      Object.assign(p, { found, one: true })
      t.objectStore('garments').put({ ...g, name: 'All My Bags', edited: [], tags: ['Travel'] })
      t.objectStore('outfits').put({ id: 'o1', name: 'Old', items: [g.id], occasions: [], favourite: false, created: 1, updated: 1, deleted: null })
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    }, { ...BAGS, then: 'photo', items: BAGS.items.slice(1).map(({ on, ...i }) => ({ ...i, name: i.name.replace(/(^| )./g, (m) => m.toUpperCase()) })) })
    await page.goto(`${url}#/`)
    await page.reload()
    await page.getByRole('link', { name: 'All My Bags' }).click()
    const id = new URL(page.url()).hash.split('/')[2]
    await button(page, 'Photos').click()
    await button(page, 'Choose the items after all').click()
    await button(page, 'Combine items').click()
    for (const n of [2, 5]) await page.locator('.founds button').nth(n).click()
    await button(page, 'Combine 2').click()
    await wait(300)
    for (const b of await page.locator('.founds > li > button[aria-pressed=true]').all().then((l) => l.reverse())) if (!(await b.innerText()).includes('Crossbody')) await b.click()
    await button(page, 'Add 1 item').click()
    await flats(page, 3)
    const [then, outfits, images] = await stored(page, 'garments', 'outfits', 'images')
    const same = then.find((g) => g.id === id)
    assert.deepEqual([same.name, same.tags, same.deleted, same.pictures.length, same.pending.length], ['Grey Crossbody Bag', ['Travel'], null, 2, 0])
    assert.equal(same.pictures[1].only, 'Grey Crossbody Bag with Brown Figure Keyring')
    assert.deepEqual(outfits[0].items, [id], 'so nothing is missing from the outfit')
    assert.equal(images, 12, 'and no picture is left behind')
  }],
  ['AI by PC: one thing with what is attached to it is added without asking', async (box) => {
    const pc = await standInPc(box)
    const tote = { worn: false, occasions: [], items: BAGS.items.filter((i) => /tote|camera|ray/.test(i.name)).map((i) => (i.on ? { ...i, on: 1 } : i)) }
    Object.assign(pc, { finish: true, count: 3, found: tote, hold: 'items' })
    const page = await paired(box)
    await choose(page, 'Items', sample('accessories-table'))
    // Until then it says what it is really doing.
    await page.locator('.grid a').click()
    await page.getByText('Finding the items in this photo').waitFor({ timeout: 15000 })
    await page.getByText('You can then choose which to add.').waitFor()
    await page.locator('.at-work .spin').waitFor()
    await page.goto(`${url}#/`)
    pc.hold = null
    await page.getByText('1 new item. Details and flat-lays are being made.').waitFor({ timeout: 15000 })
    assert.equal(await page.getByText('shows several items').count(), 0)
    await flats(page, 1)
    assert.deepEqual(pc.queries.slice(-2), [{ kind: 'items' }, { kind: 'photo', only: 'Burgundy Tote Bag with Black Camera Keyring and Blue Ray Keyring' }])
    await page.getByRole('link', { name: 'Burgundy Tote Bag' }).click()
    await button(page, 'Photos').click()
    await page.getByText('The app found 3 things in one of these photos that belong together, and saved them as one item.').waitFor()
    await button(page, 'Choose the items after all').scrollIntoViewIfNeeded()
    await shot(page, 'attached-edit')
    // Nothing else is made when it stays as it is.
    await button(page, 'Choose the items after all').click()
    const asked = pc.queries.length
    await button(page, 'Add 1 item').click()
    await button(page, 'Choose the items after all').waitFor()
    await wait(600)
    assert.equal(pc.queries.length, asked)
    await button(page, 'Choose the items after all').click()
    await button(page, 'Separate Burgundy Tote Bag').click()
    await button(page, 'Add 3 items').click()
    await flats(page, 3)

    // For the wishlist too, without a flat-lay. Something beside it that is not attached leaves the choice to the owner.
    await choose(page, 'Wishlist', sample('fitting-room'))
    await page.locator('.wishes em').waitFor({ timeout: 15000 })
    await page.locator('.wishes').getByText('Burgundy Tote Bag').waitFor()
    for (let i = 0; i < 60 && pc.queries.at(-1).kind === 'items'; i++) await wait(100)
    assert.equal(pc.queries.at(-1).kind, 'details')
    pc.found = { ...tote, items: [...tote.items, BAGS.items.at(-1)] }
    await page.goto(`${url}#/`)
    await choose(page, 'Items', sample('clothes-rail'))
    await page.getByRole('button', { name: '1 photo shows several items' }).click({ timeout: 15000 })
    await button(page, 'Add 1 item').waitFor() // the tote is there already
    assert.equal(await page.locator('.founds li').count(), 2)
  }],
  ['AI by PC: a photo of the day fills in the diary, and asks only where it must', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, hold: 'items', found: DAY, worn: [row(1, 'A'), row(2, 'A', false, ['B']), row(3, null), row(4, null)] })
    let page = await paired(box)
    await fill(page)
    await dye(page)
    await page.goto(`${url}#/diary`)
    await page.reload()
    await page.getByRole('button', { name: /^Choose what you wear/ }).waitFor()
    assert((await page.locator('.cal .day').count()) >= 28, 'the whole month')
    await shot(page, 'wear-empty')
    await wearing(page)
    await page.getByText('Finding what you are wearing').waitFor()
    await page.getByText('You can close the app.').waitFor()
    await shot(page, 'wear-looking')
    // The app is closed meanwhile.
    page = await box.restart()
    pc.hold = null
    await page.goto(`${url}#/diary`)
    await page.getByRole('heading', { name: 'Which one is it?' }).waitFor({ timeout: 15000 })
    assert.deepEqual(pc.queries.map((q) => q.kind), ['items', 'worn'])
    if (process.env.SHOTS) (await import('node:fs')).writeFileSync(`${process.env.SHOTS}/wear-sheet.jpg`, pc.sheets[0])
    const card = page.locator('.worn')
    const names = () => card.locator('.worn-about b, .worn-about small').first().innerText()
    assert.equal(await names(), 'Batik Shirt', 'only what is certain counts')
    assert.equal(await button(page, 'Save outfit').count(), 0, 'not before all is clear')
    const news = page.getByRole('region', { name: 'Not in your wardrobe yet' })
    assert.deepEqual(await news.locator('b').allInnerTexts(), ['Brown Loafers', 'Navy Jacket', 'Grey Wool Cap', 'Gold Hoop Earrings'])
    await button(news, 'Add 3 items').waitFor() // not the earrings
    await page.locator('.which h3 img').waitFor()
    await news.locator('img').nth(3).waitFor()
    await shot(page, 'wear-asked')
    await page.getByRole('region', { name: 'Which one is the Beige Chinos?' }).scrollIntoViewIfNeeded()
    await shot(page, 'wear-which')
    // None of the lookalikes: then it may be new.
    await button(page, 'Neither').click()
    await button(news, 'Add 4 items').waitFor()
    assert.equal(await page.locator('.which').count(), 0)
    // It was not recognised, but is there.
    await button(news, 'I have this already: Brown Loafers').click()
    const which = page.getByRole('dialog', { name: 'Which one is it?' })
    await which.getByText('The most similar first').waitFor()
    await shot(page, 'wear-have')
    await which.locator('.take').getByRole('button', { name: 'Brown Loafers' }).click()
    await button(news, 'Add 3 items').waitFor()
    assert.equal(await names(), 'Batik Shirt, Brown Loafers')
    await news.locator('li').filter({ hasText: 'Navy Jacket' }).locator('button').first().click()
    pc.finish = false
    await button(news, 'Add 2 items').click()
    await page.getByText('2 new items in your wardrobe. Details and flat-lays are being made.').waitFor()
    assert.equal(await news.count(), 0)
    await button(page, 'Save outfit').waitFor()
    await shot(page, 'wear-added')
    assert.deepEqual((await names()).split(', ').sort(), ['Batik Shirt', 'Beige Chinos', 'Brown Loafers', 'Grey Wool Cap'])
    pc.finish = true
    await page.getByText('2 new items in your wardrobe').waitFor({ state: 'detached', timeout: 15000 })
    assert.deepEqual(pc.queries.slice(2).map((q) => `${q.kind} ${q.only}`).sort(), ['photo Beige Chinos', 'photo Grey Wool Cap'])
    const [garments, [w], images] = await stored(page, 'garments', 'worn', 'images')
    assert.equal(garments.length, 7)
    assert.equal(w.items.length, 4)
    assert.equal(images, 10 + 2 + 2 * 4, 'the photo of the day, and two pictures for each new item')

    // In Edit: what was left out, and the photo
    await button(page, 'Change').click()
    const also = page.getByRole('region', { name: 'Also in this photo' })
    await also.waitFor()
    assert.deepEqual(await also.locator('b').allInnerTexts(), ['Navy Jacket', 'Gold Hoop Earrings'])
    await shot(page, 'wear-edit')
    await also.locator('li button').first().click()
    await button(also, 'Add 1 item').click()
    await page.locator('.day-items').getByText('Navy Jacket').waitFor()
    await button(page, 'Delete photo').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.locator('.day-photo').waitFor({ state: 'detached' })
    assert.equal(await also.count(), 0)
    await button(page, 'Done').click()
    await page.locator('.worn .board').waitFor()
    assert.equal(await page.locator('.worn img').count() > 0, true)
    assert.equal(await page.locator('.day-pair').count(), 0)
    for (let i = 0; i < 80 && (await stored(page, 'garments'))[0].some((g) => g.pictures.some((p) => p.job)); i++) await wait(100)
    const [all, [after], left] = await stored(page, 'garments', 'worn', 'images')
    assert.deepEqual([after.items.length, after.photo, after.seen], [5, undefined, undefined])
    assert.equal(left, 10 + 3 * 4, 'the photo is gone')
    assert.equal(all.length, 8)
  }],
  ['AI by PC: the photo of a day opens large, and another one adds to what is there', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, found: DAY, worn: [row(1, 'A'), row(2, null), row(3, null), row(4, null)] })
    const page = await paired(box)
    await fill(page)
    await dye(page)
    await page.goto(`${url}#/diary`)
    await page.reload()
    await wearing(page)
    await button(page, 'Leave out').click({ timeout: 15000 })
    await button(page, 'Enlarge your photo').click()
    const large = page.locator('.viewer')
    await large.getByText('Your photo1/2').waitFor()
    await large.locator('.strip').evaluate((s) => s.scrollTo({ left: s.clientWidth, behavior: 'instant' }))
    await large.getByText('Batik Shirt2/2').waitFor()
    await page.goBack()
    await large.waitFor({ state: 'detached' })
    assert(page.url().endsWith('#/diary'), page.url())

    // Something changed and not saved yet, and then another photo
    await button(page, 'Change').click()
    await page.getByText('Only removes the photo. Your items stay in this day.').waitFor()
    await page.waitForFunction(() => { const all = [...document.querySelectorAll('.newly li img')]; return all.length === 5 && all.every((i) => i.naturalWidth > 20) }, null, { timeout: 4000 })
    await shot(page, 'retake-edit')
    await button(page, 'Enlarge your photo').click()
    await large.getByRole('button', { name: 'Close' }).click()
    await button(page.getByRole('region', { name: 'Items', exact: true }), 'Add items').click()
    await page.getByRole('dialog', { name: 'Add Items' }).locator('.take').getByRole('button', { name: 'Navy Trousers' }).click()
    await button(page.getByRole('dialog', { name: 'Add Items' }), 'Add 1 item').click()
    const [[was]] = await stored(page, 'worn')
    Object.assign(pc, { hold: 'worn', worn: [row(1, 'A', false, ['B']), row(2, 'A'), row(3, 'A'), row(4, null)] })
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Retake photo').click().then(() => page.locator('dialog.menu').getByRole('button', { name: 'Choose from gallery' }).click())])
    await chooser.setFiles(sample('fitting-room'))
    await page.getByText('The items below stay as they are.').waitFor()
    await shot(page, 'retake-looking')
    assert.equal(await button(page, 'Retake photo').count(), 0)
    pc.hold = null
    await page.locator('.day-items').getByText('Brown Loafers').waitFor({ timeout: 15000 })
    const rows = async () => (await page.locator('.day-items b').allInnerTexts()).sort()
    assert.deepEqual(await rows(), ['Batik Shirt', 'Beige Chinos', 'Brown Loafers', 'Navy Trousers'])
    await button(page, 'Done').click()
    await page.locator('.day-pair').waitFor()
    assert.equal(await page.locator('.which').count(), 0, 'not asked again about the shirt, which is there')
    const [[w], images] = await stored(page, 'worn', 'images')
    assert.deepEqual([...w.items].sort(), ['c0', 'c2', 'c3', 'c4'])
    assert.notEqual(w.photo.full, was.photo.full)
    assert.equal(images, 10 + 2, 'the first photo is gone')

    // In the diary too, it says that it is at work, and what is there can be seen.
    pc.finish = false
    await button(page, 'Change').click()
    const [again] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Retake photo').click().then(() => page.locator('dialog.menu').getByRole('button', { name: 'Choose from gallery' }).click())])
    await again.setFiles(sample('mirror-outfit'))
    await page.getByText('The items below stay as they are.').waitFor()
    await button(page, 'Done').click()
    await page.getByText('Comparing your new photo with your wardrobe').waitFor()
    await page.locator('.worn-about').getByText('Batik Shirt').waitFor()
    await shot(page, 'retake-diary')
    pc.finish = 'no'
    await button(page, 'Try again').waitFor({ timeout: 15000 })
    await button(page, 'Change').click()
    await button(page, 'Delete photo').click()
    await page.getByRole('alertdialog').getByText('Your items stay in this day.').waitFor()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.locator('.day-photo').waitFor({ state: 'detached' })
    assert.equal((await rows()).length, 4)
  }],
  ['AI by PC: a photo of the day can be cancelled, and waits for a PC that is away or old', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: false, found: DAY, worn: [] })
    const page = await paired(box)
    await fill(page)
    await page.goto(`${url}#/diary`)
    await page.reload()
    await wearing(page)
    await page.getByText('Finding what you are wearing').waitFor()
    for (let i = 0; i < 50 && !pc.jobs.size; i++) await wait(100)
    await button(page, 'Cancel').click()
    await page.getByRole('button', { name: /^Choose what you wear/ }).waitFor()
    for (let i = 0; i < 50 && pc.jobs.size; i++) await wait(100)
    assert.equal(pc.jobs.size, 0, 'the PC forgets it too')
    assert.equal((await stored(page, 'images'))[0], 0)
    // An old helper does not know the question.
    pc.unworn = true
    await wearing(page)
    await page.getByText('Your photo is saved.').waitFor()
    await page.getByText('The Host PC needs an update.').waitFor()
    await shot(page, 'wear-old')
    assert.equal(pc.sent.length, 1)
    pc.unworn = false
    pc.off = true
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await page.getByText('The Host PC did not answer.').waitFor()
    // It fails for good, and the owner decides.
    Object.assign(pc, { off: false, finish: 'no' })
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await button(page, 'Try again').waitFor({ timeout: 15000 })
    await shot(page, 'wear-failed')
    pc.finish = true
    await button(page, 'Try again').click()
    // No row was answered, so nothing is claimed.
    await page.getByRole('region', { name: 'Not in your wardrobe yet' }).waitFor({ timeout: 15000 })
    assert.equal((await stored(page, 'worn'))[0].filter((w) => !w.deleted)[0].items.length, 0)
    await button(page, 'Leave out').click()
    await page.getByRole('region', { name: 'Not in your wardrobe yet' }).waitFor({ state: 'detached' })
    // Nobody in the photo
    await page.locator('.worn').getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('alertdialog').getByText('Its photo is deleted too.').waitFor()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    pc.found = { worn: false, occasions: [], items: [] }
    await wearing(page)
    await page.getByText('No clothes were recognised in this photo.').waitFor({ timeout: 15000 })
    assert.equal(await button(page, 'Add').count(), 0)
    await button(page, 'Change').click()
    await button(page, 'Add items').click()
    await page.getByRole('dialog', { name: 'Add Items' }).locator('.take').getByRole('button', { name: 'Linen Shirt' }).click()
    await page.getByRole('dialog', { name: 'Add Items' }).getByRole('button', { name: 'Add 1 item' }).click()
    await button(page, 'Done').click()
    await page.locator('.worn-about').getByText('Linen Shirt').waitFor()
    assert.equal(await button(page, 'Try again').count(), 0, 'nothing waits any more')
  }],
  ['AI: a photo of the day works with OpenAI too', async (box) => {
    const ai = await standIn(box, {
      details: (n) => [200, { output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(n === 1 ? DAY : { rows: [row(1, 'A'), row(2, 'B'), row(3, 'A'), row(4, null)] }) }] }], usage: {} }],
    })
    const page = await withKey(box)
    await fill(page)
    await page.goto(`${url}#/diary`)
    await page.reload()
    await wearing(page)
    await page.locator('.worn-about small').getByText('Batik Shirt, Navy Trousers, Brown Loafers').waitFor({ timeout: 15000 })
    assert.equal(ai.calls.details, 2)
    assert(ai.bodies.at(-1)[1].toString().includes('one row for each thing'))
  }],
  ['AI by PC: a new photo is no item before it is known what it shows', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, count: 6, found: BED, hold: 'photo' })
    const page = await paired(box)
    const tile = page.locator('.grid .tile').first()
    await choose(page, 'Items', sample('clothes-on-bed'))
    await tile.getByText('Looking at photo').waitFor({ timeout: 15000 })
    await tile.getByText('New Photo').waitFor()
    await shot(page, 'new-tile')
    await tile.click()
    const head = page.getByRole('heading', { name: 'New Photo' })
    await head.waitFor()
    await page.getByText('The app checks whether it shows one item or several.').waitFor()
    await shot(page, 'new-looking')
    for (const no of ['Photos', 'Fill it in myself', 'Wear today']) assert.equal(await button(page, no).count(), 0, no)
    // Also not by its address
    const its = page.url()
    Object.assign(pc, { hold: 'items' })
    await page.getByText('Finding the items in this photo').waitFor({ timeout: 15000 })
    await shot(page, 'new-finding')
    await button(page, 'Back').click()
    await tile.getByText('Finding items').waitFor()
    await tile.click()
    await head.waitFor()
    await page.goto(`${url}#/outfits`)
    pc.hold = null
    for (let n = 0; n < 150 && !(await stored(page, 'garments'))[0][0].found; n++) await wait(100)
    await wait(500)
    assert(page.url().endsWith('#/outfits'), 'nothing opens by itself elsewhere')
    await page.goto(`${url}#/`)
    await page.getByRole('button', { name: '1 photo shows several items' }).waitFor()
    await tile.getByText('6 items found').waitFor()
    await tile.getByText('New Photo').waitFor()
    await page.goto(its)
    await page.getByRole('heading', { name: 'Items in This Photo' }).waitFor()

    // Whoever stays on the page is led on: to the items, or to the item.
    await page.goto(`${url}#/`)
    pc.hold = 'photo'
    await choose(page, 'Items', sample('fitting-room'))
    await tile.getByText('Looking at photo').waitFor({ timeout: 15000 })
    await tile.click()
    await head.waitFor()
    pc.hold = null
    await page.getByRole('heading', { name: 'Items in This Photo' }).waitFor({ timeout: 20000 })
    await page.goto(`${url}#/`)
    Object.assign(pc, { hold: 'photo', count: 1 })
    await choose(page, 'Items', sample('mirror-outfit'))
    await tile.getByText('Looking at photo').waitFor({ timeout: 15000 })
    await tile.click()
    await head.waitFor()
    pc.hold = null
    await page.getByRole('heading', { name: 'Navy Striped Tee' }).waitFor({ timeout: 15000 })
    await button(page, 'Photos').waitFor()
  }],
  ['AI by PC: without the PC, a new photo can be filled in by hand as one item, or deleted', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, count: 6, found: BED })
    const page = await paired(box)
    pc.off = true
    await choose(page, 'Items', sample('clothes-on-bed'))
    await page.locator('.grid .tile').getByText('Waiting').waitFor({ timeout: 15000 })
    await page.locator('.grid .tile').click()
    await page.getByText('The app looks at it as soon as your Host PC is on.').waitFor()
    await shot(page, 'new-away')
    await button(page, 'Delete photo').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await button(page, 'Fill it in myself').click()
    await write(page, 'Name', 'My Linen Shirt')
    await change(page, 'Category', 'Tops')
    await page.getByRole('heading', { name: 'My Linen Shirt' }).waitFor()
    pc.off = false
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await page.goto(`${url}#/`)
    await flats(page, 1)
    await page.getByText('My Linen Shirt').waitFor()
    assert.deepEqual(pc.queries, [{ kind: 'photo' }], 'not asked for several')

    // The wishlist too: nothing to fill in while it is looked at, and only by hand without the PC
    Object.assign(pc, { hold: 'details', count: 1 })
    await choose(page, 'Wishlist', sample('fitting-room'))
    await page.locator('.wishes button').first().click()
    await page.getByText('Looking at the photo. Then you see').waitFor()
    assert.equal(await button(page, 'Fill in the details yourself').count(), 0)
    pc.off = true
    await button(page, 'Fill in the details yourself').waitFor({ timeout: 25000 })
    await page.getByText('It is then no longer checked for several.').waitFor()
    await shot(page, 'new-wish')
  }],
  ['AI by PC: several new photos at once keep the names they were matched with', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, count: 1, hold: 'photo', match: () => ({ items: ['grey trainers', 'blue bed clothes', 'brown loafers'].map((name, n) => ({ photos: [{ n: n + 1, view: 'front' }], sure: true, category: 'tops', name })) }) })
    const page = await paired(box)
    await choose(page, 'Items', sample('accessories-table'), sample('clothes-on-bed'), sample('clothes-rail'))
    await button(page, 'Create 3 items').click({ timeout: 15000 })
    await page.goto(`${url}#/`)
    await page.locator('.grid .tile em').getByText('Filling in').nth(2).waitFor({ timeout: 15000 })
    const names = async () => (await page.locator('.grid .name').allInnerTexts()).sort()
    assert.deepEqual(await names(), ['Blue Bed Clothes', 'Brown Loafers', 'Grey Trainers'])
    await shot(page, 'new-many')
    // What they show was looked at before they were matched, so it is not asked again, whatever the next answer counts.
    assert(pc.queries.filter((q) => q.kind === 'photo').every((q) => !q.several))
    Object.assign(pc, { hold: null, count: 6 })
    await flats(page, 3)
    assert.equal(await page.getByText(/several items/).count(), 0)
    assert.equal(pc.kinds.filter((k) => k === 'items').length, 3)
  }],
  ['AI by PC: a PC that cannot find several items yet goes on as before', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, count: 5, found: SUIT, blind: true })
    const page = await paired(box)
    await choose(page, 'Items', sample('fitting-room'))
    await flats(page, 1)
    assert.deepEqual(pc.queries, [{ kind: 'photo' }])
  }],
  ['AI: finds several items with OpenAI too', async (box) => {
    const ai = await standIn(box, {
      details: (n) => {
        const say = (x) => [200, { output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(x) }] }], usage: {} }]
        return n === 1 ? say({ ...tee, items: 6 }) : n === 2 ? say({ ...BED, items: [...BED.items, { name: 'Broken', category: 'tops', box: [5, 5] }, { name: 'Lamp', category: 'furniture', box: [1, 1, 9, 9] }] }) : say({ ...tee, view: 'other', items: 1 })
      },
    })
    const page = await withKey(box)
    await choose(page, 'Items', sample('clothes-on-bed'))
    await page.getByRole('button', { name: '1 photo shows several items' }).click()
    await button(page, 'Add 6 items').waitFor()
    for (const n of [1, 2, 3, 4]) await page.locator('.founds button').nth(n).click()
    await button(page, 'Add 2 items').click()
    await flats(page, 2)
    assert.deepEqual(ai.calls, { models: 1, details: 4, flatlay: 2 })
    const asked = ai.bodies.filter(([k]) => k === 'details').map(([, b]) => b.toString())
    assert(asked[1].includes('List every separate piece') && asked.slice(2).some((b) => b.includes('one of them only: White Linen Shirt.')), 'what is meant is named')
    assert(ai.bodies.filter(([k]) => k === 'flatlay').some(([, b]) => b.includes('one of them only: White Canvas Trainers.')))
  }],
  ['AI by PC: a flat-lay can be cancelled at any time, and the details still come', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    // Before its details are known: the flat-lay is called off, and the details are asked for by themselves.
    pc.off = true
    await add(page)
    await page.locator('.grid a').click()
    await button(page, 'Fill it in myself').click({ timeout: 25000 })
    pc.off = false
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await page.getByText('Making the details and flat-lay.').waitFor({ timeout: 25000 })
    await page.getByText('You can close the app.').waitFor()
    await button(page, 'Photos').click()
    await page.locator('[data-picture]').waitFor()
    assert.equal(await page.locator('.photo-busy').count(), 0, 'with one photo, there is no need to say which')
    await button(page, 'Done').click()
    await button(page, 'Cancel flat-lay').click()
    for (let i = 0; i < 80 && pc.sent.length < 2; i++) await wait(100)
    assert.deepEqual(pc.kinds, ['photo', 'details'])
    assert.equal(pc.jobs.size, 1, 'the PC is told to forget the first')
    pc.finish = true
    await page.getByRole('heading', { name: 'Navy Striped Tee' }).waitFor({ timeout: 15000 })
    await page.locator('.working').waitFor({ state: 'detached' })
    assert.equal(await page.locator('.gallery-count').count(), 0, 'no flat-lay')

    // While it is being made, and the answer is already on its way
    const make = async () => {
      await button(page, 'Photos').click()
      await button(page, 'Navy Striped Tee, picture 1').click()
      await button(page.locator('.viewer'), 'Make a flat-lay').click()
      await page.locator('.viewer').waitFor({ state: 'detached' })
      await button(page, 'Done').click()
    }
    pc.finish = false
    await make()
    await button(page, 'Cancel').waitFor()
    await page.getByText('Making the flat-lay.').waitFor()
    await shot(page, 'cancel')
    let asked, answer
    await box.context.route('**/picture', async (route) => {
      asked = true
      await new Promise((r) => (answer = r))
      return route.fallback()
    })
    pc.finish = true
    for (let i = 0; i < 80 && !asked; i++) await wait(100)
    await button(page, 'Cancel').click()
    await page.locator('.working').waitFor({ state: 'detached' })
    answer()
    await wait(1500)
    assert.equal(await page.locator('.gallery-count').count(), 0, 'what comes too late is thrown away')
    const [[g], images] = await stored(page, 'garments', 'images')
    assert.deepEqual([g.pictures.length, g.pictures[0].job, g.pending.length, images], [1, null, 0, 2])
    assert.equal(pc.jobs.size, 0)
    // And it can be made after all.
    await box.context.unroute('**/picture')
    await make()
    await flatFirst(page)
  }],
  ['AI by PC: trying again with a photo of several items says which one is meant', async (box) => {
    const pc = await standInPc(box)
    pc.finish = true
    const page = await paired(box)
    await add(page)
    await flats(page, 1)
    // As it was left by an earlier version, when the AI had to ask which item was meant
    await page.evaluate(async (found) => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction('garments', 'readwrite').objectStore('garments')
      const [g] = await new Promise((r) => (t.getAll().onsuccess = (e) => r(e.target.result)))
      const p = g.pictures.find((x) => !x.flat)
      Object.assign(p, { found, one: true, view: null, job: { kind: 'photo', state: 'failed', fill: true, technical: true, note: 'Which item should I edit?' } })
      t.put({ ...g, pictures: [p] })
      await new Promise((r) => (t.transaction.oncomplete = r))
      db.close()
    }, { ...BED, then: 'photo' })
    await page.reload()
    await page.locator('.grid a').click()
    await button(page, 'Try again').click()
    await page.locator('.gallery-count').getByText('1/2').waitFor({ timeout: 15000 })
    assert.deepEqual(pc.queries.at(-1), { kind: 'photo', only: 'Navy Striped Tee' })
  }],
  ['AI by PC: an item gets one flat-lay of each side, and another only when asked for', async (box) => {
    const pc = await standInPc(box)
    pc.finish = true
    pc.views = ['front', 'front', 'back', 'other']
    const page = await paired(box)
    await add(page)
    await flats(page, 1)
    await page.locator('.grid a').click()
    await button(page, 'Photos').click()
    const more = async (n) => {
      await button(page, 'Add photos').click()
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog.menu').getByRole('button', { name: 'Choose from gallery' }).click()])
      await chooser.setFiles(Array.from({ length: n }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
    }
    const shown = async () => (await stored(page, 'garments'))[0][0].pictures.map((p) => `${p.flat ? 'flat ' : ''}${p.view}`)
    const quiet = async (sent) => {
      for (let i = 0; i < 150 && (pc.sent.length < sent || pc.jobs.size || (await stored(page, 'garments'))[0][0].pictures.some((p) => p.job)); i++) await wait(100)
      await wait(600)
      assert.equal(pc.sent.length, sent)
    }
    await more(1)
    await quiet(2)
    assert.deepEqual(await shown(), ['flat front', 'front', 'front'], 'a second photo of the front just stays')
    await more(2)
    await quiet(5)
    assert.deepEqual(await shown(), ['flat front', 'flat back', 'front', 'front', 'back', 'other'])
    assert.deepEqual(pc.kinds, ['photo', 'details', 'details', 'details', 'flatlay'])

    // Better than the first one: made when asked for, and compared before it takes its place.
    const second = (await stored(page, 'garments'))[0][0].pictures[3].full
    await page.locator(`[data-picture="${second}"] .photo`).click()
    await button(page.locator('.viewer'), 'Make a flat-lay').click()
    const window = page.getByRole('alertdialog')
    await window.getByText('It will replace the current one').waitFor()
    pc.hold = 'flatlay'
    await button(window, 'Make new').click()
    await page.locator('.viewer').waitFor({ state: 'detached' })
    await page.locator(`[data-picture="${second}"] .photo-busy`).waitFor()
    assert.equal(await page.locator('.photo-busy').count(), 1, 'says from which of the photos it is made')
    pc.hold = null
    await button(page, 'Done').click()
    await button(page, 'Replace the current one').click({ timeout: 15000 })
    await page.locator('.gallery-count').getByText('1/6').waitFor()
    const [[g], images] = await stored(page, 'garments', 'images')
    assert.deepEqual([g.pictures[0].flat, g.pictures[0].of, g.pending.length, images], [true, second, 0, 12], 'still one of each side, and nothing left behind')
  }],
  ['AI by PC: a further photo that shows other things too is only about this item', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, views: ['front', 'back'], each: { 0: { name: 'White graphic T-shirt' }, 1: { items: 2, name: 'Black shorts' } } })
    const page = await paired(box)
    await add(page)
    await flats(page, 1)
    await page.locator('.grid a').click()
    await button(page, 'Photos').click()
    // What else the photo shows is looked for as well, and has a check of its own.
    const mine = () => pc.queries.filter((q) => q.kind !== 'items' && q.kind !== 'worn')
    const quiet = async (sent) => {
      for (let i = 0; i < 150 && (mine().length < sent || pc.jobs.size || (await stored(page, 'garments'))[0][0].pictures.some((p) => p.job)); i++) await wait(100)
      await wait(600)
      assert.equal(mine().length, sent)
    }
    await button(page, 'Add photos').click()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog.menu').getByRole('button', { name: 'Choose from gallery' }).click()])
    await chooser.setFiles([{ name: 'back.png', mimeType: 'image/png', buffer: png }])
    // Looked at, then once more for this one. The stand-in calls that one worn, so it counts as a front, which is there.
    await quiet(3)
    assert.deepEqual(mine().map((q) => q.kind), ['photo', 'details', 'details'])
    assert.deepEqual(mine().map((q) => q.only), [undefined, undefined, 'White Graphic T-Shirt'])
    const item = async () => (await stored(page, 'garments'))[0][0]
    assert.equal((await item()).name, 'White Graphic T-Shirt', 'the item stays what it is')
    // A flat-lay that the owner asks for says which one is meant too, also under a name of their own.
    await button(page, 'Done').click()
    await write(page, 'Name', 'Lucky One')
    await button(page, 'Photos').click()
    const further = (await item()).pictures.at(-1).full
    await page.locator(`[data-picture="${further}"] .photo`).click()
    await button(page.locator('.viewer'), 'Make a flat-lay').click()
    await button(page.getByRole('alertdialog'), 'Make new').click()
    await quiet(4)
    assert.deepEqual([mine()[3].kind, mine()[3].only], ['flatlay', 'White Graphic T-Shirt'], 'from what it was known as then')
    const first = (await item()).pictures.find((p) => !p.flat && p.full !== further).full
    await page.locator(`[data-picture="${first}"] .photo`).click()
    await button(page.locator('.viewer'), 'Make a new flat-lay').click()
    await button(page.getByRole('alertdialog'), 'Make new').click()
    await quiet(5)
    assert.match(mine()[4].only, /^Lucky One \(.*T-shirt\)$/)
  }],
  ['AI by PC: notices can be dismissed, and come back with something new', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, count: 6, found: BED })
    const page = await paired(box)
    await fill(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    await choose(page, 'Items', sample('clothes-on-bed'))
    const row = page.locator('.notice-row').filter({ hasText: 'several items' })
    await row.waitFor({ timeout: 15000 })
    await shot(page, 'notices')
    await button(row, 'Dismiss').click()
    await row.waitFor({ state: 'detached' })
    await page.locator('.pic em').getByText('6 items found').waitFor()
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    await wait(500)
    assert.equal(await row.count(), 0, 'it stays away')
    await choose(page, 'Items', sample('clothes-on-bed'))
    await row.getByText('2 photos show several items').waitFor({ timeout: 15000 })
    // The PC goes away: said once for what is waiting, and again for what is added later.
    await button(row, 'Dismiss').click()
    pc.off = true
    await choose(page, 'Items', sample('mirror-outfit'))
    const pause = page.locator('.notice-row').filter({ hasText: 'taking a break' })
    await pause.waitFor({ timeout: 15000 })
    await button(pause, 'Dismiss').click()
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    await wait(2500)
    assert.equal(await pause.count(), 0)
    await choose(page, 'Items', sample('fitting-room'))
    await pause.waitFor({ timeout: 15000 })
    // The reminder of a backup comes back after a week.
    await page.evaluate(async () => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction('garments', 'readwrite').objectStore('garments')
      const one = await new Promise((r) => (t.get('c0').onsuccess = (e) => r(e.target.result)))
      for (let i = 0; i < 6; i++) t.put({ ...one, id: `more${i}` })
      await new Promise((r) => (t.transaction.oncomplete = r))
      db.close()
    })
    await page.reload()
    const backup = page.locator('.notice-row').filter({ hasText: 'no backup yet' })
    await backup.waitFor()
    await button(backup, 'Dismiss').click()
    await page.reload()
    await page.getByText('Batik Shirt').first().waitFor()
    await wait(500)
    assert.equal(await backup.count(), 0)
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('wardrobe-notices'))
      const all = JSON.parse(localStorage.getItem(key))
      all.backup.at -= 8 * 86_400_000
      localStorage.setItem(key, JSON.stringify(all))
    })
    await page.reload()
    await backup.waitFor()
  }],
  ['AI by PC: a wish shows its name and brand, and both can be edited', async (box) => {
    const pc = await standInPc(box)
    Object.assign(pc, { finish: true, hold: 'details' })
    const page = await paired(box)
    await fill(page)
    await page.reload()
    await choose(page, 'Wishlist', sample('fitting-room'))
    await page.locator('.wishes button').first().click()
    await page.getByText('Looking at the photo. Then you see').waitFor()
    assert.equal(await page.locator('.details-of').count(), 0, 'nothing to edit before it is known')
    pc.hold = null
    const name = page.locator('.candidate h2')
    await name.getByText('Navy Striped Tee').waitFor({ timeout: 15000 })
    assert.equal(await page.locator('.brand-name').count(), 0)
    await write(page, 'Name', 'Harbour Tee 2.0')
    await write(page, 'Brand', 'Uniform Studio')
    await name.getByText('Harbour Tee 2.0').waitFor()
    await page.locator('.candidate .brand-name').getByText('Uniform Studio').waitFor()
    await shot(page, 'named')
    await button(page, 'Back').click()
    const row = page.locator('.wishes li').first()
    await row.getByText('Uniform Studio').waitFor()
    await row.getByText('Harbour Tee 2.0').waitFor()
    // Bought: both come along.
    await row.locator('button').click()
    await button(page, 'I bought it').click()
    await page.getByRole('heading', { name: 'Harbour Tee 2.0' }).waitFor()
    const mine = (await stored(page, 'garments'))[0].find((g) => g.name.startsWith('Harbour'))
    assert.deepEqual([mine.brand, mine.edited.includes('name')], ['Uniform Studio', true])
  }],
  ['AI by PC: what is bought from a photo in which it is worn gets a flat-lay, also while it is being looked at', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    pc.seen = { view: 'worn', items: 1 }
    const wish = async () => {
      await page.goto(`${url}#/wishlist`)
      await (await gallery(page, 'Wishlist')).setFiles([{ name: 'worn.png', mimeType: 'image/png', buffer: png }])
      await page.locator('.wishes button').first().click()
    }
    await wish()
    pc.finish = true
    await page.locator('.candidate h2').getByText('Navy Striped Tee').waitFor({ timeout: 15000 })
    assert.deepEqual(pc.kinds, ['details'])
    await button(page, 'I bought it').click()
    await flatFirst(page)
    assert.deepEqual(pc.kinds, ['details', 'flatlay'])
    const [[g]] = await stored(page, 'garments')
    assert.deepEqual(g.pictures.map((p) => [p.flat, p.view]), [[true, 'front'], [false, 'worn']], 'it is drawn from the front')
    assert.equal(g.pictures[1].only, 'Navy Striped Tee', 'and the AI is told which item is meant')
    // Bought before the AI has looked at it
    pc.finish = false
    await wish()
    await page.getByText('Looking at the photo. Then you see').waitFor()
    await button(page, 'I bought it').click()
    await page.waitForURL(/garment/)
    pc.finish = true
    await flatFirst(page)
    assert.deepEqual(pc.kinds.slice(2), ['details', 'flatlay'])
  }],
  ['AI by PC: an item that is only seen worn gets one flat-lay as well, without being asked', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    pc.seen = { items: 1 }
    pc.views = ['worn']
    pc.finish = true
    await add(page)
    await flats(page, 1)
    assert.deepEqual(pc.kinds, ['photo', 'flatlay'])
    const [[g]] = await stored(page, 'garments')
    assert.deepEqual(g.pictures.map((p) => [p.flat, p.view, p.only ?? null]), [[true, 'front', null], [false, 'worn', 'Navy Striped Tee']])
    // Another photo of it being worn changes nothing.
    pc.views = ['worn', 'front', 'worn']
    await page.locator('.grid a').click()
    await button(page, 'Photos').click()
    await button(page, 'Add photos').click()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog.menu').getByRole('button', { name: 'Choose from gallery' }).click()])
    await chooser.setFiles([{ name: 'more.png', mimeType: 'image/png', buffer: png }])
    await page.waitForFunction(() => document.querySelectorAll('[data-picture]').length === 3)
    for (let i = 0; i < 100 && (pc.sent.length < 3 || pc.jobs.size); i++) await wait(100)
    await wait(500)
    assert.deepEqual(pc.kinds, ['photo', 'flatlay', 'details'])
  }],
  ['AI: an item that is only seen worn gets a flat-lay with OpenAI too, unless that is switched off', async (box) => {
    const say = (x) => [200, { output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(x) }] }], usage: {} }]
    const ai = await standIn(box, { details: () => say({ ...tee, view: 'worn', items: 1 }) })
    const page = await withKey(box)
    await add(page)
    await flats(page, 1)
    assert.deepEqual([ai.calls.details, ai.calls.flatlay], [1, 1])
    // With items there already, the app first looks at what is in a new photo.
    await choose(page, 'Items', sample('fitting-room'))
    await flats(page, 2)
    assert.deepEqual([ai.calls.details, ai.calls.flatlay], [3, 2])
    await page.goto(`${url}#/settings/ai`)
    await page.getByLabel('Make flat-lays automatically').uncheck()
    await page.goto(`${url}#/`)
    await choose(page, 'Items', sample('clothes-on-bed'))
    for (let i = 0; i < 100 && ai.calls.details < 5; i++) await wait(100)
    await wait(800)
    assert.deepEqual([ai.calls.details, ai.calls.flatlay], [5, 2])
  }],
  ['AI by PC: the wishlist is sorted by what is newest or best, with what is being looked at on top', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await page.evaluate(async () => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction('garments', 'readwrite').objectStore('garments')
      const one = (id, name, category, type, colour, created, wish) => t.put({ id, name, brand: '', category, type, colours: [colour], pattern: 'plain', material: 'cotton', warmth: 1, occasions: ['casual'], rain: false, condition: null, tags: [], pictures: [{ full: id, thumb: id, flat: false, view: 'front', of: null, mine: false, job: null }], pending: [], arranged: false, asked: true, edited: [], favourite: false, created, updated: 1, deleted: null, ...(wish && { wish }) })
      ;['navy', 'white', 'grey', 'beige', 'black', 'blue'].forEach((c, i) => (one(`t${i}`, `Top ${i}`, 'tops', 'shirt', c, i), one(`b${i}`, `Bottom ${i}`, 'bottoms', 'trousers', c, i), one(`s${i}`, `Shoes ${i}`, 'shoes', 'loafers', c, i)))
      one('w1', 'Same Shirt', 'tops', 'shirt', 'navy', 300, 'kept')
      one('w2', 'Cream Polo', 'tops', 'polo', 'cream', 200, 'kept')
      one('w3', 'Same Trousers', 'bottoms', 'trousers', 'navy', 100, 'kept')
      await new Promise((r) => (t.transaction.oncomplete = r))
      db.close()
    })
    await page.goto(`${url}#/wishlist`)
    await page.reload()
    const names = async () => (await page.locator('.wishes li').allInnerTexts()).map((t) => t.split('\n')[0])
    await page.locator('.wishes li').nth(2).waitFor()
    assert.deepEqual(await names(), ['Same Shirt', 'Cream Polo', 'Same Trousers'], 'the newest first')
    await button(page, 'Advice').click()
    assert.deepEqual(await names(), ['Cream Polo', 'Same Shirt', 'Same Trousers'], 'the best first')
    await choose(page, 'Wishlist', sample('fitting-room'))
    await page.locator('.wishes li').nth(3).waitFor()
    assert.equal((await names())[0], 'Looking at the photo', 'on top, also by advice')
    await shot(page, 'sort-advice')
    await page.reload()
    await page.locator('.wishes li').nth(3).waitFor()
    assert.equal(await button(page, 'Advice').getAttribute('aria-pressed'), 'true', 'the choice is remembered')
    pc.finish = true
    await page.locator('.wishes b').getByText('Navy Striped Tee').waitFor({ timeout: 15000 })
    assert.deepEqual(await names(), ['Cream Polo', 'Navy Striped Tee', 'Same Shirt', 'Same Trousers'], 'then it goes where its advice belongs')
    await button(page, 'Newest').click()
    assert.deepEqual(await names(), ['Navy Striped Tee', 'Same Shirt', 'Cream Polo', 'Same Trousers'])
    await shot(page, 'sort-newest')
  }],
  ['AI by PC: waits while the PC is off, without sending twice', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    pc.finish = true
    pc.off = true
    await add(page)
    await page.getByText('taking a break').waitFor()
    await page.locator('.grid a').first().click()
    await page.getByText('The app looks at it as soon as your Host PC is on.').waitFor()
    assert.equal(await page.locator('.spin').count(), 0, 'nothing turns while it waits')
    await button(page, 'Back').click()
    await page.getByText('Waiting', { exact: true }).waitFor()
    assert(!/PC|Tailscale|Hermes/.test(await page.evaluate(() => document.body.innerText)), 'no technical words in the wardrobe')
    await shot(page, 'break')
    await page.goto(`${url}#/settings/ai`)
    await page.getByText('The Host PC did not answer').waitFor()
    await page.goto(`${url}#/`)
    await page.getByText('taking a break').waitFor()
    pc.off = false
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await flats(page, 1)
    assert.equal(new Set(pc.sent).size, 1)
  }],
  ['AI by PC: helps find the fault when the PC cannot be reached', async (box) => {
    const pc = await standInPc(box)
    pc.off = true
    const page = await box.page()
    const text = Buffer.from(JSON.stringify({ url: 'https://home-pc.example.ts.net:8443', code: CODE })).toString('base64url')
    await page.goto(`${url}#/pair/${text}`)
    await button(page, 'Connect').click()
    await page.getByText('The Host PC did not answer').waitFor()
    assert.equal(await page.getByRole('link', { name: 'Test the address' }).getAttribute('href'), 'https://home-pc.example.ts.net:8443/hello')
    await shot(page, 'pair-failed')
    pc.off = false
    await button(page, 'Connect').click()
    await page.getByText('Done by').waitFor()
  }],
  ['AI by PC: explains a failure, and tries again when asked', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    pc.finish = 'fail'
    await add(page)
    await page.getByText('Needs a look').waitFor()
    await page.locator('.grid a').click()
    await page.getByText('A flat-lay could not be made.').waitFor()
    await page.getByText('Why', { exact: true }).click()
    assert(!/Hermes/.test(await page.evaluate(() => document.body.innerText)), 'no names of parts')
    await page.getByText('The AI on the Host PC made no picture').waitFor()
    pc.finish = true
    await button(page, 'Try again').first().click()
    await flatFirst(page)
  }],
  ['AI by PC: matches photos of several things from both sides, by the things in them', async (box) => {
    const pc = await standInPc(box)
    const thing = (name, category, box) => ({ name, category, type: 'other', colour: 'navy', pattern: 'plain', box, on: null })
    const pair = (...names) => ({ worn: false, occasions: [], items: [thing(names[0], 'tops', [10, 4, 90, 56]), thing(names[1], 'bottoms', [20, 60, 80, 96])] })
    const bag = { worn: false, occasions: [], items: [thing('Tan Tote', 'bags', [10, 10, 90, 90]), { ...thing('Blue Keyring', 'accessories', [20, 40, 30, 60]), on: 1 }] }
    pc.things = (n) => (n === 2 ? null : [pair('White Tee', 'Black Shorts'), pair('White Graphic Tee', 'Black Shorts')][n])
    pc.match = null
    const page = await paired(box)
    const chosen = async (n) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Add photos').click()])
      await chooser.setFiles(Array.from({ length: n }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
    }
    const all = async () => stored(page, 'garments', 'images', 'batches')
    await chosen(3)
    await page.getByText('Looking for items in your 3 photos').waitFor()
    for (let i = 0; i < 60 && (await all())[2][0].photos.filter((p) => p.seen).length < 2; i++) await wait(100)
    await shot(page, 'several-finding')
    // The app is closed in the middle of it, and goes on.
    await page.reload()
    pc.things = (n) => [pair('White Tee', 'Black Shorts'), pair('White Graphic Tee', 'Black Shorts'), bag][n]
    await page.getByText('Comparing 5 items in your photos').waitFor()
    assert.equal(pc.sent.length, 3, 'each photo is asked about once')
    assert.equal((await all())[1], 10 + 2, 'the whole photos are gone, their parts are there, and two small pictures for the notice')
    const it = (ns, name, more) => ({ photos: ns.map(([n, view]) => ({ n, view })), sure: true, category: 'tops', colour: 'navy', name, ...more })
    pc.match = () => ({ items: [it([[1, 'front'], [3, 'back']], 'white graphic tee'), it([[2, 'front'], [4, 'back']], 'black shorts', { category: 'bottoms' }), it([[5, 'front']], 'tan tote', { category: 'bags' })] })
    await page.getByText('3 photos, 3 items').waitFor()
    assert.equal(pc.overviews[0][0], 'matchany', 'their order says nothing')
    assert.equal(await page.getByRole('region', { name: 'Belong together' }).getByRole('group').count(), 2)
    await page.waitForFunction(() => [...document.querySelectorAll('.sides img')].filter((i) => i.naturalWidth).length === 5)
    await shot(page, 'several-check')
    // Left out, and back again. What stays out leaves nothing behind.
    const tote = page.getByRole('group', { name: 'Tan Tote' })
    await button(page, 'Leave out Tan Tote').click()
    await page.getByText('3 photos, 2 items').waitFor()
    await button(page, 'Undo').click()
    await tote.waitFor()
    await button(page, 'Leave out Tan Tote').click()
    await button(page, 'Create 2 items').click()
    await page.locator('.grid').waitFor()
    const [garments, images, batches] = await all()
    assert.deepEqual([garments.length, images, batches.length], [2, 8, 0])
    const by = (name) => garments.find((g) => g.name === name)
    assert.deepEqual(by('White Graphic Tee').pictures.map((p) => [p.view, p.only, p.job.kind]), [['front', 'White Tee', 'photo'], ['back', 'White Graphic Tee', 'flatlay']])
    assert.deepEqual(by('Black Shorts').pictures.map((p) => p.view), ['front', 'back'])
    const asked = pc.sent.length
    pc.finish = true
    await flats(page, 2)
    for (let i = 0; i < 60 && (await all())[0].flatMap((g) => g.pictures.filter((p) => p.flat)).length < 4; i++) await wait(200)
    assert.deepEqual((await all())[0].map((g) => g.pictures.filter((p) => p.flat).map((p) => p.view).join()), ['front,back', 'front,back'])
    assert(pc.queries.slice(asked - 4).filter((q) => q.kind !== 'items').every((q) => q.only), 'each flat-lay is told which one is meant')
  }],
  ['AI by PC: an upload that is not finished shows its photos, can be deleted, and is replaced by the same photos', async (box) => {
    const pc = await standInPc(box)
    const thing = (name, category, box) => ({ name, category, type: 'other', colour: 'navy', pattern: 'plain', box, on: null })
    // The first two photos show two things each, so only parts of them are kept.
    pc.things = () => ({ worn: false, occasions: [], items: [thing('White Tee', 'tops', [10, 4, 90, 56]), thing('Black Shorts', 'bottoms', [20, 60, 80, 96])] })
    pc.match = () => ({ items: [1, 2, 3, 4].map((n) => ({ photos: [{ n, view: 'front' }], sure: true, category: 'tops', colour: 'navy', name: `thing ${n}` })) })
    const page = await paired(box)
    await fill(page)
    await dye(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    const upload = page.locator('.upload')
    const upOf = async (...names) => {
      await choose(page, 'Items', ...names.map(sample))
      await button(page, `Create ${names.length * 2} items`).waitFor({ timeout: 20000 })
      await page.goto(`${url}#/`)
      await upload.first().waitFor()
    }
    const left = async () => { const [g, images, b] = await stored(page, 'garments', 'images', 'batches'); return [g.length, images, b.length] }
    await upOf('clothes-on-bed', 'fitting-room')
    await upload.getByText('2 photos to match').waitFor()
    assert.match(await upload.locator('small').innerText(), /^Today, \d{1,2}:\d\d$/)
    await page.waitForFunction(() => [...document.querySelectorAll('.faces img')].filter((i) => i.naturalWidth).length === 2)
    assert.deepEqual(await left(), [5, 10 + 8 + 2, 1], 'the parts, and the two small pictures')
    // Another one stays beside it. The same photos in another order take its place.
    await upOf('clothes-rail', 'accessories-table')
    assert.equal(await upload.count(), 2)
    await shot(page, 'uploads')
    await upOf('fitting-room', 'clothes-on-bed')
    assert.equal(await upload.count(), 2)
    assert.deepEqual(await left(), [5, 10 + 20, 2], 'nothing of the old one is left')
    // One of them and a new one: not all of the old photos are there, so that one stays.
    await upOf('fitting-room', 'mirror-outfit')
    assert.equal(await upload.count(), 3)
    await upload.first().getByRole('button', { name: 'Delete these 2 photos' }).click()
    await page.getByRole('alertdialog').getByText('Delete these 2 photos?').waitFor()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    assert.equal(await upload.count(), 3)
    for (const n of [2, 1]) {
      await upload.first().getByRole('button', { name: 'Delete these 2 photos' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await page.waitForFunction((n) => document.querySelectorAll('.upload').length === n, n)
    }
    assert.match(page.url(), /#\/$/, 'the owner stays in the wardrobe')
    // What is made of the last one leaves no small pictures behind.
    await upload.getByText('2 photos to match').click()
    await button(page, 'Create 4 items').click()
    await page.locator('.grid').waitFor()
    assert.deepEqual(await left(), [9, 10 + 8, 0])
  }],
  ['AI by PC: things in the same photo are never the same item, and a photo that fails counts as one', async (box) => {
    const pc = await standInPc(box)
    const thing = (name, box) => ({ name, category: 'tops', type: 'shirt', colour: 'white', pattern: 'plain', box, on: null })
    pc.things = (n) => (n === 0 ? { worn: false, occasions: [], items: [thing('White Shirt', [5, 5, 50, 95]), thing('Olive Tee', [50, 5, 95, 95])] } : { nonsense: true })
    pc.match = () => ({ items: [{ photos: [{ n: 1, view: 'front' }, { n: 2, view: 'other' }], sure: true, category: 'tops', colour: 'white', name: 'white shirt' }, { photos: [{ n: 3, view: 'front' }], sure: true, category: 'shoes', colour: 'brown', name: 'brown shoes' }] })
    const page = await paired(box)
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Add photos').click()])
    await chooser.setFiles([0, 1].map((i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
    await page.getByText('2 photos, 3 items').waitFor()
    for (const name of ['White Shirt', 'Olive Tee', 'Brown Shoes']) await page.getByRole('region', { name: 'One photo each' }).getByRole('group', { name }).waitFor()
    for (const name of ['White Shirt', 'Olive Tee', 'Brown Shoes']) await button(page, `Leave out ${name}`).click()
    assert(await button(page, 'Everything is left out').isDisabled())
    await button(page, 'Delete photos').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await button(page, 'Add photos').waitFor()
    const [garments, images, batches] = await stored(page, 'garments', 'images', 'batches')
    assert.deepEqual([garments.length, images, batches.length], [0, 0, 0], 'nothing is left behind')
  }],
  ['AI by PC: a photo of what is owned already is added to it, and the rest becomes new', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await dye(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    const thing = (name, category, type, colour, box) => ({ name, category, type, colour, pattern: 'plain', box, on: null })
    const pair = { worn: false, occasions: [], items: [thing('Green Shirt', 'tops', 'shirt', 'green', [10, 4, 90, 50]), thing('Beige Trousers', 'bottoms', 'chinos', 'beige', [20, 55, 80, 96])] }
    Object.assign(pc, { things: () => pair, worn: [{ n: 1, is: 'A', sure: true, also: [] }, { n: 2, is: 'A', sure: true, also: [] }], finish: true, views: [] })
    const all = async () => stored(page, 'garments', 'images', 'batches')
    const before = (await all())[1]
    await choose(page, 'Items', sample('clothes-on-bed'))
    await page.getByRole('button', { name: /1 photo to match/ }).click()
    await page.getByText('1 photo, 2 items').waitFor()
    const mine = page.getByRole('region', { name: 'You have these already' })
    assert.equal(await mine.getByRole('group').count(), 2)
    await page.waitForFunction(() => [...document.querySelectorAll('.owned img')].filter((i) => i.naturalWidth).length === 4)
    await shot(page, 'owned')
    assert.equal(pc.sheets.length, 1, 'all in one question')
    await button(page, 'Add photo to 2 items').waitFor()
    // One of them is another one after all
    await mine.getByRole('group', { name: 'Beige Chinos' }).getByRole('button', { name: 'It is a new item' }).click()
    await button(page, 'Add photo, create 1 item').waitFor()
    await page.reload()
    await button(page, 'Add photo, create 1 item').click()
    await page.locator('.grid').waitFor()
    for (let i = 0; i < 100 && (await all())[0].some((g) => g.pictures.some((p) => p.job)); i++) await wait(100)
    const [garments, images, batches] = await all()
    assert.deepEqual([garments.length, batches.length], [6, 0])
    const shirt = garments.find((g) => g.id === 'c0')
    assert.equal(shirt.name, 'Batik Shirt', 'it stays what it is')
    assert.equal(shirt.pictures.filter((p) => p.only === 'Green Shirt').length, 1)
    assert.equal(garments.find((g) => g.id === 'c2').pictures.length, 1, 'the chinos got nothing')
    assert.equal(images, before + 2 * (garments.flatMap((g) => g.pictures).length - 5), 'the whole photo is gone, and no picture is left over')
  }],
  ['AI by PC: a photo with nothing that is owned goes the usual way, and never waits long', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await dye(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    Object.assign(pc, { things: () => BED, finish: true })
    const all = async () => stored(page, 'garments', 'images', 'batches')
    await choose(page, 'Items', sample('clothes-on-bed'))
    await page.getByRole('button', { name: '1 photo shows several items' }).click()
    await page.getByText('Tap what you want to add.').waitFor()
    assert.deepEqual([(await all())[1], (await all())[2].length, pc.kinds.filter((k) => k === 'items').length], [12, 0, 1], 'found once, and its parts are gone')
    await page.goto(`${url}#/`)
    // What is worn can become an outfit, so it is not even compared.
    const compared = pc.sheets?.length
    pc.things = () => SUIT
    await choose(page, 'Items', sample('mirror-outfit'))
    await page.getByRole('button', { name: '2 photos show several items' }).waitFor()
    assert.equal(pc.sheets?.length, compared)
    // One thing, which is new
    pc.things = null
    pc.found = null
    await choose(page, 'Items', sample('mirror-outfit'))
    await page.getByText('Navy Striped Tee').waitFor({ timeout: 20000 })
    // The PC is off: it is there at once, and waits for its details.
    pc.off = true
    await choose(page, 'Items', sample('mirror-outfit'))
    await page.getByText('New Photo', { exact: true }).nth(2).waitFor()
    assert.equal((await all())[2].filter((b) => !b.again).length, 0)
  }],
  ['AI by PC: a waiting photo is compared with the wardrobe again when the owner asks', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await dye(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    const thing = (name, category, type, colour, box) => ({ name, category, type, colour, pattern: 'plain', box, on: null })
    const found = { worn: false, occasions: [], items: [thing('Green Shirt', 'tops', 'shirt', 'green', [10, 4, 90, 50]), thing('Beige Trousers', 'bottoms', 'chinos', 'beige', [20, 55, 50, 96]), thing('Brown Belt', 'accessories', 'belt', 'brown', [60, 60, 90, 90])] }
    Object.assign(pc, { things: () => found, finish: true })
    const all = async () => stored(page, 'garments', 'images', 'batches')
    await choose(page, 'Items', sample('clothes-on-bed'))
    await page.getByRole('button', { name: '1 photo shows several items' }).click()
    const again = button(page, 'Compare with wardrobe again')
    await again.waitFor()
    await shot(page, 'again-button')
    const before = (await all())[1]
    assert.equal(pc.sheets.length, 1, 'it was compared when it was added, and not again by itself')
    // What the owner has combined stays so.
    await button(page, 'Combine items').click()
    assert.equal(await again.count(), 0)
    for (const n of [1, 2]) await page.locator('.founds button').nth(n).click()
    await button(page, 'Combine 2').click()
    await again.click()
    await page.getByText('None of these are in your wardrobe yet.').waitFor()
    await shot(page, 'again-none')
    assert.equal(await page.locator('.founds li').count(), 2)
    assert.deepEqual([(await all())[1], (await all())[2].length], [before, 0], 'nothing is left of it')
    // The PC cannot say: that is not the same as nothing.
    pc.worn = 'nonsense'
    await again.click()
    await page.getByText('The photo could not be compared.').waitFor()
    pc.worn = [{ n: 1, is: 'A', sure: true, also: [] }, { n: 2, is: null, sure: true, also: [] }]
    pc.hold = 'worn'
    await button(page, 'Try again').click()
    await page.getByText('Comparing 2 items with your wardrobe').waitFor()
    await shot(page, 'again-looking')
    pc.hold = null
    await page.getByText('1 photo, 2 items').waitFor()
    await page.getByRole('region', { name: 'You have this already' }).or(page.getByRole('region', { name: 'You have these already' })).getByRole('group', { name: 'Batik Shirt' }).waitFor()
    await button(page, 'Add photo, create 1 item').click()
    await page.locator('.grid').waitFor()
    for (let i = 0; i < 100 && (await all())[0].some((g) => g.pictures.some((p) => p.job)); i++) await wait(100)
    const [garments, images, batches] = await all()
    assert.deepEqual([garments.filter((g) => !g.deleted).length, batches.length], [6, 0])
    assert(garments.find((g) => g.id === 'c0').pictures.some((p) => p.only === 'Green Shirt'))
    assert(garments.some((g) => g.pictures.some((p) => /^Beige Trousers .*Brown Belt/.test(p.only))), 'what was combined is one item')
    assert.equal(images, 2 * garments.flatMap((g) => [...g.pictures, ...g.pending]).length, 'no picture is left over')
  }],
  ['AI by PC: a waiting photo is compared again by itself once items were added, but not while it is open', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await dye(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    const thing = (name, category, type, colour, box) => ({ name, category, type, colour, pattern: 'plain', box, on: null })
    const pair = { worn: false, occasions: [], items: [thing('Navy Running Tee', 'tops', 'tshirt', 'navy', [10, 4, 90, 50]), thing('Red Shorts', 'bottoms', 'shorts', 'red', [20, 55, 80, 96])] }
    Object.assign(pc, { things: () => pair, finish: true, hold: 'photo' })
    const several = page.getByRole('button', { name: /show(s)? several items/ })
    // The front of both, and then the back of both, before anything was added
    await choose(page, 'Items', sample('clothes-on-bed'))
    await page.getByRole('button', { name: '1 photo shows several items' }).waitFor({ timeout: 20000 })
    await choose(page, 'Items', sample('accessories-table'))
    await page.getByRole('button', { name: '2 photos show several items' }).waitFor({ timeout: 20000 })
    assert.equal(pc.sheets.length, 2)
    const waiting = async () => (await stored(page, 'garments'))[0].filter((g) => g.found && !g.deleted).sort((a, b) => a.created - b.created).map((g) => g.id)
    const [front, rear] = await waiting()
    pc.worn = [{ n: 1, is: 'A', sure: true, also: [] }, { n: 2, is: 'A', sure: true, also: [] }]
    await page.goto(`${url}#/found/${front}`)
    await button(page, 'Add 2 items').click()
    await page.getByRole('button', { name: /1 photo to match/ }).waitFor({ timeout: 20000 })
    assert.equal(await several.count(), 0)
    assert.equal(pc.sheets.length, 3)
    await page.waitForFunction(() => document.querySelector('.faces img')?.naturalWidth)
    await shot(page, 'again-itself')
    await page.getByRole('button', { name: /1 photo to match/ }).click()
    const mine = page.getByRole('region', { name: 'You have these already' })
    await mine.getByRole('group', { name: 'Navy Running Tee' }).waitFor()
    await mine.getByRole('group', { name: 'Red Shorts' }).waitFor()
    await button(page, 'Add photo to 2 items').click()
    await page.locator('.grid').waitFor()
    const [garments, batches] = await stored(page, 'garments', 'batches')
    assert.deepEqual([garments.filter((g) => !g.deleted).length, batches.length, garments.find((g) => g.id === rear).pictures.length], [7, 0, 0])

    // A photo that is open stays as it is until the owner leaves it.
    pc.worn = null
    await choose(page, 'Items', sample('fitting-room'))
    await several.click({ timeout: 20000 })
    await page.getByText('Tap what you want to add.').waitFor()
    const asked = pc.sheets.length
    pc.worn = [{ n: 1, is: 'A', sure: true, also: [] }]
    await page.evaluate(async () => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction('garments', 'readwrite')
      const store = t.objectStore('garments')
      store.get('c0').onsuccess = (e) => store.put({ ...e.target.result, id: 'late', name: 'Late Tee', type: 'tshirt', colours: ['navy'], created: Date.now(), updated: Date.now() })
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    })
    await wait(2500)
    assert.equal(pc.sheets.length, asked)
    assert.equal(await page.getByText('Tap what you want to add.').count(), 1)
    pc.hold = null
    await button(page, 'Back').click()
    await page.getByRole('button', { name: /1 photo to match/ }).waitFor({ timeout: 20000 })
    assert.equal(pc.sheets.length, asked + 1)
  }],
  ['AI by PC: several photos at once know what is owned, and the other half of a pair stays with it', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await dye(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    pc.things = (n) => ({ worn: false, occasions: [], items: [{ name: ['Green Shirt', 'Green Shirt', 'Brown Loafers'][n], category: n === 2 ? 'shoes' : 'tops', type: n === 2 ? 'loafers' : 'shirt', colour: n === 2 ? 'brown' : 'green', pattern: 'plain', box: [5, 5, 95, 95], on: null }] })
    const it = (ns, name, category) => ({ photos: ns.map(([n, view]) => ({ n, view })), sure: true, category, colour: 'green', name })
    pc.match = () => ({ items: [it([[1, 'front'], [2, 'back']], 'green shirt', 'tops'), it([[3, 'front']], 'brown loafers', 'shoes')] })
    Object.assign(pc, { finish: true, hold: 'worn', worn: [{ n: 1, is: 'A', sure: true, also: [] }, { n: 2, is: 'A', sure: false, also: [] }] })
    await choose(page, 'Items', sample('mirror-outfit'), sample('clothes-rail'), sample('clothes-on-bed'))
    await page.getByText('Comparing 2 items with your wardrobe').waitFor()
    pc.hold = null
    await page.getByText('3 photos, 2 items').waitFor()
    await page.getByRole('region', { name: 'You have these already' }).getByRole('group', { name: 'Batik Shirt' }).waitFor()
    await page.getByRole('region', { name: 'One photo each' }).getByRole('group', { name: 'Brown Loafers' }).waitFor() // not sure, so it is new
    await button(page, 'Add photos, create 1 item').click()
    await page.getByText('a new photo of 1 you have').waitFor()
    for (let i = 0; i < 100 && (await stored(page, 'garments'))[0].some((g) => g.pictures.some((p) => p.job)); i++) await wait(100)
    const shirt = (await stored(page, 'garments'))[0].find((g) => g.id === 'c0')
    assert.deepEqual(shirt.pictures.filter((p) => !p.flat).map((p) => p.view), ['front', 'front', 'back'])
    assert(shirt.pictures.some((p) => p.flat && p.view === 'back'), 'its back has a flat-lay now')
  }],
  ['AI by PC: a further photo also shows something else that is owned, and it can be added there too', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    await fill(page)
    await dye(page)
    await page.reload()
    await page.getByText('Batik Shirt').waitFor()
    const thing = (name, category, type, colour, box) => ({ name, category, type, colour, pattern: 'plain', box, on: null })
    Object.assign(pc, { finish: true, views: Array(20).fill('back'), each: { 0: { items: 2 } }, things: () => ({ worn: false, occasions: [], items: [thing('Green Shirt', 'tops', 'shirt', 'green', [10, 4, 90, 50]), thing('Beige Trousers', 'bottoms', 'chinos', 'beige', [20, 55, 80, 96])] }), worn: [{ n: 1, is: 'A', sure: true, also: [] }, { n: 2, is: 'A', sure: true, also: [] }] })
    const further = async () => {
      await button(page, 'Add photos').click()
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog.menu').getByRole('button', { name: 'Choose from gallery' }).click()])
      await chooser.setFiles(sample('clothes-on-bed'))
    }
    await page.goto(`${url}#/garment/c0/edit`)
    await further()
    const offer = page.getByRole('region', { name: 'This photo also shows your Beige Chinos' })
    await offer.waitFor({ timeout: 20000 })
    assert.equal(await page.locator('.shows-too').count(), 1, 'not the shirt itself')
    await offer.scrollIntoViewIfNeeded()
    await shot(page, 'also')
    await offer.getByRole('button', { name: 'Add there too' }).click()
    await page.getByText('Added to Beige Chinos too.').waitFor()
    const [garments, batches] = await stored(page, 'garments', 'batches')
    assert.deepEqual([garments.find((g) => g.id === 'c2').pictures.filter((p) => p.only === 'Beige Trousers').length, batches.length], [1, 0])
    await page.goto(`${url}#/`)
    assert.equal(await page.getByText(/to match/).count(), 0)
    // Not wanted, and nothing is left behind.
    for (let i = 0; i < 100 && (await stored(page, 'garments'))[0].some((g) => g.pictures.some((p) => p.job)); i++) await wait(100)
    pc.each = { [pc.sent.length]: { items: 2 } }
    await page.goto(`${url}#/garment/c0/edit`)
    await further()
    await offer.getByRole('button', { name: 'No', exact: true }).click({ timeout: 20000 })
    await offer.waitFor({ state: 'detached' })
    for (let i = 0; i < 100 && (await stored(page, 'garments'))[0].some((g) => g.pictures.some((p) => p.job)); i++) await wait(100)
    const [now, images, none] = await stored(page, 'garments', 'images', 'batches')
    assert.deepEqual([none.length, images], [0, 2 * now.flatMap((g) => [...g.pictures, ...g.pending]).length])
  }],
  ['AI by PC: finds the photos of the same item, lets the owner check, and makes one item of each', async (box) => {
    const pc = await standInPc(box)
    const page = await box.page()
    await page.goto(`${url}#/`)
    await connect(page)
    await page.goto(`${url}#/`)
    const several = async (n) => {
      const first = await button(page, 'Add photos').count()
      const chooser = first ? (await Promise.all([page.waitForEvent('filechooser'), button(page, 'Add photos').click()]))[0] : await gallery(page, 'Items')
      await chooser.setFiles(Array.from({ length: n }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
    }
    const stored = () => page.evaluate(async () => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const all = (s) => new Promise((r) => (db.transaction(s).objectStore(s).getAll().onsuccess = (e) => r(e.target.result)))
      const out = { garments: await all('garments'), images: (await all('images')).length, batches: await all('batches') }
      db.close()
      return out
    })
    pc.match = null // it takes its time
    await several(7)
    await page.getByText('Looking at your 7 photos').waitFor()
    await shot(page, 'match-looking')
    await button(page, 'Continue in the background').click()
    await page.getByRole('button', { name: /Looking at 7 photos/ }).waitFor()
    assert.equal(await page.locator('.grid li').count(), 0, 'nothing is created yet')
    const it = (ns, more) => ({ photos: ns.map(([n, view]) => ({ n, view })), sure: true, category: 'tops', name: 'navy tee', ...more })
    pc.match = () => ({ items: [it([[1, 'front'], [2, 'back']]), it([[3, 'back'], [4, 'front']], { sure: false, name: 'black tee' }), it([[5, 'front'], [6, 'back']], { name: 'grey jeans', category: 'bottoms' }), it([[7, 'front']], { name: 'black belt', category: 'accessories' })] })
    await page.getByRole('button', { name: /7 photos to match/ }).click()
    await page.getByText('7 photos, 4 items').waitFor()
    assert.deepEqual([pc.overviews.length, pc.overviews[0][0], pc.jobs.size], [1, 'match', 0], 'asked once, and nothing stays on the PC')
    await shot(page, 'match-check')

    // A closed app comes back to the same place
    await page.reload()
    const unsure = page.getByRole('region', { name: 'Please check' })
    const pairs = page.getByRole('region', { name: 'Belong together' })
    const singles = page.getByRole('region', { name: 'One photo each' })
    await unsure.getByText('Black Tee').waitFor()
    assert(await button(page, 'Check 1 more first').isDisabled())
    await unsure.getByRole('button', { name: 'No, separate' }).click()
    await page.getByText('7 photos, 5 items').waitFor()
    assert.equal(await singles.getByRole('group').count(), 3)
    // Looking closer, and back
    await pairs.getByRole('button', { name: 'Enlarge Navy Tee, picture 2' }).click()
    await page.locator('.viewer').waitFor()
    await page.goBack()
    await page.locator('.viewer').waitFor({ state: 'detached' })
    // Together after all: the other half comes first
    await singles.getByRole('group', { name: 'Black Tee' }).first().getByRole('button', { name: 'Find match' }).click()
    const window = page.getByRole('dialog', { name: 'Which one belongs to it?' })
    assert.equal(await window.locator('.match-grid b').first().innerText(), 'Black Tee')
    await shot(page, 'match-find')
    await window.locator('.match-grid .match-card').first().click()
    await page.getByText('7 photos, 4 items').waitFor()
    assert.equal(await pairs.getByRole('group').count(), 3)
    await pairs.getByRole('group', { name: 'Grey Jeans' }).getByRole('button', { name: 'Split' }).click()
    await button(page, 'Create 5 items').click()
    await page.locator('.grid').waitFor()
    const now = await stored()
    assert.deepEqual([now.garments.length, now.images, now.batches.length], [5, 14, 0])
    const both = now.garments.filter((g) => g.pictures.length === 2)
    assert.equal(both.length, 2)
    for (const g of both) {
      assert.deepEqual(g.pictures.map((p) => p.view), ['front', 'back'])
      assert.deepEqual(g.pictures.map((p) => [p.job.kind, p.job.fill]), [['photo', true], ['flatlay', false]], 'described once, and a flat-lay of each side')
    }
    pc.finish = true
    await flats(page, 5) // counted by item
    const drawn = async () => (await stored()).garments.map((g) => g.pictures.filter((p) => p.flat).map((p) => p.view))
    for (let i = 0; i < 40 && (await drawn()).flat().length < 7; i++) await wait(300)
    assert.deepEqual((await drawn()).map((v) => v.length).sort(), [1, 1, 1, 2, 2], 'one for each side')
    assert((await stored()).garments.filter((g) => g.pictures.length === 4).every((g) => g.pictures.map((p) => `${p.flat ? 'flat ' : ''}${p.view}`).join() === 'flat front,flat back,front,back'), 'the front first, and then the back')
    pc.finish = false

    // A PC that cannot do it yet, or fails: said plainly, and by hand it always works
    pc.dated = true
    await several(2)
    await page.getByText('The photos could not be compared.').waitFor()
    await page.getByText('double-click update.cmd').waitFor()
    pc.dated = false
    pc.match = () => ({ items: [] })
    await button(page, 'Try again').click()
    await page.getByText('The AI could not compare these photos.').waitFor()
    pc.off = true
    await button(page, 'Try again').click()
    await page.getByText('Waiting', { exact: true }).waitFor()
    await button(page, 'Match them yourself').click()
    await page.getByText('2 photos, 2 items').waitFor()
    await page.getByRole('button', { name: 'Find match' }).first().click()
    await window.locator('.match-grid .match-card').click()
    await button(page, 'Create 1 item').waitFor()
    // Not wanted after all
    await button(page, 'Delete photos').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.locator('.grid').waitFor()
    assert.equal(await page.locator('.upload').count(), 0)
    const last = await stored()
    assert.deepEqual([last.garments.length, last.images, last.batches.length], [5, 28, 0], 'their pictures are gone too')
  }],
  ['AI: matches photos with OpenAI, looks twice when there are many, and says what went wrong', async (box) => {
    const ai = await standIn(box)
    const page = await withKey(box, { auto: false })
    const seen = []
    // The first 26 photos are fronts, the others their backs. No part has a pair, so the second look has to find them.
    ai.match = (n) => {
      seen.push(n)
      const each = (i, view) => ({ photos: [{ n: i + 1, view }], sure: true, category: 'tops', name: 'Tee' })
      if (seen.length === 1) return { items: Array.from({ length: n }, (_, i) => each(i, 'front')) }
      if (seen.length === 2) return { items: Array.from({ length: n }, (_, i) => each(i, 'back')) }
      return { items: Array.from({ length: Math.ceil(n / 2) }, (_, i) => ({ ...each(i, 'front'), photos: [{ n: i * 2 + 1, view: 'front' }, { n: i * 2 + 2, view: 'back' }] })) }
    }
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Add photos').click()])
    await chooser.setFiles(Array.from({ length: 52 }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
    await page.getByText('52 photos, 26 items').waitFor({ timeout: 40_000 })
    assert.deepEqual(seen, [26, 26, 26, 26])
    await button(page, 'Create 26 items').click()
    await page.getByText('26 items', { exact: true }).waitFor()
  }],
  ['AI by PC: fills in what was added before there was a PC, once, unless the owner began', async (box) => {
    const pc = await standInPc(box)
    const page = await box.page()
    await page.goto(`${url}#/`)
    await add(page, 2)
    await page.getByText('What is this?').waitFor()
    await button(page, 'Bottoms').click()
    await button(page, 'Next item').click()
    await page.getByText('What is this?').waitFor()
    await button(page, 'Skip for now').click()
    await page.getByText('1 new item to finish').waitFor()
    pc.finish = true
    pc.seen = { name: 'Brown belt', category: 'accessories', occasions: [] } // still incomplete afterwards
    await connect(page)
    await page.getByRole('link', { name: 'Brown Belt', exact: true }).waitFor()
    await button(page, 'Accessories').click()
    await page.getByText('1 item', { exact: true }).waitFor()
    await page.getByRole('link', { name: 'Brown Belt', exact: true }).waitFor()
    for (let i = 0; i < 3; i++) await page.evaluate(() => dispatchEvent(new Event('online'))).then(() => wait(200))
    assert.equal(pc.sent.length, 1, 'not repeated, and the item the owner began is left alone')
    await button(page, 'Bottoms').click()
    await page.getByText('1 item', { exact: true }).waitFor()
  }],
  ['AI by PC: tries again by itself after a fault, but not at once', async (box) => {
    const pc = await standInPc(box)
    const page = await paired(box)
    pc.finish = 'broken'
    await add(page)
    await page.getByText('Waiting', { exact: true }).waitFor()
    await page.locator('.grid a').click()
    await page.getByText('will try again by itself').waitFor()
    await shot(page, 'later')
    pc.finish = true
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await wait(500)
    assert.equal(pc.sent.length, 1, 'gives it some time first')
    const due = await page.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const t = db.transaction('garments', 'readwrite')
      const get = t.objectStore('garments').getAll()
      const g = await new Promise((r) => (get.onsuccess = () => r(get.result[0])))
      const { again, tries } = g.pictures[0].job
      g.pictures[0].job.again = 1
      t.objectStore('garments').put(g)
      await new Promise((r) => (t.oncomplete = r))
      db.close()
      return [Math.round((again - Date.now()) / 60_000), tries]
    })
    assert.deepEqual(due, [5, 1])
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await flatFirst(page)
    await page.getByRole('heading', { name: 'Navy Striped Tee' }).waitFor()
    assert.equal(pc.sent.length, 2)
  }],
  ['the AI, the PC helper and the app know the same choices', async () => {
    const { CATEGORIES, COLOURS, MATERIALS, OCCASIONS, PATTERNS, TYPES } = await import('../src/model.ts')
    const { readFile } = await import('node:fs/promises')
    const helper = await readFile('pc-helper/helper.py', 'utf8')
    for (const list of [CATEGORIES, COLOURS, PATTERNS, MATERIALS, OCCASIONS]) {
      const keys = Object.keys(list)
      const line = helper.match(new RegExp(`"(${keys[0]}\\|[a-z|]+)"`))[1]
      assert.deepEqual(line.split('|').sort(), keys.sort())
    }
    const { details } = JSON.parse(await readFile('shared/prompts.json', 'utf8'))
    for (const [category, types] of Object.entries(TYPES)) {
      const told = details.match(new RegExp(`[.;] ${category}: ([a-z, ]+)[;.]`))[1].split(', ')
      assert.deepEqual([...told, 'other'], Object.keys(types), category)
    }
  }],
  ['AI by PC: looks at the clothes again when the lists have grown, and keeps what the owner set', async (box) => {
    const pc = await standInPc(box)
    pc.finish = true
    const page = await paired(box)
    await add(page, 2)
    await flats(page, 2)
    await page.locator('.grid a').first().click()
    await change(page, 'Occasion', 'Sport')
    assert.equal(await fact(page, 'Type'), 'T-shirt', 'the AI fills in the type')
    await change(page, 'Type', 'Polo')
    await write(page, 'Name', 'my best tee')
    pc.seen = { name: 'Something else', category: 'Tops', type: 'Tank Top', colours: [{ colour: 'Light blue', share: 90 }], pattern: 'textured', material: 'Linen', warmth: 3, occasions: ['home', 'Outdoor'] }
    pc.lists = 3
    await page.goto(`${url}#/settings/again`)
    await button(page, 'Update 2 items').click()
    await page.getByText('needs an update').waitFor()
    assert.equal(await page.getByRole('alertdialog').count(), 0)
    pc.lists = 4
    await button(page, 'Update 2 items').click()
    await page.getByText('Update details of 2 items?').waitFor()
    await shot(page, 'again')
    await button(page, 'Update').click()
    await page.getByText('being updated').waitFor()
    await page.getByRole('dialog', { name: 'Update details with AI' }).getByRole('button', { name: /^(Update \d+ items?|Nothing to update)$/ }).waitFor()
    const saved = await page.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const get = db.transaction('garments').objectStore('garments').getAll()
      return new Promise((r) => (get.onsuccess = () => r(get.result.map((g) => [g.name, g.category, g.type, g.colours.join(), g.pattern, g.material, g.warmth, g.occasions.join(), g.pictures.filter((p) => p.flat).length].join(' / ')).sort())))
    })
    assert.deepEqual(saved, ['Navy Striped Tee / tops / tanktop / lightblue / textured / linen / 1 / home,outdoor / 1', 'my best tee / tops / polo / lightblue / textured / linen / 1 / casual,sport / 1'])
    assert.deepEqual(['items', 'photo', 'details'].map((k) => pc.queries.filter((q) => q.kind === k).length), [2, 2, 2], 'looked at, added, and looked at again')
  }],
  ['AI by PC: fills in from its page, all of it or only what the owner has not set', async (box) => {
    const pc = await standInPc(box)
    pc.finish = true
    const page = await box.page()
    await page.goto(`${url}#/`)
    await add(page)
    for (const b of ['Bottoms', 'Jeans', 'Grey', 'Work', 'Done']) await button(page, b).click()
    await connect(page)
    await page.locator('.grid a').click()
    await write(page, 'Brand', 'Uniqlo')
    const ai = button(page, 'Fill in details with AI')
    for (const width of [1440, 820, 390]) {
      await page.setViewportSize({ width, height: 844 })
      const [b, icon] = [await ai.boundingBox(), await ai.locator('svg').boundingBox()]
      assert(b.height <= 56 && icon.width <= 26, `the button is ${b.height} high and its icon ${icon.width} wide at ${width}`)
    }
    await shot(page, 'fill-in')
    await ai.click()
    await shot(page, 'fill-in-ask')
    await page.locator('dialog.menu').getByRole('button', { name: 'Cancel' }).click()
    await wait(200)
    assert.equal(pc.sent.length, 0)
    await ai.click()
    await page.getByRole('button', { name: /Only what I have not set/ }).click()
    await says(page, 'Pattern', 'Stripes')
    for (const [row, is] of [['Category', 'Bottoms'], ['Type', 'Jeans'], ['Colour', 'Grey'], ['Occasion', 'Work'], ['Warmth', 'Light']]) assert.equal(await fact(page, row), is)
    await ai.click() // back when it is done
    pc.finish = false
    await page.getByRole('button', { name: /^Everything/ }).click()
    await page.getByText('Anything you set yourself will be replaced.').waitFor()
    assert.equal(await page.getByText('Anything you set yourself is kept').count(), 0)
    await page.locator('.at-work .spin').waitFor()
    assert.equal(await page.locator('.photo-busy').count(), 0, 'details are not about the picture')
    await shot(page, 'fill-in-busy')
    assert.equal(await fact(page, 'Type'), 'Jeans', 'the old choices stay until there are new ones')
    await change(page, 'Warmth', 'Warm') // set while the AI is at work, so it is the owner's
    pc.finish = true
    await says(page, 'Type', 'T-shirt')
    for (const [row, is] of [['Category', 'Tops'], ['Colours', 'Navy, White'], ['Occasion', 'Casual'], ['Warmth', 'Warm'], ['Name', 'Navy Striped Tee'], ['Brand', 'Uniqlo']]) assert.equal(await fact(page, row), is)
    assert.equal(pc.sent.length, 2)
  }],
  ['AI: suggests a name for an item that was filled in by hand', async (box) => {
    await standIn(box)
    const page = await box.page()
    await page.goto(`${url}#/`)
    await add(page)
    await page.getByText('What is this?').waitFor()
    for (const b of ['Bottoms', 'Grey', 'Work', 'Light', 'Done']) await button(page, b).click()
    await page.goto(`${url}#/settings/ai`)
    await page.getByText('Use an OpenAI key instead').click()
    await page.getByLabel('OpenAI key').fill('sk-good-1234')
    await button(page, 'Check and save key').click()
    await page.getByText('ends in 1234').waitFor()
    await page.goto(`${url}#/`)
    await page.getByRole('link', { name: 'Grey Bottoms', exact: true }).click()
    await button(page, 'Suggest a name').click()
    await page.getByRole('heading', { name: 'Navy Striped Tee' }).waitFor()
    for (const [row, is] of [['Category', 'Bottoms'], ['Colour', 'Grey']]) assert.equal(await fact(page, row), is, 'as the owner set it')
  }],
  ['clothes from the first version survive the upgrade', async (box) => {
    const page = await box.page()
    await page.goto(new URL('sw.js', url).href)
    await page.evaluate(async (bytes) => {
      const open = indexedDB.open('digital-wardrobe-test', 10) // the library stores version 1 as 10
      open.onupgradeneeded = () => {
        const g = open.result.createObjectStore('garments', { keyPath: 'id' })
        g.createIndex('category', 'category')
        g.createIndex('updated', 'updated')
        open.result.createObjectStore('images', { keyPath: 'id' })
      }
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const t = db.transaction(['garments', 'images'], 'readwrite')
      const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' })
      for (const id of ['full', 'thumb']) t.objectStore('images').add({ id, blob })
      t.objectStore('garments').add({ id: 'old', name: 'My old coat', category: 'outerwear', colours: ['black'], pattern: null, warmth: 3, occasions: [], rain: false, original: { full: 'full', thumb: 'thumb' }, flatlay: null, pending: null, archived: true, created: 1, updated: 1, deleted: null })
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    }, [...png])
    await page.goto(`${url}#/`)
    await page.getByRole('link', { name: 'My old coat' }).click() // it was archived, and is back in sight
    await page.locator('.gallery-shot img').waitFor()
    await change(page, 'Occasion', 'Work')
    const saved = await page.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const get = db.transaction('garments').objectStore('garments').get('old')
      return new Promise((r) => (get.onsuccess = () => r(get.result)))
    })
    assert.deepEqual(saved.edited.sort(), ['category', 'colours', 'name', 'occasions', 'warmth'])
    assert.equal(saved.name, 'My old coat', 'a name the owner typed stays as typed')
    assert.equal(saved.favourite, false)
    for (const gone of ['archived', 'original', 'photos', 'flatlay', 'jobs']) assert(!(gone in saved), gone)
    assert.deepEqual(saved.pictures, [{ full: 'full', thumb: 'thumb', flat: false, view: 'front', of: null, mine: false, job: null }])
    assert.deepEqual(saved.pending, [])
    assert.deepEqual(saved.tags, [])
    assert.equal(saved.type, null)
    assert.equal(saved.condition, null)
  }],
  ['names from before get a capital for each word, except those the owner typed', async (box) => {
    const page = await box.page()
    await page.goto(new URL('sw.js', url).href)
    await page.evaluate(async (bytes) => {
      const open = indexedDB.open('digital-wardrobe-test', 60)
      open.onupgradeneeded = () => {
        const g = open.result.createObjectStore('garments', { keyPath: 'id' })
        for (const i of ['category', 'updated']) g.createIndex(i, i)
        for (const s of ['images', 'device']) open.result.createObjectStore(s, { keyPath: 'id' })
      }
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const t = db.transaction(['garments', 'images'], 'readwrite')
      for (const id of ['full', 'thumb']) t.objectStore('images').add({ id, blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }) })
      const one = (id, name, edited, category = 'tops') => ({ id, name, brand: '', category, colours: ['navy'], pattern: null, warmth: 1, occasions: ['work'], rain: false, pictures: [{ full: 'full', thumb: 'thumb', flat: false, view: 'front', of: null, mine: false, job: null }], pending: [], arranged: false, edited, favourite: false, created: 1, updated: 1, deleted: null })
      for (const g of [one('a', 'beige tailored blazer', []), one('b', "Men's V-neck NASA t-shirt", ['colours']), one('c', 'my lucky shirt', ['name']), one('d', '', [])]) t.objectStore('garments').add(g)
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    }, [...png])
    await page.goto(`${url}#/`)
    await page.locator('.grid a').first().waitFor()
    assert.deepEqual((await page.locator('.name').allTextContents()).sort(), ['Beige Tailored Blazer', "Men's V-Neck NASA T-Shirt", 'Navy Top', 'my lucky shirt'])
  }],
]
// A few browsers at a time: quick, without starving each other.
const lanes = Array.from({ length: 4 }, async () => {
  for (let c; (c = checks.shift()); ) if (!process.env.ONLY || new RegExp(process.env.ONLY).test(c[0])) await check(...c)
})
await Promise.all(lanes)
finish()
