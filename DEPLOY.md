# Deploying Stint

Three parts, in this order: the website on Vercel, the extension on the
Chrome Web Store, then wiring the store's extension ID back into the site.
No secret values belong in this file — each variable below says where to get
its value.

---

## (a) Vercel

### 0. Before you start

- **Database.** The Supabase project must have every migration in
  `supabase/migrations/` applied — see `supabase/README.md`.
- **Clerk and your domain.** A Clerk *production* instance (`pk_live_…`)
  only works on a domain you own. Clerk can't use a `*.vercel.app` address
  for production. You have two options:
  - **Buy a domain** and point it at Vercel. Create the production instance
    in Clerk and follow its DNS steps. This is the right choice for a real
    launch.
  - **Keep the development instance** (`pk_test_…`) on the `*.vercel.app`
    URL. It works, but Clerk shows a "Development mode" badge and enforces
    dev usage limits. This is fine for a portfolio demo.

### 1. Import the project

1. In Vercel, add a new project and import the Git repository. The framework
   preset is Next.js. Leave the build and output settings at their defaults.
2. Before the first deploy, add the environment variables below under
   **Settings → Environment Variables**, scoped to **Production**.
3. Deploy. Note the URL Vercel gives you, or your custom domain once it's
   attached. That URL is your **site origin**, e.g. `https://stint.example.com`.
4. Set `APP_BASE_URL` to that origin, then **redeploy**. Environment variables
   only take effect on a new deployment.

### 2. Environment variables

| Variable | Required | Where to get it |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | yes | Clerk dashboard → your instance → **API keys** → Publishable key |
| `CLERK_SECRET_KEY` | yes | Same page → Secret key. **Secret.** |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | yes | The literal value `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | yes | The literal value `/sign-up` |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase → Project Settings → **API** → Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Supabase → Project Settings → **API keys** → secret key (`sb_secret_…`). **Secret.** Bypasses row-level security, so it must never be a `NEXT_PUBLIC_` variable. |
| `APP_BASE_URL` | yes | Your site origin, no trailing slash, e.g. `https://stint.example.com`. Used for Clerk's `authorizedParties` and for links in emails. If it's missing in production, every signed-in request is treated as signed out (on purpose). |
| `CRON_SECRET` | yes | Generate it yourself, e.g. `openssl rand -hex 32`. **Secret.** See "Daily cron" below. |
| `RESEND_API_KEY` | yes, for email | Resend → **API Keys** → Create (sending access is enough). **Secret.** Without it the daily run fails at the email step. |
| `EMAIL_FROM` | optional | Defaults to `Stint <onboarding@resend.dev>`, which can only send to **your own** Resend account address. Set it to e.g. `Stint <reminders@yourdomain.com>` after verifying the domain (see "Email"). |
| `EXTENSION_ORIGINS` | after store approval | Comma-separated, e.g. `chrome-extension://<store-id>`. Leave it unset until part (c). |
| `APP_TIMEZONE` | optional | An IANA zone like `America/Toronto`. Defaults to `UTC`. Decides which calendar day the daily run treats as "today". |
| `CONTACT_EMAIL` | **yes, before the Web Store submission** | The address shown on `/privacy` for questions. While it's unset, the page leaves out the contact line entirely. The store's privacy-policy URL points at that page, and a policy with no way to reach you is likely to be rejected. Redeploy after setting it. |

### 3. Daily cron

`vercel.json` schedules `GET /api/cron/daily` at `0 13 * * *`, which is
13:00 UTC every day. The Hobby plan allows one cron run per day, so this
schedule fits it.

- Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` when a
  `CRON_SECRET` variable exists. The route rejects any request without it.
- To check it after deploying, open the project's **Settings → Cron Jobs**
  page and click **Run** once. Then look at the function logs for that run.

### 4. Email (Resend)

1. In Resend, go to **Domains → Add domain** and enter a domain you own. A
   subdomain such as `mail.yourdomain.com` works well.
2. Add the DNS records Resend shows (SPF/DKIM, optionally DMARC) at your DNS
   provider. Wait until Resend shows **Verified**.
3. Set `EMAIL_FROM` to an address on that domain, then redeploy.

Until the domain is verified, emails only reach the address that owns the
Resend account.

### 5. Clerk settings for the deployed site

- **Production instance:** under **Domains**, add your domain and complete
  the DNS records Clerk lists. Re-enter any social sign-in (e.g. Google) with
  your own OAuth credentials. Production instances don't use Clerk's shared
  ones.
- **Development instance on `*.vercel.app`:** nothing to add for the website.
- **Either way:** the instance's keys must match what you put in Vercel.

---

## (b) Chrome Web Store

### 1. Developer account

1. Sign in to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
   with the Google account that should own the listing.
2. Pay the **one-time $5 registration fee** and accept the developer
   agreement.
3. Fill in the account details: contact email (verify it), and the
   trader/non-trader declaration.
4. **Set `CONTACT_EMAIL` in Vercel and redeploy before submitting.** Then
   check that `https://<your-site>/privacy` shows the address under
   "Questions".

### 2. Build the store package

The site must be deployed first, because the extension needs its final URL.

```bash
PROD_SITE_URL=https://stint.example.com \
PROD_CLERK_PUBLISHABLE_KEY=pk_live_... \
node extension/build.mjs --prod
```

- The build refuses to run without both variables, and refuses a non-https
  site URL. A `pk_test_` key works, but the build prints a warning.
- The output is `extension/dist-prod/` plus the upload file
  `extension/stint-extension-<version>.zip`. Both are gitignored.
- The production manifest has no `key` field (the store assigns the ID), no
  localhost access, and host permissions for exactly two hosts: your site,
  and the Clerk Frontend API host decoded from the key.
- **Every new upload needs a higher `version`** in `extension/manifest.json`.

Before uploading, load `extension/dist-prod/` unpacked in Chrome and do a test
save. That build gets a random local ID, so its origin isn't authorized yet.
A save will only succeed once part (c) is done. Signing in and reading the
page work either way.

### 3. Upload and listing

1. In the dashboard, click **New item** and upload the zip.
   **The item ID is assigned now, at upload.** Copy it, because you can do
   part (c) before the review finishes.
2. **Store listing** tab:
   - **Name:** Stint
   - **Summary** (≤132 characters): *Save the job posting you're looking at
     to your Stint application tracker in one click.*
   - **Description:** what it does (reads the posting you're on when you
     click the icon, then saves it as a card in Stint), that you need a free
     Stint account, and that it reads nothing until you click it.
   - **Category:** Productivity (Workflow & Planning). **Language:** English.
   - **Store icon:** `extension/icons/icon-128.png`.
   - **Screenshots:** at least 1 and up to 5, each **1280×800** or
     **640×400**. Suggested: the popup over a LinkedIn posting; the
     "Already saved" duplicate notice; the saved card on the Stint dashboard.
   - **Small promo tile** (440×280): the icon and the name on the cream
     background. The dashboard marks which promo images it requires.
3. **Privacy** tab:
   - **Single purpose:** *Save the job posting you're viewing to your Stint
     application tracker.*
   - **Permission justifications:** paste from the table below.
   - **Remote code:** No. All code is bundled in the package.
   - **Data usage:** tick *Authentication information* (the Stint session
     token) and *Website content* (the job posting's text, only on click).
     Certify the three statements: not sold, not used for unrelated
     purposes, not used for creditworthiness.
   - **Privacy policy URL:** `https://<your-site>/privacy` (with `CONTACT_EMAIL` set, see step 1.4)
4. **Distribution:** Public or Unlisted, and choose the regions.
5. **Submit for review.** Reviews usually take a few days. Broad host
   permissions slow them down; this extension asks for only two hosts.

### Permission justifications

| Permission | Justification |
|---|---|
| `activeTab` | Lets Stint read the job posting in the current tab, only after the user clicks the Stint toolbar button, to pre-fill the save form. It gives no access to other tabs, or to any page without that click. |
| `scripting` | Used together with activeTab to run one read-only function in the clicked tab. It extracts the job title, company, salary, deadline and page address. The extension has no content scripts and injects nothing at any other time. |
| `cookies` | Reads the user's existing Stint sign-in, which is kept in cookies set by Stint's sign-in provider (Clerk). This lets the extension act as the signed-in user without a second login. It only reads cookies for the two hosts listed below. |
| `storage` | Keeps the sign-in session state that Clerk's extension library stores between popup opens. No browsing data is stored. |
| Host: `https://<your-site>/*` | Stint's own website and API. Saved applications are sent here, and the duplicate check runs here. |
| Host: `https://<clerk-frontend-api-host>/*` | Stint's sign-in provider (Clerk) for this site. It's used to refresh the short-lived token that authenticates requests to Stint. The host is printed by the `--prod` build ("clerk host"). |

---

## (c) After the store assigns an ID

The ID is the 32-letter string on the item's dashboard page, e.g.
`abcdefghijklmnopabcdefghijklmnop`.

1. **Vercel:** set `EXTENSION_ORIGINS=chrome-extension://<id>`, then
   redeploy. Without this, the server rejects the extension's tokens (their
   `azp` claim is the extension's origin).
2. **Clerk:** add the same origin to the instance's `allowed_origins`.
   There's no dashboard field for this. It's set through the Backend API,
   using the instance's secret key from your own shell:

   ```bash
   curl -X PATCH https://api.clerk.com/v1/instance \
     -H "Authorization: Bearer $CLERK_SECRET_KEY" \
     -H "Content-Type: application/json" \
     -d '{"allowed_origins": ["chrome-extension://<id>"]}'
   ```

   This **replaces** the whole list. If the same Clerk instance also serves
   the dev extension, include
   `chrome-extension://mlhnojpajbdffkbacbkcmbmjkccgjlfb` in the same array.
3. Nothing in the extension changes. Its configuration doesn't depend on its
   own ID.

---

## (d) Smoke test

Run in a fresh Chrome profile against the deployed site.

**Website**
- [ ] The `/` landing page loads signed out, and `/privacy` loads signed out.
- [ ] Sign up, then sign out and back in. The dashboard loads, with no
      "Development mode" badge if this is a production instance.
- [ ] Create a card, edit a field (it shows "✓ Saved"), change its status,
      archive and restore it, then delete it.
- [ ] `/applications/<random-uuid>` shows the 404 page.
- [ ] `/privacy` shows the contact address (`CONTACT_EMAIL` is set).
- [ ] With a throwaway account: Settings → Delete account → type DELETE.
      You land on `/` with "Your account was deleted", the user is gone in
      the Clerk dashboard, and its rows are gone in Supabase.
- [ ] Settings: change the theme and the default card size. Turn the share
      card on, open the share link in a private window, then turn it off.
- [ ] Turn email reminders on, set a reminder for today, then run the cron
      from Vercel. The email arrives from `EMAIL_FROM`.
- [ ] Function logs show no `[auth] APP_BASE_URL` errors.

**Extension** (store build, after part (c))
- [ ] Signed out of the site: the popup shows "Sign in to Stint", and the
      link opens your site's sign-in page.
- [ ] Signed in: open a LinkedIn job, then a Greenhouse or Lever job. The
      popup pre-fills the company and title. Salary appears only when the
      posting shows pay.
- [ ] Save. The card appears on the dashboard. Reopen the popup on the same
      job (also via a `?currentJobId=` LinkedIn URL): it says "Already saved".
- [ ] Press Enter twice quickly in the form: only one card is created.
- [ ] Turn off Wi-Fi and save: it shows "Couldn't reach Stint. Check your
      connection and try again."
