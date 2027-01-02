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
npm run check:match      # outfits, events and search, without a browser
NODE_PATH=$(npm root -g) npm run check:storage   # storage that fails, stalls or closes
NODE_PATH=$(npm root -g) npm run check:ai        # automatic details and flat-lays, with stand-ins for OpenAI and Hermes
NODE_PATH=$(npm root -g) npm run check:backup    # moving, merging and refusing backup files
NODE_PATH=$(npm root -g) npm run check:deleting  # choosing several, deleting, restoring, and what the diary keeps
NODE_PATH=$(npm root -g) npm run check:update    # one tap leads to the newest version
npm run check:helper     # the PC helper on its own
```

| Where | What |
|---|---|
| `src/model.ts` | What a garment is, and the lists of categories, colours and so on |
| `src/db.ts` | Everything that reads or changes stored clothes |
| `src/backup.ts`, `src/zip.ts` | The backup file, and restoring it |
| `src/openai.ts` | The requests to OpenAI, and the models used |
| `src/pc.ts` | Talks to the helper on the PC |
| `pc-helper/` | The helper that passes photos to Hermes, and its Windows setup. See [docs/PC_HELPER.md](docs/PC_HELPER.md) |
| `shared/prompts.json` | What the AI is asked, used by the app and the helper |
| `src/match.ts`, `src/events.ts` | Which clothes go together, and suit an event and the weather |
| `src/wish.ts`, `src/dressing.ts` | Asking the AI for outfits, and checking its answer |
| `src/samples.ts`, `samples/` | Invented clothes for the test app, added and removed in Settings, and the script that made them |
| `src/duplicates.ts`, `src/alike.ts` | Finds items that may be in the wardrobe twice, and says what matches |
| `src/misfiled.ts` | Notices a name that does not fit the category |
| `src/worn.ts`, `src/chosenday.ts` | What was worn when, and what follows from it for suggestions |
| `src/taste.ts`, `src/Profile.tsx` | The owner's profile, and what suits them |
| `src/buying.ts`, `src/Check.tsx`, `src/Wishlist.tsx` | Whether something new would earn its place, and the wishlist |
| `src/Finding.tsx` | Choosing items or outfits from a grid with a search |
| `src/trips.ts`, `src/Trips.tsx` | Planning what to wear and to pack for a trip |
| `src/labels.ts` | The occasions of outfits |
| `src/matching.ts`, `src/pairs.ts`, `src/taken.ts` | Finds out which of many new photos show the same item |
| `src/search.ts` | Finds items and outfits by any words |
| `src/queue.ts` | Does the waiting AI work: several items at once with the PC, one at a time with a key |
| `src/sw.ts` | Offline use, and pictures shared in from other apps |
| `src/*.tsx` | The screens |
| `.github/workflows/publish.yml` | Publishes both versions on every push |
