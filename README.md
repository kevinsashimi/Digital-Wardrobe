# Digital Wardrobe

A personal wardrobe app for a phone or tablet. Clothes are photographed,
sorted, and shown like an online store. Everything is stored on the device, and
the app works offline.

- **Test version:** https://kevinsashimi.github.io/Digital-Wardrobe/test/
- **Real version:** https://kevinsashimi.github.io/Digital-Wardrobe/app/
  (published once the app is merged into `main`)

The plan, the build order and the reasons behind them are in
[docs/PLAN.md](docs/PLAN.md).

This repository is public. Never commit clothing photos, backups or AI keys.

## Working on it

```bash
npm install
npm run dev      # run it locally
npm run build    # check types and build
NODE_PATH=$(npm root -g) npm run check   # use the app in a real browser (needs Playwright)
NODE_PATH=$(npm root -g) npm run check:storage   # storage that fails, stalls or closes
```

| Where | What |
|---|---|
| `src/model.ts` | What a garment is, and the lists of categories, colours and so on |
| `src/db.ts` | Everything that reads or changes stored clothes |
| `src/sw.ts` | Offline use, and pictures shared in from other apps |
| `src/*.tsx` | The screens |
| `.github/workflows/publish.yml` | Publishes both versions on every push |
