// Redraws the app icons in public/icons. Needs Playwright: NODE_PATH=$(npm root -g) node tests/make_icons.mjs
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch()
const page = await browser.newPage()
for (const [name, bg, stitch] of [['real', '#23457c', '#ffa25e'], ['test', '#b8490c', '#ffffff']])
  for (const [kind, size, scale] of [['192', 192, 1], ['512', 512, 1], ['180', 180, 1], ['maskable', 512, 0.78]]) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<body style="margin:0"><svg width="${size}" height="${size}" viewBox="0 0 100 100" style="display:block">
      <rect width="100" height="100" fill="${bg}"/><g transform="translate(50 50) scale(${scale}) translate(-50 -50)">
      <path d="M50 35v-6c0-3 6-3 6-8a6 6 0 0 0-12 0" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M42 34 22 45l7 16 7-3v24h28V58l7 3 7-16-20-11c-3 7-13 7-16 0Z" fill="#fff"/>
      <path d="M40.500 77h19" stroke="${name === 'test' ? bg : stitch}" stroke-width="2.600" stroke-dasharray="3.400 2.200"/></g></svg>`)
    await page.screenshot({ path: `public/icons/${name}-${kind}.png` })
  }
await browser.close()
