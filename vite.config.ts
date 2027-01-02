import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { existsSync, readFileSync } from 'node:fs'

// Two copies of the app are published side by side, each with its own icon, name and wardrobe.
// They live in sibling folders so neither one's offline files cover the other.
const real = process.env.VITE_CHANNEL === 'real'
const base = `/Digital-Wardrobe/${real ? 'app' : 'test'}/`
const icon = real ? 'real' : 'test'

export default defineConfig({
  base,
  define: {
    __CHANNEL__: JSON.stringify(real ? 'real' : 'test'),
    __VERSION__: JSON.stringify(process.env.VITE_VERSION ?? 'local'),
  },
  plugins: [
    react(),
    {
      name: 'channel-html',
      transformIndexHtml: (html) =>
        html.replaceAll('%ICON%', icon).replaceAll('%NAME%', real ? 'Wardrobe' : 'Wardrobe Test'),
    },
    {
      // Invented clothes to try things out with. Only the test app has them, and downloads them when asked.
      name: 'samples',
      generateBundle() {
        const file = 'samples/sample-wardrobe.zip'
        if (!real && existsSync(file)) this.emitFile({ type: 'asset', fileName: 'sample-wardrobe.zip', source: readFileSync(file) })
      },
    },
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: { globPatterns: ['**/*.{js,css,html,woff2}', `icons/${icon}-*.png`] },
      manifest: {
        id: base,
        name: real ? 'Digital Wardrobe' : 'Digital Wardrobe Test',
        short_name: real ? 'Wardrobe' : 'Wardrobe Test',
        description: 'Your clothes, organised and stored on this device.',
        start_url: base,
        scope: base,
        display: 'standalone',
        // Android paints the strip below the app with one of these, by day and by night. The page cannot change it, so
        // it is the dark of the night. The bar at the top follows the page (see appearance.ts).
        background_color: '#170d1c',
        theme_color: '#170d1c',
        icons: [
          { src: `icons/${icon}-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `icons/${icon}-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `icons/${icon}-maskable.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Android: lets a picture be shared from ChatGPT or the gallery straight into the app.
        share_target: {
          action: `${base}share`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'photos', accept: ['image/*'] }] },
        },
      },
    }),
  ],
})
