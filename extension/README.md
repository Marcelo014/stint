# Stint Chrome Extension

Manifest V3. Plain JavaScript — no React, no Plasmo.

Authentication is delegated entirely to the Stint web app via Clerk's **sync
host**: sign in once at the website and the extension picks the session up
from the Clerk cookie. There is no sign-in UI in the extension.

## Layout

```
extension/
  manifest.json      source manifest (build.mjs adds host_permissions)
  popup.html         popup markup
  popup.css          Stint palette (light + dark)
  icons/             icon.svg source + rendered 16/32/48/128 PNGs
  src/config.js      site URL + Clerk values, injected at build time
  src/popup.js       popup logic
  src/scrape.js      page extraction, injected into the active tab
  build.mjs          esbuild bundler + manifest writer + store zip
  scripts/           zip writer, icon renderer, Chrome finder
  test/              scraper fixtures + URL-normalisation tests
  dist/              dev build (gitignored) — load THIS folder unpacked
  dist-prod/         store build (gitignored)
```

Job URLs are canonicalised by `src/lib/jobUrl.js` at the repo root, shared
with the server's duplicate check.

## How it reads the page

Nothing runs until the toolbar icon is clicked. There is no `content_scripts`
entry, no background service worker, no badge and no notifications — the popup
injects `scrapeJobPage` into the active tab on open, under `activeTab`, which
Chrome grants only on that click.

Extraction order, each layer filling only what the one above left empty:

1. **schema.org `JobPosting` JSON-LD** — structured, so it's the only source
   that reliably yields salary and deadline.
2. **Site extractors** — LinkedIn, Greenhouse, Lever, Workday. Each tries
   several selectors (LinkedIn's signed-in and signed-out DOMs differ
   entirely) and falls back to the URL slug or tenant subdomain for the
   company name, which outlives any DOM change.
3. **Page title** — split on `-`/`|`/`–`, giving "Title" and "Company".

`job_url` is always captured. Everything else may be null, and the popup shows
only the fields that came back with a value.

## Build

```bash
node extension/build.mjs           # dev build -> extension/dist/
node extension/build.mjs --watch   # dev build, rebuilt on save
node extension/build.mjs --prod    # store build -> dist-prod/ + zip (see DEPLOY.md)
```

The dev build talks to `SITE_URL` (default `http://localhost:3002`) and uses
`CLERK_PUBLISHABLE_KEY`, defaulting to `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
from the repo's `.env.local`. The Clerk Frontend API host is decoded from the
key, so `host_permissions` names that exact host.

## Tests

```bash
npm run test:extension
```

Runs the scraper against the HTML fixtures in `test/fixtures/` in headless
Chrome (set `CHROME_BIN` if none is found), plus the URL-normalisation cases.
To cover a new site quirk, save the page's HTML as a fixture and add a case.

## Icons

Edit `icons/icon.svg`, then `node extension/scripts/render-icons.mjs`. It
re-renders the extension PNGs and the web app's `src/app/icon.svg`,
`apple-icon.png` and `favicon.ico`.

## Load unpacked (Chrome / Chromium on Linux)

1. Build first: `node extension/build.mjs`
2. Open `chrome://extensions` (Brave: `brave://extensions`).
3. Toggle **Developer mode** on — top-right.
4. Click **Load unpacked** and select **`extension/dist/`** (not `extension/`).
5. Pin the Stint icon from the puzzle-piece menu.

After editing source: re-run the build (or keep `--watch` running), then
click the **reload** ↻ icon on the Stint tile.

## Stable extension ID

`manifest.json` carries a `key` — the public half of an RSA keypair — which
pins the extension ID to:

```
mlhnojpajbdffkbacbkcmbmjkccgjlfb
```

Without it Chrome assigns a random ID per machine, and Clerk's
`allowed_origins` plus `authorizedParties` in `src/proxy.js` would break on
every new checkout. The private half is only needed to publish to the Web
Store and is not in this repo.

## Production

See `DEPLOY.md` at the repo root: `--prod` build, store listing, permission
justifications, and the post-approval `EXTENSION_ORIGINS` / Clerk
`allowed_origins` steps.
