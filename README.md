<div align="center">

<img src="public/icons/everworn-192.png" width="88" alt="Everworn logo" />

# Everworn

**A digital wardrobe that hangs your real clothes on a 3D rail, plans your outfits and packs your bag.**

Photograph what you own. Everworn cuts out the background on your device, suggests looks from the clothes you have, and keeps everything in your browser and your own Google Drive.

**[Open Everworn: everworn.vercel.app](https://everworn.vercel.app)**

[Walkthrough video](docs/walkthrough.mp4) · [Privacy](https://everworn.vercel.app/privacy) · [Run it yourself](#getting-started)

<img src="docs/walkthrough.gif" alt="Everworn walkthrough: flicking through the clothes rail, zooming into a jacket, cutting out a pair of jeans, styling a dinner look and packing for a trip" width="760" />

</div>

## Try it

The published version is free and runs in any modern browser, on a phone or a computer. There is nothing to sign up for. It opens with 13 sample pieces, so you can try every screen before adding your own clothes, then remove the samples in one tap.

To install it as an app, open [everworn.vercel.app](https://everworn.vercel.app) and choose **Install** in Chrome or Edge, or **Share → Add to Home Screen** on an iPhone. It also opens offline after the first visit.

## Features

### Wardrobe

![The clothes rail with trousers, shirts, a jacket and a poncho on hangers](docs/screenshots/wardrobe.jpg)

- Drag or flick a 3D rail of your clothes, or use the arrow keys. The page takes the colour of the piece in front.
- Search by name, colour, fabric or occasion. Two words work together, so "blue wedding" finds the blue pieces you can wear to one.
- Filter by favourites and by eight categories: tops, bottoms, dresses, outerwear, shoes, bags, jewellery and accessories.

### Add a piece

![Jeans photographed on a carpet, and the same jeans cut out on a clean background](docs/screenshots/before-after.jpg)

- Take a photo on the bed, the floor or a hanger. The background is removed on your device, so the photo isn't uploaded for it.
- Fix the edges with the erase and restore brushes, and straighten a crooked photo.
- Add several photos at once, and save pieces now to name them later.
- Fill in the name and tags by hand, with a connected AI assistant, or by pasting a reply from any AI app you already use.
- For a freshly ironed look, copy the ready-made prompt into the Gemini or ChatGPT app and add the picture it makes.

The first cut-out downloads the background removal model, about 90 MB. The browser keeps it after that.

### Every piece up close

| Product page | Look closer |
| --- | --- |
| ![Rust bomber jacket with its wear count, fabric and season](docs/screenshots/piece.jpg) | ![The same jacket zoomed in to the zip and fabric](docs/screenshots/fabric.jpg) |

- Zoom in with a click, the scroll wheel or a pinch.
- See how often you have worn a piece and what each wear has cost.
- Send it to the laundry, and it stays out of outfit suggestions until it's clean.
- Find what it goes with, and whether you own something nearly the same.

### Style me

![Three dinner looks built from the sample wardrobe](docs/screenshots/style.jpg)

- Describe the plan in your own words, such as "rainy dinner with friends", or pick an occasion and season.
- Looks use only clean clothes you own, ranked by how well the colours match. This part needs no AI.
- Tap any piece in a look to swap it for another.
- Save a look, or mark it as worn today.

### Looks and calendar

![December calendar with worn outfits and a look planned for the 30th](docs/screenshots/calendar.jpg)

- Plan a saved look for any day.
- Look back at what you wore, day by day.

### Trips

| Packing list | A look for each day |
| --- | --- |
| ![Packing list for Coorg with 3 of 11 pieces packed](docs/screenshots/trip.jpg) | ![Four outfits for a four-day trip](docs/screenshots/trip-days.jpg) |

- Enter where you're going, for how long (up to 21 days), the weather and your plans.
- Get a look for each day and one packing list that reuses pieces, so you carry less.
- Tick things off as you pack.

### Insights

| What you really wear | Should I buy this? |
| --- | --- |
| ![Wardrobe colours and most worn pieces](docs/screenshots/insights.jpg) | ![Checking a black top against the wardrobe](docs/screenshots/buy-check.jpg) |

- See your wardrobe by colour, your most worn pieces and your best value per wear.
- Check a shop photo before you buy. Everworn shows anything close that you already own.
- Find near-duplicates, clothes you haven't worn in three months, and what's missing for each occasion.

### On your phone

<p align="center">
  <img src="docs/screenshots/mobile-wardrobe.jpg" width="200" alt="The clothes rail on a phone" />
  <img src="docs/screenshots/mobile-piece.jpg" width="200" alt="A shirt's page on a phone" />
  <img src="docs/screenshots/mobile-style.jpg" width="200" alt="An outfit on a phone" />
  <img src="docs/screenshots/mobile-trip.jpg" width="200" alt="A packing list on a phone" />
</p>

### Optional connections

Everworn works without any of these.

| Connection | What it adds |
| --- | --- |
| **Google Drive** | Keeps a copy in a hidden folder in your own Drive and syncs your devices. Everworn can't see the rest of your Drive. |
| **AI assistant** | Names and tags photos, suggests looks and plans trips, using your own key. Gemini, OpenRouter and Groq have free plans. OpenAI, Claude, Grok, Mistral and DeepSeek charge your account. |
| **Claude and ChatGPT apps** | Lets your AI app search your wardrobe, suggest and save looks, plan days and trips, and tag new photos. It can move pieces to the bin but can't delete them for good. |

You can also save the whole wardrobe, photos included, to one backup file and restore it on another device.

## Privacy

There is no database and there are no trackers. Your clothes, photos, looks and trips are stored in your browser, and in your own Drive if you connect it. AI keys stay in your browser, and requests go straight to the company you chose. **Delete everything** in Settings erases the device and the hidden Drive folder. The [privacy page](https://everworn.vercel.app/privacy) has the details.

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router), React 19 and TypeScript
- [three.js](https://threejs.org) with [React Three Fiber](https://github.com/pmndrs/react-three-fiber) for the rail and the fabric viewer, and [Motion](https://motion.dev) for animation
- [ONNX Runtime Web](https://onnxruntime.ai) in a web worker for background removal
- [Dexie](https://dexie.org) over IndexedDB for storage, and a service worker for offline use
- Google Drive API for sync, and the [Model Context Protocol](https://modelcontextprotocol.io) for the Claude and ChatGPT connector
- Vitest and Playwright

## Getting started

```bash
git clone https://github.com/thekirankumarv/everworn.git
cd everworn
npm install
npm run dev      # http://localhost:3370
```

Everything except Google Drive and the connector works without any setup.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3370 |
| `npm run build && npm start` | Production build on port 3371, with offline support |
| `npm run check` | Types, lint and unit tests |
| `npm run e2e` | Browser tests on desktop, Android and iPhone sizes (build first) |

### Google Drive and the AI connector

Both are off until these are set (see `.env.example`):

1. In a Google Cloud project, enable the Google Drive API.
2. Set up the consent screen as External with the scopes `openid`, `email`, `profile` and `drive.appdata`, then publish it. While it is in Testing, Google ends every sign-in after 7 days.
3. Create a Web application client with these redirect addresses: `<site>/api/auth/callback`, plus `http://localhost:3370/api/auth/callback` and `http://localhost:3371/api/auth/callback` for local use.
4. Put the values below in `.env.local`, and in the host's environment settings.

| Variable | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Client ID from step 3 |
| `GOOGLE_CLIENT_SECRET` | Client secret from step 3 |
| `SESSION_SECRET` | Random value of 32 characters or more, from `openssl rand -base64 48`. Changing it signs everyone out |

Claude and ChatGPT connect at `<site>/api/mcp`. Everworn signs them in itself: sign-in codes and tokens are encrypted and handed to the client, so they can't be revoked one by one. Removing Everworn in the Google Account ends all of them.

### Adding an AI provider

Add an entry to `src/lib/providers.ts` and its host to `providers.test.ts`.

## Project structure

| Path | What it holds |
| --- | --- |
| `src/app` | Pages, sign-in routes and the connector endpoint |
| `src/components` | One folder per screen, plus `scene` for the 3D rail and fabric viewer |
| `src/lib` | Wardrobe rules, outfit and trip planning, colour, storage, backup and the cut-out worker |
| `src/lib/drive.ts`, `sync.ts`, `merge.ts` | Drive files, and merging devices record by record with the newest change winning |
| `src/lib/server` | Google sign-in, the connector's sign-in and its tools |
| `src/test/google.ts` | The stand-in for Google used by the tests |
| `public/models` | The background removal model, split into four parts |
| `scripts` | Builds the cut-out worker, the offline cache and the icons |
| `docs` | The walkthrough and screenshots in this README |

## Credits

- Background removal: IS-Net from the [DIS project](https://github.com/xuebinqin/DIS), whose code is Apache 2.0. The weights come from the [rembg](https://github.com/danielgatis/rembg) release, converted to half precision. The training photos (DIS5K) are for non-commercial use only, so replace the model or get permission before charging for Everworn
- Sample photos: [Unsplash](https://unsplash.com/license), Wikimedia Commons (public domain) and The Met Open Access (CC0)

Made by [Kiran Kumar V](https://kirankumarv.vercel.app).
