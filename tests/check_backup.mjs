// Checks backup files: a move to another device, merging, replacing, and files that must be refused.
//   npm run build && NODE_PATH=$(npm root -g) node tests/check_backup.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { add, check, finish, url, change, closeRow, fact, openRow, write } from './lib.mjs'

const folder = mkdtempSync(join(tmpdir(), 'backups-'))
const button = (page, name) => page.getByRole('button', { name, exact: true })
const names = async (page) => (await page.locator('.grid .name').allTextContents()).sort()
const noPicker = (box) => {
  // Most checks use the download route, as a file chooser of the system cannot be operated here.
  box.prepare = (c) => c.addInitScript(() => delete window.showSaveFilePicker)
  return box.restart()
}
const home = async (page, count) => {
  await page.goto(`${url}#/`)
  await page.getByText(count === 1 ? '1 item' : `${count} items`, { exact: true }).waitFor()
}
async function start(box) {
  const page = await noPicker(box)
  await page.goto(`${url}#/`)
  await page.getByText('Start with a few clothes').waitFor()
  return page
}
async function dress(page, ...kinds) {
  await add(page, kinds.length)
  for (const [i, k] of kinds.entries()) {
    await page.getByText('What is this?').waitFor()
    await button(page, k).click()
    await button(page, i === kinds.length - 1 ? 'Done' : 'Next item').click()
  }
}
async function rename(page, from, to) {
  await page.getByRole('link', { name: from, exact: true }).click()
  await write(page, 'Name', to)
  await button(page, 'Back').click()
}
let n = 0
async function save(page) {
  await page.goto(`${url}#/settings/backup`)
  await button(page, 'Export backup').click()
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Save or share the file').click()])
  const path = join(folder, `${n++}.zip`)
  await download.saveAs(path)
  await page.getByText('Backup handed over').waitFor()
  return path
}
async function open(page, file) {
  await page.goto(`${url}#/settings/restore`)
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Import backup').click()])
  await chooser.setFiles(file)
}
const python = (code, ...args) => execFileSync('python3', ['-c', code, ...args], { encoding: 'utf8' })
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })

const checks = [
  ['moves a wardrobe to another device, with nothing missing and no secrets', async (box) => {
    const phone = await start(box)
    await dress(phone, 'Tops', 'Bottoms', 'Shoes')
    await rename(phone, 'Top', 'Navy tee')
    await phone.getByRole('link', { name: 'Navy tee' }).click()
    await phone.getByRole('button', { name: 'Favourite' }).click()
    await write(phone, 'Brand', 'Uniqlo')
    await change(phone, 'Type', 'Polo')
    await change(phone, 'Condition', 'Worn')
    await openRow(phone, 'Tag')
    await button(phone, 'Add a tag').click()
    await phone.getByLabel('New tag').fill('Gift, Lent out')
    await phone.getByLabel('New tag').press('Enter')
    await closeRow(phone)
    await openRow(phone, 'Tag')
    await button(phone, 'Lent out').click() // made, but not on any item
    await closeRow(phone)
    await phone.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const t = db.transaction('device', 'readwrite')
      t.objectStore('device').put({ id: 'key', value: 'sk-SECRET' })
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    })
    await phone.goto(`${url}#/create`)
    for (const [shelf, n] of [['Tops', 'Navy tee'], ['Bottoms', 'Bottoms'], ['Shoes', 'Shoes']]) {
      await phone.locator('.closet .pills').getByRole('button', { name: shelf, exact: true }).click()
      await phone.locator('.closet-row').getByRole('button', { name: n, exact: true }).click()
    }
    await button(phone, 'Save outfit').click()
    await phone.getByLabel('Name', { exact: true }).fill('Weekend')
    await button(phone, 'More occasions, or your own').click()
    await phone.getByLabel('Your own occasion').fill('church')
    await button(phone, 'Save').click()
    await phone.getByRole('heading', { name: 'Weekend' }).waitFor()
    await button(phone, 'Wear this').click()
    await button(phone, 'Wearing this').waitFor()
    // A trip with that outfit, and two things packed
    await phone.goto(`${url}#/trip/new`)
    await button(phone, 'Month after').click()
    await phone.getByLabel('Name of your trip').fill('Penang')
    await phone.locator('.span-days button').nth(9).click()
    await phone.locator('.span-days button').nth(11).click()
    await button(phone, 'Plan 3 days').click()
    await button(phone, 'Choose myself').first().click()
    await phone.locator('.picks button').first().click()
    await phone.getByRole('button', { name: /^Suitcase/ }).click()
    await phone.getByRole('button', { name: /Navy tee/ }).click()
    await button(phone, 'Passport').click()
    await phone.getByRole('button', { name: 'Suitcase 2/7' }).waitFor()
    // Taking an item out of the wardrobe says where it would be missed.
    await home(phone, 3)
    await phone.getByRole('link', { name: 'Navy tee' }).click()
    await button(phone, 'Move to Wishlist').click()
    await phone.getByText('It is in 1 outfit and 1 trip.').waitFor()
    await phone.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    const file = await save(phone)
    await shot(phone, 'backup-done')
    const report = python('import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(len(z.namelist()))', file)
    assert.equal(+report, 8, 'other programs can open it: 2 lists and 6 pictures')
    assert(!readFileSync(file).includes('SECRET'), 'no key inside')
    await check('  and opens there', async (other) => {
      const ipad = await start(other)
      await open(ipad, file)
      await ipad.getByText('3 items', { exact: true }).waitFor()
      await shot(ipad, 'backup-open')
      await button(ipad, 'Merge').click()
      await ipad.getByText('Done: 3 items added, 1 outfit changed, 1 diary entry changed, 1 trip changed.').waitFor()
      await home(ipad, 3)
      assert.deepEqual(await names(ipad), ['Bottoms', 'Navy tee', 'Shoes'])
      await ipad.waitForFunction(() => [...document.querySelectorAll('.pic img')].filter((i) => i.naturalWidth).length === 3)
      await ipad.getByRole('link', { name: 'Navy tee' }).click()
      await ipad.locator('.round.loved').waitFor()
      for (const [row, is] of [['Type', 'Polo'], ['Condition', 'Worn'], ['Brand', 'Uniqlo'], ['Tag', 'Gift']]) assert.equal(await fact(ipad, row), is)
      await ipad.goto(`${url}#/outfits`)
      await ipad.locator('.outfit-card').getByText('Weekend').waitFor()
      assert.equal(await ipad.locator('.outfit-card .spot').count(), 3)
      assert.match(await ipad.locator('.outfit-card small').innerText(), /Church$/)
      await ipad.goto(`${url}#/diary`)
      await ipad.locator('.worn b').getByText('Weekend').waitFor()
      assert.equal(await ipad.locator('.worn .spot').count(), 3)
      await ipad.goto(`${url}#/trips`)
      await ipad.locator('.trip-tag').getByText('2 of 7 packed').waitFor()
      await ipad.locator('.trip-tag').getByText('Penang').click()
      await ipad.locator('.trip-day > b').getByText('Weekend').waitFor()
      await ipad.getByRole('button', { name: /^Suitcase/ }).click()
      assert.deepEqual(await ipad.locator('.case li > [aria-pressed=true]').evaluateAll((l) => l.map((b) => (b.getAttribute('aria-label') ?? b.textContent).split(',')[0])), ['Navy tee', 'Passport'])
      // Deleted here, it does not come back with the older backup.
      await button(ipad, 'Edit trip').click()
      await button(ipad, 'Delete trip').click()
      await ipad.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await ipad.getByText('Say when you go').waitFor()
      await ipad.goto(`${url}#/tags`)
      await ipad.locator('.tag-list').getByText('Gift').waitFor()
      await ipad.locator('.tag-list').getByText('Lent out').waitFor()
      await open(ipad, file)
      await button(ipad, 'Merge').click()
      await ipad.getByText('already here').waitFor()
      await ipad.goto(`${url}#/trips`)
      await ipad.getByText('Say when you go').waitFor()
    })
  }],
  ['takes along the photos of the diary, with what is still open', async (box) => {
    const phone = await start(box)
    await dress(phone, 'Tops', 'Bottoms')
    /** All that is stored about days, and which pictures there are */
    const look = (page) =>
      page.evaluate(async () => {
        const open = indexedDB.open('digital-wardrobe-test')
        const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
        const get = (t) => new Promise((r) => (db.transaction(t).objectStore(t).getAll().onsuccess = (e) => r(e.target.result)))
        const [worn, images, garments] = [await get('worn'), (await get('images')).map((i) => i.id).sort(), await get('garments')]
        db.close()
        return { worn, images, garments }
      })
    const day = (id, more) =>
      phone.evaluate(async ([id, more]) => {
        const open = indexedDB.open('digital-wardrobe-test')
        const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
        const t = db.transaction(['worn', 'images', 'garments'], 'readwrite')
        const all = (s) => new Promise((r) => (t.objectStore(s).getAll().onsuccess = (e) => r(e.target.result)))
        const [garments, images] = [await all('garments'), await all('images')]
        for (const k of ['f', 't']) t.objectStore('images').put({ id: `${id}-${k}`, blob: images[0].blob })
        t.objectStore('worn').put({ id, day: '2026-12-30', items: [garments[0].id], name: '', photo: { full: `${id}-f`, thumb: `${id}-t` }, created: 5, updated: 5, deleted: null, ...more, ...(more.seen?.ask && { seen: { ...more.seen, ask: [{ n: 0, ids: [garments[1].id] }] } }) })
        await new Promise((r) => (t.oncomplete = r))
        db.close()
      }, [id, more])
    const thing = (name, on) => ({ name, category: 'bags', type: 'tote', colour: 'red', pattern: 'plain', box: [1, 2, 50, 60], ...(on !== undefined && { on }) })
    await day('open', { seen: { state: 'ready', items: [thing('Red Tote'), thing('Blue Charm', 0), thing('Cap')], rows: [], ask: [], news: [2], left: [] } })
    await day('busy', { seen: { state: 'comparing', remote: 'r1', items: [thing('Red Tote')], rows: [{ n: 0, ids: ['x'] }], ask: [], news: [], left: [] } })
    await phone.reload()
    await home(phone, 2)
    const file = await save(phone)
    await check('  and on the other device', async (other) => {
      const ipad = await start(other)
      await open(ipad, file)
      await button(ipad, 'Merge').click()
      await ipad.getByText('Done: 2 items added, 2 diary entries changed.').waitFor()
      const [here, there] = [await look(phone), await look(ipad)]
      assert.deepEqual(there.images, here.images, 'with every picture')
      const by = (id) => there.worn.find((w) => w.id === id)
      assert.deepEqual(by('open').seen, here.worn.find((w) => w.id === 'open').seen, 'questions stay open')
      assert.deepEqual([by('busy').seen.state, by('busy').seen.remote, by('busy').seen.items], ['finding', undefined, []], 'what was not finished begins again')
      // Deleted there, and back here: the photo goes, and nothing else.
      await ipad.goto(`${url}#/diary`)
      await ipad.locator('.cal').getByRole('button', { name: /^Wednesday 30 December/ }).click()
      await ipad.locator('.worn').filter({ has: ipad.getByRole('region', { name: 'Not in your wardrobe yet' }) }).getByRole('button', { name: 'Delete' }).click()
      await ipad.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await ipad.locator('.that').waitFor()
      const back = await save(ipad)
      await open(phone, back)
      await button(phone, 'Merge').click()
      await phone.getByText(/^Done: 1 diary entry changed/).waitFor()
      const after = await look(phone)
      assert.deepEqual(after.images, here.images.filter((i) => !i.startsWith('open-')))
      assert(after.worn.find((w) => w.id === 'open').deleted)
    })
  }],
  ['separates some items of a larger group, and leaves the others together', async (box) => {
    const page = await start(box)
    await dress(page, 'Shoes', 'Shoes', 'Shoes', 'Shoes')
    await page.goto(`${url}#/duplicates`)
    const tiles = (n = 0) => page.locator('.alike').nth(n).locator('.tile')
    const groups = async (...sizes) => {
      const now = () => page.evaluate(() => [...document.querySelectorAll('.alike')].map((a) => a.querySelectorAll('.tile').length).join())
      await page.waitForFunction((want) => [...document.querySelectorAll('.alike')].map((a) => a.querySelectorAll('.tile').length).join() === want, sizes.join()).catch(async () => assert.equal(await now(), sizes.join()))
    }
    await groups(4)
    assert.equal(await button(page, 'Not duplicates').count(), 0)
    await button(page, 'Choose which are different').click()
    assert(await button(page, 'Separate').isDisabled())
    await tiles().nth(2).click()
    await tiles().nth(3).click()
    await tiles().nth(3).click() // a second tap takes it back
    await button(page, 'Separate 1 item').waitFor()
    await button(page, 'Cancel').click()
    await groups(4)
    // Two and two: neither pair is missed
    await button(page, 'Choose which are different').click()
    await tiles().nth(2).click()
    await tiles().nth(3).click()
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/separate.png` })
    await button(page, 'Separate 2 items').click()
    await groups(2, 2)
    await page.reload()
    await groups(2, 2)
    await button(page, 'Not duplicates').first().click()
    await groups(2)
    await button(page, 'Show 1 hidden group').click()
    await button(page, 'Move back to duplicates').click()
    await groups(4)
    // One is different, and then it no longer matters
    await button(page, 'Choose which are different').click()
    await tiles().nth(0).click()
    await button(page, 'Separate 1 item').click()
    await groups(3)
    await button(page, 'Choose which are different').click()
    await button(page, 'All are different').click()
    await page.getByText('No other duplicates found.').waitFor()
  }],
  ['takes along outfits with a great many items, in the wardrobe, the diary and a trip', async (box) => {
    const page = await start(box)
    await dress(page, 'Shoes', 'Shoes')
    await page.evaluate(async () => {
      const db = await new Promise((r) => (indexedDB.open('digital-wardrobe-test').onsuccess = (e) => r(e.target.result)))
      const t = db.transaction(['outfits', 'worn', 'trips'], 'readwrite')
      const items = Array.from({ length: 45 }, (_, i) => `i${i}`)
      t.objectStore('outfits').put({ id: 'o', name: 'Many', items, occasions: [], favourite: false, created: 1, updated: 1, deleted: null })
      t.objectStore('worn').put({ id: 'w', day: '2026-12-01', items, name: '', created: 1, updated: 1, deleted: null })
      t.objectStore('trips').put({ id: 't', name: 'Oslo', from: '2026-12-01', to: '2026-12-02', sky: 'cold', rain: false, acts: [], looks: [{ id: 'l', day: '2026-12-01', items, act: null }], packed: [], others: [], created: 1, updated: 1, deleted: null })
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    })
    const file = await save(page)
    await open(page, file)
    await button(page, 'Replace everything').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
    await button(page, 'Replace everything').waitFor({ state: 'detached' })
    const sizes = await page.evaluate(async () => {
      const db = await new Promise((r) => (indexedDB.open('digital-wardrobe-test').onsuccess = (e) => r(e.target.result)))
      const all = (s) => new Promise((r) => (db.transaction(s).objectStore(s).getAll().onsuccess = (e) => r(e.target.result)))
      const found = [(await all('outfits'))[0].items.length, (await all('worn'))[0].items.length, (await all('trips'))[0].looks[0].items.length]
      db.close()
      return found
    })
    assert.deepEqual(sizes, [45, 45, 45])
  }],
  ['takes along which items are not duplicates, and the newest word on that wins', async (box) => {
    const page = await start(box)
    await dress(page, 'Shoes', 'Shoes')
    const look = async () => {
      await page.goto(`${url}#/settings`)
      await page.getByRole('button', { name: /^Find duplicates/ }).click()
    }
    const get = async (file, how) => {
      await open(page, file)
      await button(page, how).click()
      if (how !== 'Merge') await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
      await button(page, how).waitFor({ state: 'detached' })
    }
    const before = await save(page)
    await look()
    await button(page, 'Not duplicates').click()
    await page.getByText('No other duplicates found.').waitFor()
    const marked = await save(page)
    await get(before, 'Replace everything')
    await look()
    await button(page, 'Not duplicates').waitFor()
    await get(marked, 'Merge')
    await look()
    await button(page, 'Show 1 hidden group').click()
    await button(page, 'Move back to duplicates').click()
    await button(page, 'Not duplicates').waitFor()
    await get(marked, 'Merge')
    await look()
    await button(page, 'Not duplicates').waitFor() // the older word does not come back
  }],
  ['merges: newest change wins, and deletions travel', async (box) => {
    const page = await start(box)
    await dress(page, 'Tops', 'Bottoms', 'Shoes')
    const before = await save(page)
    await home(page, 3)
    await rename(page, 'Top', 'Changed here')
    await page.getByRole('link', { name: 'Shoes', exact: true }).click()
    await button(page, 'Delete').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.getByText('2 items', { exact: true }).waitFor()
    const after = await save(page)
    await open(page, before) // older: must bring nothing back
    await button(page, 'Merge').click()
    await page.getByText('already here').waitFor()
    await home(page, 2)
    assert.deepEqual(await names(page), ['Bottoms', 'Changed here'])
    await open(page, before)
    await button(page, 'Replace everything').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
    await page.getByText(/^Done:/).waitFor()
    await home(page, 3)
    assert.deepEqual(await names(page), ['Bottoms', 'Shoes', 'Top'])
    await open(page, after) // newer: renames one, deletes one
    await button(page, 'Merge').click()
    await page.getByText('Done: 1 item updated, 1 item removed.').waitFor()
    await home(page, 2)
    assert.deepEqual(await names(page), ['Bottoms', 'Changed here'])
    const left = await page.evaluate(async () => {
      const open = indexedDB.open('digital-wardrobe-test')
      const db = await new Promise((r) => (open.onsuccess = () => r(open.result)))
      const q = db.transaction('images').objectStore('images').count()
      return new Promise((r) => (q.onsuccess = () => r(q.result)))
    })
    assert.equal(left, 6, 'those of two items, and of the deleted one as long as it can be restored')
  }],
  ['adds and removes sample items, and keeps them out of backups and away from own items', async (box) => {
    const page = await start(box)
    await dress(page, 'Tops', 'Shoes')
    await rename(page, 'Top', 'My Own Shirt')
    const stored = () =>
      page.evaluate(async () => {
        const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
        const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
        const all = (store) => new Promise((r) => (db.transaction(store).objectStore(store).getAll().onsuccess = (e) => r(e.target.result)))
        const [garments, images, outfits, tags, worn] = await Promise.all(['garments', 'images', 'outfits', 'tags', 'worn'].map(all))
        db.close()
        return { garments, images: images.length, outfits, tags: tags.length, worn: worn.map((w) => [w.id, w.items]) }
      })
    const before = await stored()
    await page.goto(`${url}#/settings/samples`)
    await button(page, 'Add sample items').click()
    await page.getByRole('button', { name: 'Remove sample items (204)' }).waitFor({ timeout: 40_000 })
    await home(page, 206)
    assert.deepEqual((await page.locator('.grid .name').allTextContents()).slice(0, 2).sort(), ['My Own Shirt', 'Shoes'], 'own items stay on top')
    // With only some of them here, as from an earlier version, the rest can be added. What was changed or deleted stays so.
    const change = (work) =>
      page.evaluate(async (work) => {
        const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
        const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
        const t = db.transaction('garments', 'readwrite').objectStore('garments')
        for (const [id, part] of work) {
          if (!part) t.delete(id)
          else t.get(id).onsuccess = (e) => t.put({ ...e.target.result, ...part })
        }
        await new Promise((r) => (t.transaction.oncomplete = r))
        db.close()
      }, work)
    await change([...Array.from({ length: 12 }, (_, i) => [`sample-17-${String(i + 1).padStart(2, '0')}`, null]), ['sample-01-01', { name: 'Changed Tee' }], ['sample-01-02', { deleted: 5, pictures: [] }]])
    await page.goto(`${url}#/settings/samples`)
    await page.reload()
    await page.getByRole('button', { name: 'Remove sample items (191)' }).waitFor()
    await button(page, 'Add 12 new samples').click()
    await page.getByRole('button', { name: 'Remove sample items (203)' }).waitFor()
    assert.equal(await page.getByRole('button', { name: /new sample/ }).count(), 0, 'one the owner deleted is not offered again')
    assert((await stored()).garments.some((g) => g.name === 'Changed Tee'))
    await home(page, 205)
    await button(page, 'Search').click()
    await page.getByRole('searchbox').fill('batik')
    await page.getByText('2 items', { exact: true }).waitFor()
    await page.getByRole('searchbox').fill('')

    // One outfit made only of samples, and one with an own item
    const own = before.garments.find((g) => g.name === 'My Own Shirt').id
    await page.goto(`${url}#/today`)
    await page.locator('.today-look .board').waitFor()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('button', { name: 'Saved', exact: true }).waitFor()
    await page.goto(`${url}#/outfits`)
    await page.locator('.outfit-card').waitFor()
    await page.evaluate(async (own) => {
      const { name } = (await indexedDB.databases()).find((d) => /wardrobe/i.test(d.name))
      const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)))
      const t = db.transaction(['outfits', 'worn'], 'readwrite')
      for (const [id, items] of [['w-mixed', [own, 'sample-09-06']], ['w-samples', ['sample-01-01']]]) t.objectStore('worn').put({ id, day: '2026-11-02', items, name: '', created: 5, updated: 5, deleted: null })
      t.objectStore('outfits').put({ id: 'mixed', name: 'Mixed', items: [own, 'sample-09-06', 'sample-12-07'], occasions: [], favourite: false, created: 5, updated: 5, deleted: null })
      t.objectStore('outfits').put({ id: 'samples-only', name: 'Samples', items: ['sample-01-01', 'sample-09-06'], occasions: [], favourite: false, created: 5, updated: 5, deleted: null })
      await new Promise((r) => (t.oncomplete = r))
      db.close()
    }, own)
    const kept = JSON.parse(python("import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.read('data.json').decode() if not any('sample' in n for n in z.namelist()) else '{}')", await save(page)))
    assert.equal(kept.garments.length, 2, 'backups leave samples out')
    assert.deepEqual(kept.outfits.find((o) => o.id === 'mixed').items, [own])
    assert.deepEqual(kept.worn.map((w) => [w.id, w.items]), [['w-mixed', [own]]])
    assert(!kept.outfits.some((o) => o.id === 'samples-only') && !JSON.stringify(kept).includes('sample-'))

    await page.goto(`${url}#/settings/samples`)
    await page.getByRole('button', { name: 'Remove sample items (203)' }).click()
    await page.getByRole('alertdialog').getByText('made only of samples will go too').waitFor()
    await button(page.getByRole('alertdialog'), 'Remove').click()
    await button(page, 'Add sample items').waitFor()
    const after = await stored()
    assert.deepEqual(after.garments, before.garments, 'own items are exactly as they were')
    assert.equal(after.images, before.images)
    assert.equal(after.tags, before.tags)
    // The idea that was added is made by chance. It stays if it had an own item in it, with only that.
    const mine = before.garments.map((g) => g.id)
    assert.deepEqual(after.outfits.find((o) => o.id === 'mixed').items, [own])
    assert(after.outfits.every((o) => o.id !== 'samples-only' && o.items.length && o.items.every((id) => mine.includes(id))))
    assert.deepEqual(after.worn, [['w-mixed', [own]]])
  }],
  ['refuses bad files, and changes nothing', async (box) => {
    const page = await start(box)
    await dress(page, 'Tops', 'Shoes')
    const good = readFileSync(await save(page))
    const put = (name, bytes) => (writeFileSync(join(folder, name), bytes), join(folder, name))
    const flipped = Buffer.from(good)
    flipped[Math.floor(good.length / 2)] ^= 255
    const remake = (name, change) => {
      const path = join(folder, name)
      python(`import sys,zipfile,json
a=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w')
files={n:a.read(n) for n in a.namelist()}
m=json.loads(files['manifest.json']);d=json.loads(files['data.json'])
${change}
files['manifest.json']=json.dumps(m);files['data.json']=json.dumps(d)
[b.writestr(n,c) for n,c in files.items()];b.close()`, put('good.zip', good), path)
      return path
    }
    for (const [file, why] of [
      [put('photo.zip', Buffer.from('just some text')), 'This is not a wardrobe backup'],
      [put('cut.zip', good.subarray(0, good.length - 3000)), 'This is not a wardrobe backup'],
      [put('flipped.zip', flipped), 'damaged or incomplete'],
      ...["'day':'2026-02-30'", "'day':'2026-02-03','items':['../x']", "'day':'2026-02-03','items':'x'"].map((bad, i) => [remake(`diary${i}.zip`, `d['worn']=[{'id':'w1','items':['a'],'name':'','created':1,'updated':1,'deleted':None,${bad}}]`), 'damaged']),
      [remake('dayphoto.zip', `d['worn']=[{'id':'w1','day':'2026-02-03','items':['a'],'name':'','created':1,'updated':1,'deleted':None,'photo':{'full':'../x','thumb':'y'}}]`), 'damaged'],
      [remake('daylost.zip', `d['worn']=[{'id':'w1','day':'2026-02-03','items':['a'],'name':'','created':1,'updated':1,'deleted':None,'photo':{'full':'x','thumb':'y'}}]`), 'damaged'],
      [remake('newer.zip', "m['format']=99"), 'newer version of the app'],
      [remake('other.zip', "m['app']='x'"), 'This is not a wardrobe backup'],
      [remake('lost.zip', "del files[[n for n in files if n.startswith('images/')][0]]"), 'damaged or incomplete'],
      [remake('strange.zip', "d['garments'][0]['id']='../../x'"), 'damaged or incomplete'],
    ]) {
      await open(page, file)
      await page.getByText(why).waitFor()
    }
    await home(page, 2)
    assert.deepEqual(await names(page), ['Shoes', 'Top'])
  }],
  ['keeps the profile: the newer one wins, and backups from before leave it alone', async (box) => {
    const page = await start(box)
    await dress(page, 'Tops', 'Shoes')
    const before = await save(page)
    const old = join(folder, 'no-profile.zip')
    python(`import sys,zipfile,json
a=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w')
for n in a.namelist():
  c=a.read(n)
  if n=='data.json': d=json.loads(c);assert d.pop('profile') is None;c=json.dumps(d)
  if n=='manifest.json': m=json.loads(c);m['format']=11;c=json.dumps(m)
  b.writestr(n,c)
b.close()`, before, old)
    const say = async (...what) => {
      await page.goto(`${url}#/profile`)
      for (const w of what) await button(page, w).click()
      await page.waitForTimeout(150)
    }
    const says = async (text) => {
      await page.goto(`${url}#/settings`)
      await page.locator('.profile-card').getByText(text, { exact: true }).waitFor()
    }
    await say('Hot all year', 'Classic')
    await page.getByLabel('Name').fill('Kim')
    const first = await save(page)
    await say('Mild')
    await says('Mild · Classic')
    const put = async (file, how) => {
      await open(page, file)
      await button(page, how).click()
      if (how !== 'Merge') await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
    }
    await put(first, 'Merge')
    await page.getByText('already here').waitFor()
    await says('Mild · Classic')
    await put(old, 'Replace everything')
    await page.getByText('already here').waitFor()
    await says('Mild · Classic')
    await put(first, 'Replace everything')
    await page.getByText('Done: your profile changed.').waitFor()
    await says('Hot all year · Classic')
    await put(before, 'Replace everything')
    await says('Your climate, style and colours, for ideas that suit you better')
    await put(first, 'Merge')
    await says('Hot all year · Classic')
    await page.locator('.profile-card b').getByText('Kim').waitFor()
  }],
  ['takes the wishlist along, apart from the items', async (box) => {
    const page = await start(box)
    await dress(page, 'Tops', 'Shoes', 'Bottoms')
    const change = (work) =>
      page.evaluate(async (work) => {
        const db = await new Promise((r) => (indexedDB.open('digital-wardrobe-test').onsuccess = (e) => r(e.target.result)))
        const t = db.transaction('garments', 'readwrite')
        const s = t.objectStore('garments')
        const all = await new Promise((r) => (s.getAll().onsuccess = (e) => r(e.target.result)))
        for (const g of all) if (work[g.category]) s.put({ ...g, ...work[g.category], pictures: [{ ...g.pictures[0], only: 'Beige Overcoat' }], updated: Date.now() })
        await new Promise((r) => (t.oncomplete = r))
        db.close()
      }, work)
    await change({ shoes: { wish: 'kept' }, bottoms: { wish: 'kept' } })
    await page.goto(`${url}#/`)
    await page.reload()
    await page.getByText('1 item', { exact: true }).waitFor()
    const file = await save(page)
    const data = JSON.parse(python("import sys,zipfile;print(zipfile.ZipFile(sys.argv[1]).read('data.json').decode())", file))
    assert.deepEqual(data.garments.map((g) => [g.category, g.wish]).sort(), [['bottoms', 'kept'], ['shoes', 'kept'], ['tops', undefined]].sort())
    await change({ shoes: { wish: undefined } })
    await open(page, file)
    await page.getByText('1 item, backed up').waitFor().catch(() => page.locator('.working b').getByText('1 item', { exact: true }).waitFor())
    await button(page, 'Replace everything').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
    await page.getByText('Done: 1 item removed, 1 item on your wishlist changed.').waitFor()
    const only = await page.evaluate(async () => {
      const db = await new Promise((r) => (indexedDB.open('digital-wardrobe-test').onsuccess = (e) => r(e.target.result)))
      return new Promise((r) => (db.transaction('garments').objectStore('garments').getAll().onsuccess = (e) => r(e.target.result.map((g) => g.pictures[0]?.only))))
    })
    assert.equal(only.filter((o) => o === 'Beige Overcoat').length, 2, 'which thing in a photo is meant is not forgotten')
    await page.goto(`${url}#/wishlist`)
    await page.locator('.wishes li').nth(1).waitFor()
    await page.locator('.wishes button').first().click()
    await button(page, 'I bought it').waitFor()
    await home(page, 1)
    assert.deepEqual(await names(page), ['Top'])
  }],
  ['still opens backups made before an item could have several photos', async (box) => {
    const page = await start(box)
    await dress(page, 'Tops', 'Shoes')
    const now = await save(page)
    const old = join(folder, 'old.zip')
    python(`import sys,zipfile,json
a=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w')
for n in a.namelist():
  c=a.read(n)
  if n=='manifest.json': m=json.loads(c);m['format']=1;c=json.dumps(m)
  if n=='data.json':
    d=json.loads(c);d.pop('tags');d.pop('outfits')
    for g in d['garments']:
      g.pop('tags');g.pop('type');g.pop('condition');p=g.pop('pictures')[0];g['original']={'full':p['full'],'thumb':p['thumb']};g['flatlay']=None;g['pending']=None;g['archived']=True;g.pop('favourite')
    c=json.dumps(d)
  b.writestr(n,c)
b.close()`, now, old)
    await open(page, old)
    await button(page, 'Replace everything').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click()
    await page.getByText('already here').waitFor()
    await home(page, 2)
    await page.getByRole('link', { name: 'Top', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('.gallery-shot img')?.naturalWidth)
  }],
  ['saves where the owner chooses, and reminds when a backup is due', async (box) => {
    box.prepare = (c) =>
      c.addInitScript(() => {
        window.showSaveFilePicker = async ({ suggestedName }) => {
          const parts = []
          window.saved = { name: suggestedName, parts }
          return { createWritable: async () => ({ write: async (b) => parts.push(b), close: async () => {} }), getFile: async () => new File(parts, suggestedName) }
        }
      })
    const page = await box.restart()
    await page.goto(`${url}#/`)
    await add(page, 10)
    await page.getByText('9 more').waitFor()
    await page.goto(`${url}#/`)
    await page.getByText('Your wardrobe has no backup yet.').click()
    await button(page, 'Export backup').click()
    await page.getByText('Backup saved.').waitFor()
    assert.match(await page.evaluate(() => window.saved.name), /^wardrobe-test-\d{4}-\d\d-\d\d-\d{4}\.zip$/)
    await page.goto(`${url}#/`)
    await page.getByText('10 items', { exact: true }).waitFor()
    assert.equal(await page.getByText('no backup yet').count(), 0)
  }],
]
await Promise.all(checks.map((c) => check(...c)))
finish()
