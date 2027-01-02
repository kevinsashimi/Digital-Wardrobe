// Joins the built app to the real helper program, with a stand-in only for Hermes itself.
//   npm run build && NODE_PATH=$(npm root -g) node tests/check_joined.mjs
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { add, check, finish, png, url, fact } from './lib.mjs'

const seen = []
let asked
const keys = new Map()
const hermes = createServer(async (req, res) => {
  let body = ''
  for await (const part of req) body += part
  // Like Hermes: the same key with another request is refused.
  const key = req.headers['idempotency-key']
  if (keys.has(key) && keys.get(key) !== body) return res.writeHead(409).end('{"error":{"message":"admission_conflict"}}')
  keys.set(key, body)
  const ask = JSON.parse(body).messages[0].content
  if (ask[0].text.includes('\nItems:\n')) {
    asked = ask
    const content = 'Here:\n{"outfits": [{"items": [1, 2, 3], "why": "Smart enough for the theme."}]}'
    return res.writeHead(200).end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }))
  }
  const path = ask[0].text.match(/image_url="(.+?)"/)?.[1]
  seen.push({ path, same: path && ask[1].image_url.url.endsWith((await readFile(path)).toString('base64')) })
  const content = path
    ? `![image](data:image/png;base64,${png.toString('base64')})`
    : '{"is_clothing":true,"view":"front","name":"Navy sports shirt","category":"tops","colours":[{"colour":"navy","share":93},{"colour":"white","share":7}],"pattern":"plain","warmth":1,"occasions":["sport","casual"],"rain":false}'
  res.writeHead(200).end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }))
}).listen(0)
const data = await mkdtemp(join(tmpdir(), 'helper-'))
const code = 'a-code-that-is-long-enough'
// The app's test address stands in for the published one.
await writeFile(join(data, 'config.json'), JSON.stringify({ hermes_url: `http://127.0.0.1:${hermes.address().port}/v1`, hermes_key: 'k', code, origins: [new URL(url).origin] }))
const helper = spawn('python3', ['pc-helper/helper.py', 'run'], { env: { ...process.env, WARDROBE_HELPER_DATA: data }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((r) => helper.stdout.once('data', r))

await check('AI joined: from photo to flat-lay through the real helper', async (box) => {
  box.prepare = (c) =>
    c.route('https://home-pc.example.ts.net:8443/**', async (route) => {
      const { pathname, search } = new URL(route.request().url())
      await route.fulfill({ response: await route.fetch({ url: `http://127.0.0.1:8770${pathname}${search}` }) })
    })
  const page = await box.restart()
  const text = Buffer.from(JSON.stringify({ url: 'https://home-pc.example.ts.net:8443', code })).toString('base64url')
  await page.goto(`${url}#/settings/ai`)
  await page.getByLabel('Connection code').fill('nonsense')
  await page.getByRole('button', { name: 'Connect Host PC' }).click()
  await page.getByText('That is not a connection code').waitFor()
  await page.getByLabel('Connection code').fill(text)
  await page.getByRole('button', { name: 'Connect Host PC' }).click()
  await page.locator('dd').getByText('Connected', { exact: true }).waitFor()
  await page.goto(`${url}#/`)
  await add(page)
  await page.getByText('Navy Sports Shirt', { exact: true }).waitFor()
  await page.locator('.grid .tile.flat').waitFor()
  assert.equal(seen.length, 2)
  await page.locator('.grid a').first().click()
  assert.equal(await fact(page, 'Colour'), 'Navy', 'white stripes on 7% of the shirt do not count')
  await page.goBack()
  await page.locator('.grid').waitFor()
  assert(seen.some((s) => s.same), 'Hermes was given the same photo as a file and as an attachment')
  await page.waitForTimeout(300)
  assert.deepEqual(await readdir(join(data, 'jobs')), [], 'the PC kept nothing')

  // Outfits for an event, through the same helper
  await page.evaluate(async () => {
    const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
    const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
    const t = db.transaction('garments', 'readwrite')
    const all = t.objectStore('garments')
    all.getAll().onsuccess = (e) => [['tops', 'shirt'], ['bottoms', 'trousers'], ['shoes', 'loafers']].forEach(([category, type], i) => all.put({ ...e.target.result[0], id: `x${i}`, category, type, name: `Item “${type}”`, created: 9e12 - i }))
    await new Promise((r) => (t.oncomplete = r))
    db.close()
  })
  await page.reload()
  await page.goto(`${url}#/today`)
  await page.getByRole('button', { name: /^What is it for/ }).click()
  await page.getByLabel('Or describe it in your own words').fill('Dîner “au jardin” 花园')
  await page.getByRole('button', { name: 'Ask the AI' }).click()
  await page.getByText('Smart enough for the theme.').waitFor()
  assert.equal(asked.length, 1, 'no photo goes along')
  assert(asked[0].text.includes('Event: Dîner “au jardin” 花园\n') && asked[0].text.includes('1. Item “shirt”; Shirt'))
  await page.waitForTimeout(300)
  assert.deepEqual(await readdir(join(data, 'jobs')), [], 'the PC kept nothing of the question')
})
helper.kill()
hermes.close()
finish()
