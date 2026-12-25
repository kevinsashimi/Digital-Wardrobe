# Digital Wardrobe: version 1 plan

Status: agreed direction. No app code has been written.

## Goal

Help one person (the owner) decide what to wear. Clothes are photographed,
turned into clean online-store style flat-lay images, organised by type, and
combined into a small number of outfit suggestions.

The app is for personal use and should be as standalone as possible, while being
quick to update during development.

## Decisions

| Topic | Decision |
|---|---|
| Form | Installable web app first. Android app (APK) later, from the same code |
| Devices | Android phone is the main device. The same link also works on the iPad |
| Storage | On the device only. No account, no cloud database |
| Server | None. No Cloudflare, Tailscale or PC |
| Offline | Everything except installing, updating, flat-lays and automatic tags |
| Backup | Export to, and import from, a single file |
| Occasions | Casual, work, smart, sport |

Why web first: an APK must be downloaded and reinstalled for every update. The
web app is installed once and then updates itself, which suits frequent testing.

## Architecture

```
PHONE (iPad works the same way, with its own wardrobe)
  Screens        Today, Wardrobe, Add, Garment, Outfits, Settings
  App logic      outfit rules, backup, flat-lay queue
  Storage        photos, flat-lays, tags, outfits, wear history
      |                                   |
      | install and updates               | photo out, flat-lay and tags back
      v                                   v
  GitHub Pages                        Google Gemini (optional, from step 4)
  delivers the app only,              uses the owner's own key
  never receives clothes
```

| Part | Choice |
|---|---|
| App | React, TypeScript, Vite |
| Offline support | vite-plugin-pwa |
| Device storage | IndexedDB, using Dexie |
| Hosting | GitHub Pages, published by GitHub Actions |
| APK, later | Capacitor, which wraps the same screens in an Android app |

## Test version and real version

| | Test | Real |
|---|---|---|
| Folder on the site | `/test/` | `/app/` |
| Published from | the development branch | `main` |
| Wardrobe | its own, safe to break | the owner's clothes |

- They have separate icons, names and databases.
- They sit in sibling folders, so neither one's offline files cover the other.
- When a new version is available, the app shows an **Update** button.
- Updates must never lose data. Every change to the stored format converts the
  existing wardrobe, and is tried in the test version first.

## Creating a flat-lay

**Manual, no key.** The app shares the photo and a ready-made prompt. The owner
runs it in ChatGPT, then brings the picture back. On Android it can be shared
straight into the installed app. The iPad uses the photo picker.

**Automatic, from step 4.** The app sends the photo straight to Google Gemini
using the owner's key, and also gets suggested tags. Reported price is about
$0.07 per image, or $7 per 100 garments.

- Gemini is used here because it accepts requests from a web page. This was
  checked in December 2026, but no image has been generated that way yet.
- OpenAI is reported to block requests from web pages, so automatic flat-lays
  through OpenAI wait for the APK.
- The manual route stays as a fallback.

### How a garment is added

1. Pick or take a photo. The app shrinks it (longest side about 1600 px) and
   saves it.
2. The garment appears at once with its original photo, and can be used.
3. The category is chosen by hand, or suggested from step 4.
4. The flat-lay is made manually or automatically.
5. The owner compares it with the original and accepts or rejects it. The
   original is always kept.

AI pictures are redrawn, not retouched, so logos, patterns and colours can
change. That is why step 5 is not optional.

### Automatic queue

- Garments wait while offline, and are processed one at a time while the app is
  open and online.
- Phones pause web apps in the background. An interrupted garment goes back in
  the queue, and the app asks before retrying because the first attempt may
  already have been charged.

## Screens

1. **Today**: choose occasion and weather, then see up to 3 outfits. Swap one
   item, save the outfit, or tap "Wear this".
2. **Wardrobe**: grid of garments with filters for category, colour and occasion.
3. **Add**: take a photo or select several from the gallery.
4. **Garment**: original and flat-lay side by side. Accept, retry, import a
   picture, edit tags, archive or delete.
5. **Outfits**: saved outfits and what was worn when.
6. **Settings**: backup, restore, AI key, storage used, app version.

## Data

| Record | Main fields |
|---|---|
| Garment | id, name, category, colours, pattern, warmth (1-3), occasions, rain-friendly, original image, flat-lay image, flat-lay status, archived, created, updated, deleted |
| Outfit | id, name, garment ids, occasion, created, updated, deleted |
| Wear log | id, date, garment ids, outfit id if saved |
| Settings | preferences, last backup date |

Categories: Tops, Bottoms, One-pieces, Outerwear, Shoes, Accessories.

Flat-lay status: none, queued, processing, needs review, accepted, failed.

## Outfit picker

Rules on the device, with no AI, so it is instant, free and works offline.

1. **Build**: top + bottom, or a one-piece. Add outerwear when cold or rainy,
   and shoes when the wardrobe has any.
2. **Filter**: remove garments that do not suit the occasion or weather.
3. **Score**: prefer colours that go together, avoid clashing patterns, lower
   recently worn items, raise neglected ones.
4. **Show**: up to 3 clearly different outfits. If no outfit fits, say which
   type of garment is missing.

Weather is a tap in version 1 (hot, mild, cold, plus rain).

## Backup

One `.zip` file containing a format version, the data, and all images.

- **Export** lets the owner choose where to save it.
- **Import** checks the whole file before changing anything, then offers:
  - **Merge**: combine by id. The most recently updated copy wins, and items
    deleted on one device are removed on the other.
  - **Replace**: swap everything, after offering to export the current wardrobe.
- The AI key is never included.
- The app shows a reminder after 10 new garments or 30 days without a backup.
- Expected size: roughly 1 MB per garment (an estimate, to be measured).

The same file moves clothes between the phone and iPad, and later from the web
app into the APK.

Browser storage is less protected than an Android app's. The app will ask the
browser for persistent storage, but backups are the real safety net. A backup
kept only on the phone is lost with the phone, so copy one elsewhere sometimes.

## Safety rules

- **This repository and the website are public.** Never commit an AI key or
  personal clothing photos. Visitors to the site see an empty app.
- The AI key is typed into Settings and stays on that device. Set a spending cap
  on it.
- Other sites published under the same GitHub Pages address can read this app's
  storage. Only publish trusted projects there.
- Keep the web address once real clothes are added. The data is tied to it, so
  moving means exporting and importing.

## Build order

| Step | What is delivered | Done when |
|---|---|---|
| 0. Photo test | 5 garments tried in ChatGPT, no code | At least 4 of 5 look like the real garment |
| 1. Wardrobe | Test and real versions published. Add, browse, filter, edit, manual flat-lay import, phone and tablet layouts | Installed once on the phone, updates without reinstalling, and works in airplane mode |
| 2. Backup | Export and import | The phone's wardrobe opens on the iPad with nothing missing |
| 3. Outfit picker | Today screen, saved outfits, wear log | It gives sensible outfits from the real wardrobe |
| 4. Automation | Gemini flat-lays and tags, queue | A new garment is finished without leaving the app |
| 5. APK (optional) | Android app from the same code | A backup from the web app opens in it with nothing missing |

If step 0 fails, try another image model, then background-removed photos. The
rest of the plan does not change.

Until step 2 is done, use the app only with clothes that are easy to add again.

### When to move to the APK

Once updates are rare, and if any of these matter: stronger storage protection,
automatic flat-lays through OpenAI, or not relying on a website.

Check Google's install rules at that point. Unverified apps already face extra
steps in Singapore, Indonesia, Thailand and Brazil. A free limited distribution
account covers up to 50 authorised devices.

## What the owner needs to do

1. Run the photo test.
2. Before step 1 can be installed: turn on GitHub Pages in the repository
   settings (Settings, Pages, Source: GitHub Actions).
3. Before step 4, if wanted: create a Gemini key with a spending cap.

## Not in version 1

Automatic sync between devices, accounts, sharing features, virtual try-on,
shopping links, live weather forecast, laundry tracking, calendar, packing
lists, and AI models on the phone.
