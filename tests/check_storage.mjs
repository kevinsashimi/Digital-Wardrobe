// Checks that the app always gives an answer when the phone's storage misbehaves.
//   npm run build && NODE_PATH=$(npm root -g) node tests/check_storage.mjs
// Uses a browser profile on disk, as a phone does. (check_app.mjs uses a private window, kept in memory.)
import { add, check, finish, png, url } from './lib.mjs'

/** Makes opening storage fail (or never answer) the first `times` times. */
const spoil = ({ times, silent }) => {
  const open = IDBFactory.prototype.open
  let n = 0
  IDBFactory.prototype.open = function (...a) {
    if (n++ >= times) return open.apply(this, a)
    const req = new EventTarget()
    if (!silent)
      setTimeout(() => {
        req.error = new DOMException('Internal error opening backing store for indexedDB.open.', 'UnknownError')
        const e = new Event('error', { cancelable: true })
        Object.defineProperty(e, 'target', { value: req })
        req.onerror?.(e)
      }, 0)
    return req
  }
}

const empty = 'Start with a few clothes'
const trouble = 'The app could not read your wardrobe'

await Promise.all([
  check('recovers by itself when storage fails to open once', async (box) => {
    const page = await box.page()
    await page.addInitScript(spoil, { times: 1 })
    await page.goto(`${url}#/`)
    await page.getByText(empty).waitFor()
  }),
  check('says why when storage will not open, and Try again works', async (box) => {
    const page = await box.page()
    await page.addInitScript(spoil, { times: 6 }) // the library tries four times, then once for each of the app's two retries
    await page.goto(`${url}#/`)
    await page.getByText(trouble).waitFor()
    await page.getByText('Internal error opening backing store').waitFor()
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/trouble.png` })
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.getByText(empty).waitFor()
  }),
  check('recovers when storage never answers', async (box) => {
    const page = await box.page()
    await page.addInitScript(spoil, { times: 1, silent: true })
    await page.goto(`${url}#/`)
    await page.getByText('Opening your wardrobe').waitFor()
    await page.getByText(empty).waitFor()
  }),
  check('recovers when the browser closes storage while the app is open', async (box) => {
    const page = await box.page()
    await page.goto(`${url}#/`)
    await page.getByText(empty).waitFor()
    const cdp = await box.context.newCDPSession(page)
    await cdp.send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'indexeddb' })
    await add(page)
    await page.getByText('What is this?').waitFor()
  }),
  check('keeps the photo when storage closes while the camera is open', async (box) => {
    const page = await box.page()
    await page.goto(`${url}#/`)
    await page.getByText(empty).waitFor()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Take photo' }).click()])
    const cdp = await box.context.newCDPSession(page)
    await cdp.send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'indexeddb' })
    await page.waitForTimeout(800)
    await chooser.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: png })
    await page.getByText('What is this?').waitFor()
  }),
  check('keeps clothes on disk after the browser restarts', async (box) => {
    let page = await box.page()
    await page.goto(`${url}#/`)
    await add(page)
    await page.getByText('What is this?').waitFor()
    page = await box.restart()
    await page.goto(`${url}#/`)
    await page.getByText('1 new item to finish').waitFor()
  }),
  check('comes back after leaving for another page', async (box) => {
    const page = await box.page()
    await page.goto(`${url}#/`)
    await add(page)
    await page.getByRole('button', { name: 'Tops' }).click()
    await page.getByRole('button', { name: 'Done' }).click()
    await page.goto(new URL('/nothing', url).href)
    await page.goBack()
    await page.getByText('1 item', { exact: true }).waitFor()
    await page.getByRole('link', { name: 'Top' }).click()
    await page.getByRole('button', { name: 'Photos', exact: true }).waitFor()
  }),
])
finish()
