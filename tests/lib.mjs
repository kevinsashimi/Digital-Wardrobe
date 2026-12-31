// Shared by the checks that use the built app in dist/ with a browser profile kept on disk.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname.replace('/Digital-Wardrobe/test/', '') || 'index.html'
  try {
    const body = await readFile(join('dist', path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((r) => server.listen(0, r))
export const url = `http://localhost:${server.address().port}/Digital-Wardrobe/test/`
export const png = await readFile('public/icons/real-512.png')

export async function check(name, work) {
  const dir = await mkdtemp(join(tmpdir(), 'wardrobe-'))
  const start = async () => {
    const c = await chromium.launchPersistentContext(dir, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: box.workers })
    c.on('page', (p) => p.on('pageerror', (e) => box.errors.push(e.message)))
    c.pages()[0]?.on('pageerror', (e) => box.errors.push(e.message))
    await box.prepare?.(c)
    return c
  }
  const box = { errors: [], workers: name.startsWith('AI') ? 'block' : 'allow' }
  box.page = async () => {
    const page = box.context.pages()[0] ?? (await box.context.newPage())
    page.setDefaultTimeout(9000)
    return page
  }
  box.restart = async () => {
    await box.context.close()
    box.context = await start()
    return box.page()
  }
  box.context = await start()
  try {
    await work(box)
    if (box.errors.length) throw new Error(`Errors in the browser: ${box.errors.join(' | ')}`)
    console.log(`OK    ${name}`)
  } catch (e) {
    const page = await box.page().catch(() => null)
    console.log(`FAIL  ${name}\n${e.message}\nOn screen: ${await page?.evaluate(() => document.body.innerText).catch(() => '?')}`)
    process.exitCode = 1
  }
  await box.context.close().catch(() => {})
  await rm(dir, { recursive: true, force: true })
}

export const add = async (page, count = 1, button = 'Add photos') => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: button }).click()])
  await chooser.setFiles(Array.from({ length: count }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png })))
  if (count > 1) await createAll(page)
}
/** Several photos at once are matched first. Here each is an item of its own. */
export async function createAll(page) {
  const create = page.getByRole('button', { name: /^Create \d+ items?$/ })
  await create.waitFor()
  await create.click()
  await page.locator('.match-foot').waitFor({ state: 'detached' })
}

export function finish() {
  server.close()
  if (!process.exitCode) console.log('ALL OK')
}
