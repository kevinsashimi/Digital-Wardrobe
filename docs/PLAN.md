# Digital Wardrobe: version 1 plan

Status: steps 1, 2 and 4 are built, and work on the owner's phone and PC. The
outfit picker (step 3) is next.

## Goal

Help one person (the owner) decide what to wear. Clothes are photographed,
turned into clean online-store style flat-lay images, organised by type, and
combined into a small number of outfit suggestions.

The app is for personal use and should be as standalone as possible, while being
quick to update during development.

| What the app is for | How it does it | Step |
|---|---|---|
| Digitise and organise existing clothing | Photos, flat-lays, categories, filters | 1, 4 |
| Discover new outfit combinations | Suggests pairings not worn before. "Build around this" starts from one garment | 3 |
| Reduce decision fatigue | At most 3 outfits, with one-tap swap and "Wear this" | 3 |
| Dress for the occasion and weather | Both are chosen on Today and limit what is suggested | 3 |
| Plan clothing for trips | Outfits per day and a packing checklist | 5 |
| Develop a personal style | Learns from likes and dislikes, and shows patterns in what is worn | 3, 6 |
| Make better use of the wardrobe | Raises neglected clothes, and lists what is rarely worn | 3, 6 |

## Decisions

| Topic | Decision |
|---|---|
| Form | Installable web app first. Android app (APK) later, from the same code |
| Devices | Android phone is the main device. The same link also works on the iPad |
| Storage | On the device only. No account, no cloud database |
| Server | None for daily use. The owner's PC makes flat-lays through Hermes, when it is on |
| Offline | Everything except installing, updating, flat-lays and automatic tags |
| Backup | Export to, and import from, a single file |
| Occasions | Casual, work, smart, sport |

Why web first: an APK must be downloaded and reinstalled for every update. The
web app is installed once and then updates itself, which suits frequent testing.

## Architecture

```
PHONE (iPad works the same way, with its own wardrobe)
  Screens        Today, Wardrobe, Outfits, Trips, My style, Settings
  App logic      outfit and packing rules, backup, flat-lay queue
  Storage        photos, flat-lays, tags, outfits, trips, wear history
      |                                   |
      | install and updates               | photo out, flat-lay and tags back
      v                                   v
  GitHub Pages                        OpenAI (optional, step 4)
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

**Automatic through the owner's PC (step 4, preferred).** The app hands the photo
to a small helper on the PC, which asks the Hermes image agent there for the
details and the flat-lay. The PC works in the background, so the app can be
closed. It needs no OpenAI key and has no price per picture, but it uses the
allowance of whatever plan Hermes is signed in to. See `docs/PC_HELPER.md`.

**Automatic with an OpenAI key (alternative).** The app sends the photo straight
to OpenAI using the owner's key. One request fills in the details and another makes the flat-lay.
Expect roughly $0.05 per garment, nearly all of it for the flat-lay. ChatGPT Pro
plans can include monthly API credits that cover this.

- OpenAI accepts requests from a web page. This was tested in December 2026 from
  the published app. An earlier version of this plan said otherwise.
- Google Gemini also accepts them, but its image models are not free.
- Models: `gpt-6-luna` for details, `gpt-image-2.6-sunburst` for flat-lays. Both
  are named in `src/openai.ts`.
- The manual route stays as a fallback.

### How a garment is added

1. Pick or take a photo. The app shrinks it (longest side about 1600 px) and
   saves it.
2. The garment appears at once with its original photo, and can be used.
3. With a key, the details fill themselves in. Without one, the category is
   chosen by hand, then colours, pattern, occasions and warmth on the same
   screen. Anything the owner sets is never changed by the AI.
4. The flat-lay is made manually or automatically.
5. The owner compares it with the original and accepts or rejects it. The
   original is always kept.

The app gives every flat-lay the same white margin, and makes its background pure
white. Besides the main colour, a colour is recorded only when it covers more than
30% of the item (`MIN_SHARE` in `src/openai.ts`). Brands are entered by the owner.

Each new photo is recognised as front, back, worn or something else. Front and back
views get a flat-lay each. Another photo of a side that has one stays as it is, until the owner asks for a new one. Recognising a photo means sending it, so "Add a photo
of me" keeps one on the device. Flat-lays come first, front before back, until the
owner moves a picture by press and hold. An item always keeps at least one picture.

Tags are the owner's own words, for filtering and later for outfits. The other lists
are fixed, because the AI and the outfit picker have to know what each entry means.

An item the owner has not touched is filled in by itself: when it is added, when a
PC is first connected, and again after a fault (three tries, 5 minutes to 2 hours
apart). Once the owner has set any detail, only the button asks for more.

AI pictures are redrawn, not retouched, so logos, patterns and colours can
change. That is why step 5 is not optional.

### Automatic queue

- Garments wait while offline, or while the PC is off. With the PC, the app only
  has to be open to hand photos over and to collect results. It does so six at a time,
  photos the PC does not have yet first.
- The PC describes up to 10 photos and makes up to 50 flat-lays at once, each in a lane of
  its own. When Hermes or ChatGPT refuses, it halves the number, waits, and works its way up.
- With an OpenAI key, they are processed one at a time while the app is open.
- Phones pause web apps in the background. An interrupted flat-lay is not sent
  again by itself, because it may already have been charged. Details are.
- A wrong key, no credit or an unverified account puts the work on hold with a
  message, and nothing is lost.

## Screens

1. **Today**: choose occasion and weather, then see up to 3 outfits. Swap one
   item, like or dislike, save the outfit, or tap "Wear this".
2. **Wardrobe**: grid of garments with filters for category, colour, occasion and
   brand.
3. **Add**: take a photo or select several from the gallery.
4. **Garment**: a page like a shop's. Pictures to swipe through, flat-lay first,
   then name, brand and characteristics. A heart marks a favourite. The first
   flat-lay of a photo is put in place without a question, before the photos. One that would replace another
   is compared first. While one is being made, it can be cancelled. **Edit** opens a page to change the details,
   replace the flat-lay or delete the item.
5. **Outfits**: saved outfits and what was worn when.
6. **Trips**: trip details, outfits per day, packing checklist.
7. **My style**: what is worn most, favourite colours and pairings, and clothes
   that are rarely worn.
8. **Settings**: day or night, backup, restore, connection to the PC, storage used, app version.

## Data

| Record | Main fields |
|---|---|
| Garment | id, name, brand, category, colours, pattern, warmth (1-3), occasions, rain-friendly, pictures in the owner's order (photos, up to 8, and a flat-lay for each front or back view), new flat-lays to check, flat-lay status, favourite, created, updated, deleted |
| Outfit | id, name, garment ids, occasions, favourite, created, updated, deleted |
| Diary entry | id, day, garment ids, name of the outfit at the time, created, updated, deleted |
| Profile | the choices above, updated. There is one at most |
| Feedback | id, garment ids, like or dislike, date, updated, deleted |
| Trip | id, name, dates, occasions, expected weather, outfit per day, packed items, created, updated, deleted |
| Settings | preferences, last backup date |

Categories: Tops, Bottoms, One-pieces, Outerwear, Shoes, Accessories.

A flat-lay is missing, there, or waiting to replace another. AI work on a garment is
queued, working or failed.

## Outfits as built

Four main screens, Wardrobe, Outfits, Diary and Trips. Each page has one button at the top that adds what it holds (`src/AddButton.tsx`), and the diary its card for the day. The bar is at the bottom of a phone and at the top of anything wider.

- **On an item**: whole outfits around it. Swipe for the next, tap a piece to swap
  only that one, save the good ones. Outfits it is in already are listed below.
- **Outfits**: an idea for today (`src/today.ts`: new after each opening, an hour away or
  midnight, and not one of the last 20 where possible), all saved outfits, and a mix-and-match maker with
  a row for each place. Rows can be locked while chance does the rest.
- **Rules** are in `src/match.ts`, with their own checks in `tests/check_match.mjs`:
  how dressy each type is, colours, bold patterns, warmth, occasions, and pairs that
  never go together. Something worn is kept out of work, smart and formal. No AI and
  no connection.
- An item that is deleted leaves a gap in its outfits.

- **Dress me for…**: an event and the weather, chosen by hand, then up to five
  outfits with a reason. `src/events.ts` adds points for both to the same rules, and
  says what is missing. Works offline.
- **In your own words**: the event, the weather and a numbered list of item details go
  to the AI on the PC, or to OpenAI with a key. No photos. `src/wish.ts` accepts only
  complete outfits made of numbers from that list. If the AI cannot be asked, the
  app's own rules step in for an event they recognise.
- **Search** (`src/search.ts`) finds items and outfits by the beginnings of any words
  that describe them, in any order. It also knows other names, such as sneakers.

- **Several photos at once** may show the same item from both sides, so they are matched
  before anything is created (`src/matching.ts`, `src/pairs.ts`, `src/Match.tsx`). They are
  put in the order they were taken (`src/taken.ts`), and small copies go to the AI in one
  numbered overview of up to 40. Photos without a partner are compared once more by kind
  when there are more. Only doubtful pairs ask the owner. Pairs can be split and joined,
  and all of it works by hand without AI. Until then the photos stay on this device only,
  outside backups. A back taken right after its front needs no question. Otherwise the app
  asks wherever another item of that kind has about the same colour, as the AI can be
  certain and wrong there. In twelve tests with 40 invented photos, many of them alike, this
  was right without a question in the order taken, and no wrong pair went unasked.
- **A new photo** (`src/NewPhoto.tsx`, `lookingAt` in `src/model.ts`) is no item until it is known whether it shows one
  or several. What the owner changed before that used to be lost, or kept the other items from being found. Without the AI
  at hand, the owner can say that it is one item and fill it in. Photos that were matched first keep the name from there.
- **Several items in one photo** (`src/InPhoto.tsx`, `src/found.ts`): when a new photo is described, the AI also
  counts what it shows. If that is more than one thing, a second look finds each with its place in the photo, and
  the owner ticks what to add. Nothing is made before that. What they seem to own already is not ticked. Each
  becomes an item with its part of the photo, and its name goes along with every later question about it
  (`only`). If someone is wearing the things, they can be saved as an outfit too, with owned items where there
  are some. The wishlist works the same, without the outfit. There, the brand is
  shown above the name, as on the label in the shop. A photo that
  was not meant can be deleted right there. The AI also says what is attached to what (`on`), such as a keyring to its bag, and that
  becomes one item, named after the main thing. If that is all there is in the
  photo, it is added without asking. The owner can separate it, and combine anything else, as often as
  needed. If all of it is one item, the whole photo and what was found stay with it, so it can be undone from the item's Edit
  page. If then only one thing of it is meant, the item stays the same and keeps its place in outfits. Invented photos to try it with are in
  `samples/several-items`.
- **Find duplicates** compares photos, and category, type, colours, pattern, brand and
  material. The owner can mark a group as not duplicates, or in a larger one
  only the items that are different from the rest. That is kept for each pair of
  items, so a new item that is like them brings the group back.

- **Leaving with unsaved changes**, on the edit page of an item and in the outfit maker,
  asks first, also with the phone's Back button (`src/router.ts`, `src/unsaved.ts`). If
  the app is closed meanwhile, the changes are kept on the device for 14 days. Pictures,
  answers from the AI and new items that are being sorted are saved at once.

- **Diary** (`src/Diary.tsx`, `src/worn.ts`): on a phone a week with a small picture of each day, so that the day below
  it fits on the screen, and the whole month one tap away. Where there is room, the month is beside the day. "Wear this" on any outfit and
  "Worn today" on an item record it for today, and the day can be changed. An entry keeps
  its own list of items, so it stays right when the outfit changes. Suggestions avoid the
  same outfit for two weeks, rest tops for three days, and bring back what was not worn for
  two months. For a past day, the diary offers
  the outfits worn most first, and last those recorded within three days of it.
  Nothing is called "not worn" before the diary has been kept for three months.
- **A photo of the day** (`src/wornphoto.ts`, `src/recognise.ts`, `src/DayPhoto.tsx`): the AI first finds the things in it, as
  in any photo of several items. The app then picks up to six of the owner's most similar things for each, and the AI
  compares them side by side in one picture (`worn`). Only what it is sure of counts as worn. Lookalikes are asked
  about, and what it does not know can be added as new items at once, without another photo. What is left out can still be added in Edit. In
  a trial with four invented photos and the 204 samples, all certain answers about owned things were right, and lookalikes were always
  asked about. Something that is not in the wardrobe but has a near twin there is taken for that twin. The photo stays
  with the day, on the device and in backups, until the owner deletes it.
- **Edit a day** (`src/DayEdit.tsx`): every entry, however it was made. It leaves the saved outfit alone. Another photo of the
  day is compared like the first, and only adds to what is there. The photo and each item open large, one after the other.
- **Search in the diary** (`findsWorn` in `src/search.ts`) lists the days with an item, an
  outfit, or several items together. A day opened from there has its own place in the
  history, so Back returns to the list.
- **Choosing for a day** (`src/Finding.tsx`): two pages that do one thing each, so that nothing has to be
  explained. All items that are ticked make one outfit. Every saved outfit that is ticked stays one of its own.
- **Choosing from a grid** (`src/Finding.tsx`): in the outfit maker, Find and Add open the same grid
  for one place, with the best match first. A locked row stands still, and Surprise me becomes Change the rest.
- **The card of an outfit** (`src/Entry.tsx`) is the same in the diary and in trips. Its bin asks first.
- **A day in the diary** leads on: one item to its page, a saved outfit to its own, and
  otherwise each piece to its item. Back returns to the day. What is not saved yet can be
  saved from there.
- **Notices** above the wardrobe (`src/notices.ts`) can be dismissed on each device. What was dismissed is kept
  with what it was about, so it comes back when something is added to that; the backup reminder also after a week.
  Photos to match have no cross, because nothing else leads to them.
- **Going back** (`src/router.ts`) stays in the main tab the owner is in, down to its main page. A link to
  the main page of another tab begins there. On an installed Android app, going back at a main page says
  "Go back again to close" first. The bar highlights the tab that back leads to.
- **Nothing pops up** apart from that and the bar for a new version. Buttons show what they did and
  take it back with another tap: Save, Wear this and Worn today. The heart is only for favourites. Deleting asks first.
- **Occasions of outfits** (`src/labels.ts`): those of clothes, events such as a wedding, and
  the owner's own words. From Dress me for…, an outfit gets that event alone. An own one
  lasts as long as an outfit has it.
- **Profile** (`src/Profile.tsx`, `src/taste.ts`), at the top of Settings, all of it optional:
  name, gender, climate, whether the owner is easily cold or warm, styles, patterns, the
  dress code at work, colours to like and avoid, and types never to suggest.
  Types and colours to avoid are left out of every suggestion, but can still be chosen by
  hand. The rest are points on top of the rules in `src/match.ts`. An outfit has to suit
  only one of the chosen styles, so more of them give more variety. In Dress me for…, the
  event and the weather come first. The AI is told the choices, never the name. The profile
  is part of the backup.
- **Wishlist** (`src/Wishlist.tsx`, `src/Check.tsx`, `src/buying.ts`), beside the owner's items
  in Wardrobe: photos from a shop or screenshots, one or several at once, each of one item.
  They are on the list straight away. The AI describes them, or the owner does, and the app's
  own rules compare them with the wardrobe, offline: what is like it and how often that is
  worn, how much it goes with, and what the profile says. What the profile leaves out does not
  count, nor do warm clothes where it is hot all year. "Not for me" removes one, and "I
  bought it" makes it an item, which then gets its flat-lay. Left alone, it stays. It is stored
  like an item but marked as a wish, so nothing that works with the owner's items ever sees it.
  The app never guesses whether something is owned: the page it is added on says so, and a shared picture
  asks.
- **Outfit suggestions** can be turned off for a device. Then ideas are shown only when
  asked for.

Not built yet: weather from a forecast, learning from ideas that were turned down,
reminders to fill in the diary.

## Outfit picker

Rules on the device, with no AI, so it is instant, free and works offline.

1. **Build**: top + bottom, or a one-piece. Add outerwear when cold or rainy,
   and shoes when the wardrobe has any.
2. **Filter**: remove garments that do not suit the occasion or weather.
3. **Score**: prefer colours that go together, avoid clashing patterns, lower
   recently worn items, raise favourites and neglected ones. Likes and dislikes adjust the
   score of those garments and colour pairings.
4. **Show**: up to 3 clearly different outfits, including one not worn before
   when possible. If no outfit fits, say which type of garment is missing.

Weather is a tap in version 1 (hot, mild, cold, plus rain).

## Trips

Rules on the device (`src/trips.ts`), so a trip can be planned and packed offline. Pages in `src/Trips.tsx`.

1. **Plan**: a name and the dates are needed. The owner can also say what the weather
   is like, and what they will do there. Deleting a trip is at the end of this page.
2. **Days**: a day is filled in like one in the diary, with the same card, pages and
   windows. The days start empty. "Get an idea" suggests one outfit, and "Suggest
   outfits for all days" fills every day that has none. The first and last day are for
   the journey, and a dinner is a second outfit on a day.
3. **What is suggested** suits the activity and the weather first. After that, what is
   in the bag already comes before something else, so the bag stays small. A top is
   worn once.
4. **Packing list**: made from the outfits, each item once with its days. Other things,
   such as a charger, are kept for the next trip, also when this one is deleted.
5. **Another day**: an outfit can be moved to another day of the trip, where it joins what
   is there.
6. **Other dates**: an outfit keeps its date where old and new dates overlap, and its
   place in the trip otherwise. The app asks before it takes any out.

Left for later: a weather forecast, and planned outfits in the diary.

## My style

Simple counts from the wear history and likes, with no AI: most-worn garments
and colours, favourite pairings, and clothes not worn for 90 days. Each neglected
garment has a "Build around this" button. It needs a few weeks of use before it
says anything meaningful, which is why it comes late in the build order.

## Backup

One `.zip` file containing a format version, the data, and all images.

- **Export** lets the owner choose where to save it.
- **Import** checks the whole file before changing anything, then offers:
  - **Merge**: combine by id. The most recently updated copy wins, and items
    deleted on one device are removed on the other.
  - **Replace**: swap everything, after offering to export the current wardrobe.
- The AI key and the connection to the PC are never included.
- Every picture is checked when a backup is opened. A damaged file changes nothing.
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
| 3. Outfit picker | Today screen, likes, "Build around this", saved outfits, wear log | It gives sensible outfits from the real wardrobe, and likes change what it suggests |
| 4. Automation | OpenAI details and flat-lays, queue | A new garment is finished without leaving the app |
| 5. Trips | Trip details, daily outfits, packing checklist | A real trip can be planned and packed offline |
| 6. My style | Wear patterns, favourites, rarely worn clothes | It shows useful patterns from real use |
| 7. APK (optional) | Android app from the same code | A backup from the web app opens in it with nothing missing |

If step 0 fails, try another image model, then background-removed photos. The
rest of the plan does not change.

Until step 2 is done, use the app only with clothes that are easy to add again.

### When to move to the APK

Once updates are rare, and if either of these matters: stronger storage
protection, or not relying on a website.

Check Google's install rules at that point. Unverified apps already face extra
steps in Singapore, Indonesia, Thailand and Brazil. A free limited distribution
account covers up to 50 authorised devices.

## What the owner needs to do

1. Run the photo test.
2. Before step 1 can be installed: turn on GitHub Pages in the repository
   settings (Settings, Pages, Source: GitHub Actions).
3. For step 4: run the helper's setup on the PC (`docs/PC_HELPER.md`).

## Saved for later

**Clean up after the AI on the Host PC.** Set aside by the owner, to be approved before it is built.

- Now: the helper deletes its own files once the app has the result, or after 7 days. The AI
  program behind it keeps each photo three times (`images`, `documents/files` and
  `documents/native-inputs` in its profile's `cache`), the flat-lay (`generated/images`) and the
  conversation (`state.db`), and has not removed any of them by itself.
- Idea: once the app has collected a result, the helper deletes that conversation through the AI
  program's own `DELETE /api/sessions/{id}`, then whatever is left of its photo and flat-lay.
  Never while a job is running, and only what the helper itself started: its requests can be told
  by their text, and name their pictures.
- This does not change the AI's answers: each request is a conversation of its own, and the
  profile has no memories.
- The sentence "The Host PC deletes its copy afterwards" in `src/AiSettings.tsx` is not right
  until then. It should also say that the photos go to OpenAI.
- What is there already is a separate question to the owner, with a list first.

## Not in version 1

Automatic sync between devices, accounts, sharing features, virtual try-on,
links to shops, live weather forecast, laundry tracking, calendar, and AI models
on the phone.
