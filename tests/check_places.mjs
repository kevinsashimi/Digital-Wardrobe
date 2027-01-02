// Buttons that stay at the bottom have to be in full view, in the middle and clear of the tabs, on every size of screen.
import { createRequire } from 'node:module'
import { url, png, finish, createAll } from './lib.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const b = await chromium.launch()
await Promise.all([['f-phone', 390, 844, true], ['f-pad', 820, 1180, true], ['f-desk', 1440, 900, false], ['f-flat', 844, 390, true]].map(async ([n, width, height, touch]) => {
  const c = await b.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block', ...(touch ? { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36' } : {}) }); const p = await c.newPage(); p.setDefaultTimeout(9000)
  const snap = async (k) => { await p.waitForTimeout(350); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}-${k}.png` })
    const bad = await p.evaluate(() => { const nav = document.querySelector('.nav')?.getBoundingClientRect(); return [...document.querySelectorAll('.btn.main, .btn.stop, .match-foot .btn, .btn.page-add')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').flatMap((e) => { const r = e.getBoundingClientRect(); const fixed = (() => { for (let x = e; x; x = x.parentElement) if (getComputedStyle(x).position === 'fixed') return true })(); const row = e.closest('.match-foot') && !e.closest('.pair-foot') && Math.abs((r.left + r.right) / 2 - innerWidth / 2) > 8; const hit = nav && r.left < nav.right && r.right > nav.left && r.top < nav.bottom && r.bottom > nav.top; return !fixed && e.closest('main') === null && !e.closest('dialog') ? [`${e.innerText.trim()} is not at the bottom`] : fixed && (row || r.left < 8 || r.right > innerWidth - 8 + 1 || r.bottom > innerHeight - 6 || hit) ? [`${e.innerText.trim()} ${[r.left, r.right, r.top, r.bottom].map(Math.round)}`] : [] }) })
    const tall = await p.locator('.chips button').evaluateAll((all) => all.filter((e) => e.offsetHeight > 80).map((e) => e.innerText))
    if (tall.length) bad.push(`squeezed: ${tall}`)
    if (bad.length) throw new Error(`${k}: ${bad.join(' | ')}`) }
  await p.goto(`${url}#/`); await p.getByText('Start with a few clothes').waitFor(); await snap('1empty')
  const pick = async (count) => { const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Add photos' }).click()]); await ch.setFiles(Array.from({ length: count }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: png }))) }
  await pick(3); await p.getByRole('button', { name: /^Create \d+ items?$/ }).waitFor(); await snap('2match'); await createAll(p)
  await p.getByText('What is this?').waitFor(); await p.getByRole('button', { name: 'Tops', exact: true }).click(); await snap('3sort')
  await p.goto(`${url}#/trip/new`); await p.getByLabel('Name of your trip').waitFor(); await snap('4trip')
  await p.goto(`${url}#/settings/samples`); await p.getByRole('button', { name: 'Add sample items' }).click(); await p.getByRole('button', { name: /^Remove sample items/ }).waitFor({ timeout: 25000 })
  await p.goto(`${url}#/`); await p.getByRole('button', { name: 'Select', exact: true }).click(); await p.locator('.grid button, .grid a').first().click(); await snap('5select')
  await p.goto(`${url}#/create`); await p.getByRole('button', { name: 'Another' }).click(); await p.locator('.make-look .spot').first().waitFor(); await snap('6create')
  await p.goto(`${url}#/diary`); await p.getByRole('button', { name: /^Choose what you wear/ }).first().click(); await p.waitForTimeout(400); await snap('7choose')
  await p.goto(`${url}#/trips`); await snap('8trips'); await p.goto(`${url}#/settings`); await p.locator('.settings .rows').first().waitFor(); await snap('9settings')
  console.log(`OK    buttons at the bottom, ${n}`)
}).map((x) => x.catch((e) => (console.log('FAIL ', e.message), (process.exitCode = 1)))))
await b.close(); finish()
