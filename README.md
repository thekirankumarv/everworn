# Everworn

A digital wardrobe that runs in the browser. Photograph what you own, get a clean cut-out, plan outfits and pack for trips. There is no database: everything is stored on the device and, if you connect it, in your own Google Drive.

## Run it

```bash
npm install
npm run dev      # http://localhost:3370
npm run build && npm start   # http://localhost:3371, with offline support
npm run check    # types, lint and unit tests
npm run e2e      # browser tests on desktop, Android and iPhone sizes (build first)
```

## AI assistant

People can connect Gemini, OpenRouter, Groq, OpenAI, Claude, Grok, Mistral or DeepSeek with their own key in Settings. Keys stay in the browser and requests go straight to that company. To add another one, add an entry to `src/lib/providers.ts` and its host to `providers.test.ts`.

## Google Drive and the AI connector

Both are off until these are set (see `.env.example`):

1. In a Google Cloud project, enable the Google Drive API.
2. Set up the consent screen as External with the scopes `openid`, `email`, `profile` and `drive.appdata`, then publish it. While it is in Testing, Google ends every sign-in after 7 days.
3. Create a Web application client with these redirect addresses: `<site>/api/auth/callback`, plus `http://localhost:3370/api/auth/callback` and `http://localhost:3371/api/auth/callback` for local use.
4. Put the client ID, client secret and a random `SESSION_SECRET` in `.env.local`, and in the host's environment settings.

Claude and ChatGPT connect at `<site>/api/mcp`. Everworn signs them in itself: sign-in codes and tokens are encrypted and handed to the client, so they can't be revoked one by one. Removing Everworn in the Google Account ends all of them.

## How it fits together

- `src/lib`: wardrobe rules, outfit and trip planning, colour, storage, backup and the cut-out worker
- `src/lib/drive.ts`, `sync.ts`, `merge.ts`: Drive files, and merging devices record by record with the newest change winning
- `src/lib/server`: Google sign-in, the connector's sign-in and its tools
- `src/test/google.ts`: the stand-in for Google used by the tests
- `src/components/scene`: the 3D rail and the fabric viewer
- `public/models`: the background removal model, split into four parts
- `scripts`: builds the cut-out worker, the offline cache and the icons

## Credits

- Background removal: IS-Net from the [DIS project](https://github.com/xuebinqin/DIS), whose code is Apache 2.0. The weights come from the [rembg](https://github.com/danielgatis/rembg) release, converted to half precision. The training photos (DIS5K) are for non-commercial use only, so replace the model or get permission before charging for Everworn
- Sample photos: [Unsplash](https://unsplash.com/license), Wikimedia Commons (public domain) and The Met Open Access (CC0)
