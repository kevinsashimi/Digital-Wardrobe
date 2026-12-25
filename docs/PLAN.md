# Digital Wardrobe: version 1 plan

Status: draft for discussion. No app code has been written.

## Goal

Help one person (the owner) decide what to wear. Clothes are photographed,
turned into clean online-store style flat-lay images, organised by type, and
combined into a small number of outfit suggestions.

Version 1 is for personal use. Sharing with other people comes later, and
nothing here should block it.

## Decisions so far

| Topic | Decision |
|---|---|
| Platform | Installable web app |
| Devices | Android phone is the main device. iPad is second |
| Occasions | Casual, work, smart, sport |
| Offline | Everything works offline except creating flat-lays and automatic tags |
| Storage | On the device only. No account, no cloud database |
| Flat-lay | Created once per garment, then stored permanently |
| Image AI | Start with OpenAI. The model name is a server setting, so it can be changed |
| Backup | Export to, and import from, a single file |

## Two devices, no automatic sync

Each device keeps its own copy of the wardrobe. The phone is the main one:
add and edit clothes there. To see them on the iPad, export a backup on the
phone and import it on the iPad with Merge.

Automatic sync would need an account and cloud storage, so it is left out of
version 1. Records carry the ids, dates and deletion marks that sync would need,
so it can be added later.

## Two ways to create a flat-lay

**Manual, no API key.** The app shares the photo and a ready-made prompt. The
owner runs it in ChatGPT under their normal plan, saves the picture, and imports
it into the garment. No extra cost, but several taps per garment. On Android,
the installed app can also appear in the share menu, so the picture can be
shared straight into it. The iPad uses the normal photo picker.

**Automatic, needs an API key.** The app sends the photo to a small server
function, which calls OpenAI and returns the flat-lay. Usage is billed to the
API account. Rough cost: $0.05 per image, or about $5 per 100 garments.

The manual route is built first, so the app is useful before any key exists.
It stays afterwards as a fallback.

A ChatGPT plan cannot power the automatic route. OpenAI's official way to use a
plan in other apps lists image generation as unsupported (checked December 2026).

## Screens

1. **Today**: choose occasion and weather, then see up to 3 outfits. Swap one
   item, save the outfit, or tap "Wear this".
2. **Wardrobe**: grid of garments with filters for category, colour and occasion.
3. **Add**: take a photo or select several from the gallery.
4. **Garment**: original and flat-lay side by side. Accept, retry, import a
   picture, edit tags, archive or delete.
5. **Outfits**: saved outfits and what was worn when.
6. **Settings**: backup, restore, passcode for automatic flat-lays, storage used.

## How a garment is added

1. Pick a photo. The app shrinks it (longest side about 1600 px) and saves it.
2. The garment appears at once, showing the original photo, and can be used.
3. A category is chosen by hand, or suggested by the AI in the automatic route.
4. The flat-lay is created manually or automatically.
5. The owner compares it with the original and accepts or rejects it. The
   original is always kept.

AI pictures are redrawn, not retouched, so logos, patterns and colours can
change. That is why step 5 is not optional.

### Automatic queue

- Garments wait in a queue while offline, and are processed one at a time while
  the app is open and online.
- Phones pause web apps in the background. An interrupted garment goes back in
  the queue, and the app asks before retrying because the first attempt may
  already have been charged.
- If interruptions are common in practice, look at OpenAI's background mode. Do
  not build for it in advance.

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

- **Export** uses the phone's share or save screen, so it can go to Files,
  iCloud Drive or Google Drive.
- **Import** checks the whole file before changing anything, then offers:
  - **Merge**: combine by id. The most recently updated copy wins, and items
    deleted on one device are removed on the other.
  - **Replace**: swap everything, after offering to export the current wardrobe.
- Passcodes and keys are never included.
- The app shows a reminder after 10 new garments or 30 days without a backup.
- Expected size: roughly 1 MB per garment (an estimate, to be measured).

Browser storage is less protected than a native app's. The app will ask the
browser for persistent storage, but backups are the real safety net.

## Architecture

```
Phone: web app                             Server: one small function
  screens, outfit rules, backup              checks the passcode
  database + images on the device   --->     adds the OpenAI key
                                    <---     returns flat-lay and tags
                                             stores nothing
```

| Part | Choice |
|---|---|
| App | React, TypeScript, Vite |
| Offline support | vite-plugin-pwa |
| Device storage | IndexedDB, using Dexie |
| Hosting and server function | Cloudflare (static site plus one function) |

A server function is needed because a key inside a web page can be read by
others, and browser calls to OpenAI are reported to be blocked.

Rules to follow:

- **This repository is public.** Never commit the OpenAI key, the passcode, or
  personal clothing photos.
- Set a low monthly budget on the OpenAI project.
- Choose the web address once. Stored data belongs to the address, so moving
  means exporting and importing.

## Build order

| Step | What is delivered | Done when |
|---|---|---|
| 0. Photo test | 5 garments tried in ChatGPT, no code | At least 4 of 5 look like the real garment |
| 1. Wardrobe | Add, browse, filter, edit, manual flat-lay import, installable, offline. Layouts for phone and tablet | A garment can be added and viewed in airplane mode on both devices |
| 2. Backup | Export and import | The phone's wardrobe opens on the iPad with nothing missing |
| 3. Outfit picker | Today screen, saved outfits, wear log | It gives sensible outfits from the real wardrobe |
| 4. Automation | Server function, automatic flat-lay and tags, queue | A new garment is finished without leaving the app |

If step 0 fails, use a background-removed photo instead. The rest of the plan
does not change.

## Not in version 1

Automatic sync between devices, sharing and invite codes, accounts, virtual try-on, shopping links, live weather
forecast, laundry tracking, calendar, packing lists, and AI models on the phone.

## Next step

Run the photo test (step 0). Its result decides whether step 1 is built around
flat-lays or background-removed photos.
