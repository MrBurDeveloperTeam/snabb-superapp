# Odoo newsletter access setup

## What is implemented

Odoo's existing outgoing email queue replaces an explicit newsletter button placeholder with a unique HMAC-SHA256 signed link for each recipient. Cloudflare Pages verifies the signature, expiry, origin, and campaign before returning any newsletter HTML. No SMTP credentials or signing keys are shipped to the browser.

- Opening `/newsletter`, `/newsletter/`, or `/newsletter/index.html` without a valid token returns 403, even after a previous successful email visit. Other app routes are unaffected.
- Missing/weak server configuration returns 503 without accessing static storage.
- Assets require a separate secure, HTTP-only cookie issued after a valid email visit. The cookie lasts up to 30 minutes or the email expiry, whichever is earlier. Reopen/refresh the valid email link to renew it.
- Email links expire seven days after Odoo prepares them for sending by default. They are reusable until expiry so mail scanners, refreshes, and repeat visits work.
- A copied, manually pasted, or forwarded **complete signed URL** works until expiry. Browser requests cannot prove that the click came from an email app or that the visitor owns the recipient's mailbox. If that stronger guarantee is required, add recipient login/OTP instead of relying on a link alone.
- Signed URLs stay in the address bar so refresh works. They are credentials: do not publish them or collect query strings in access logs/analytics. Responses have `no-store`, `no-referrer`, and `noindex` headers; outgoing app links do not forward the token.
- One active campaign per deployment. This is newsletter access only, not Odoo or Snabbb login.

## 1. Configure the existing app Cloudflare Pages project

The page is mounted at **`https://app.snabbb.com/newsletter`**. No new domain or separate Pages project is required. The main Vite build builds the newsletter under `dist/newsletter/` and bundles the updated Pages Worker with its access gate. Keep the existing app project:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | Repository root |

Configure these **runtime** variables/secrets in the existing app Pages production settings. The origin contains no path or trailing slash; `/newsletter` is added by the code:

| Cloudflare setting | Value |
| --- | --- |
| `NEWSLETTER_ORIGIN` | `https://app.snabbb.com` |
| `NEWSLETTER_CAMPAIGN` | `newsletter-discover` (matches `src/content.js`) |
| `NEWSLETTER_LINK_SECRET` | A newly generated random secret, at least 32 bytes; store as a secret |

Generate a secret locally, for example with `python -c "import secrets; print(secrets.token_urlsafe(48))"`, and put the **same exact string** in Odoo and Cloudflare. Do not commit it, put it in `VITE_*` variables, reuse an SSO key, or paste it in an email. No production secret is included in this repository.

Deploy the root `dist/` through the existing Pages Git integration (or Wrangler). `_worker.js` must execute as a Worker, not be hosted as a downloadable static file. `public/_routes.json` includes all requests with no exclusions; keep newsletter paths, including `/newsletter/assets/*`, behind the Worker. Do not deploy the static intermediate `newsletter-landing/dist/` directly.

The gate is in the Pages Worker (`public/_worker.js`), not the separate API gateway script (`worker.js`). Keep `/newsletter` and `/newsletter/*` routed to Pages; if your Cloudflare zone has an API Worker wildcard matching these paths, add route exceptions for these paths so Pages handles them. The root `_redirects` SPA fallback must not be used to bypass the Worker.

On Workers Free, set Pages **Settings → Runtime → Fail open / closed → Fail closed**. Otherwise exhausting the Functions quota can bypass authentication and serve raw assets. Do not use a cache rule that overrides the Worker's private/no-store response headers. See [Cloudflare routing and failure behavior](https://developers.cloudflare.com/pages/functions/routing/) and [advanced-mode deployment](https://developers.cloudflare.com/pages/functions/advanced-mode/).

Preview deployments need their own explicit origin and a separate test secret, or should remain unavailable (503). Production tokens only work at `NEWSLETTER_ORIGIN`. Retire any old unprotected deployments/aliases; protection cannot retroactively secure previously published static copies.

## 2. Install the Odoo 18 addon

The addon distribution is `odoo-addons/snabbb_newsletter_access/`. Its target in your Odoo project is `C:\Users\user\mrbur\snabbb_newsletter_access`. It depends on `mail` and `link_tracker`; it works with standard mail templates and the Email Marketing sending pipeline, using the outgoing server already configured in Odoo. It does not send mail on installation.

Commit/deploy the addon with your Odoo project, restart/update the app list, and install **Snabbb Newsletter Email Access**. In developer mode, open **Settings → Technical → Parameters → System Parameters** and add:

| Odoo key | Value |
| --- | --- |
| `snabbb_newsletter.origin` | `https://app.snabbb.com` (same as `NEWSLETTER_ORIGIN`) |
| `snabbb_newsletter.secret` | Same secret as `NEWSLETTER_LINK_SECRET` |
| `snabbb_newsletter.ttl_seconds` | `604800` for 7 days; optional, allowed range 60–2592000 |

Only opted-in emails containing the special placeholder are changed. Invalid configuration prevents those emails from sending; ordinary emails are unaffected. Existing outgoing server selection, recipients, unsubscribe links, and attachments remain with Odoo. For bulk mail, use the existing Email Marketing workflow so subscription/unsubscribe behavior is preserved.

## 3. Put this link on the Odoo email button/banner

In the email editor, select the button or linked banner and set its URL to **exactly**:

```text
https://newsletter.snabbb.invalid/snabbb-newsletter-link?campaign=newsletter-discover
```

This `.invalid` hostname is an intentional marker, not a domain to buy or deploy. Do not put a real token into the reusable email template. The addon replaces the marker in the HTML and plain-text email immediately before delivery. The editor preview cannot open this marker; send a test email through Odoo to see the actual URL.

For HTML email templates:

```html
<a href="https://newsletter.snabbb.invalid/snabbb-newsletter-link?campaign=newsletter-discover">
  Explore our newsletter
</a>
```

Use the same marker on multiple banner/button links if needed. Send one recipient per outgoing message, with no CC; Odoo Email Marketing handles individual messages for a mailing list. The addon rejects opted-in multi-recipient messages rather than sharing one link across recipients. Newsletter links bypass Odoo link shortening so tokens are issued at send time; other links retain normal tracking. This newsletter CTA will not appear as an Odoo tracked click.

Change the active campaign by updating all three places together: `src/content.js` → `campaignId`, Cloudflare → `NEWSLETTER_CAMPAIGN`, and the Odoo placeholder → `campaign`. Older campaign links will then be rejected. Rotating the shared secret on both servers revokes all previously issued links and asset cookies. Individual-link revocation is not implemented.

## 4. Verify before sending a campaign

Run local code checks from the superapp repository:

```sh
npm --prefix newsletter-landing test
npm --prefix newsletter-landing run build
npm run build
```

The tests cover forged/missing/expired links, wrong campaign/origin/purpose, direct asset requests, cookie isolation, encoded-path bypasses, missing config, Python-to-Worker signatures, the outgoing-mail hook, and link-shortening exclusions. The full build also checks the bundled Pages Worker against the actual emitted page/assets and the app homepage. The Python hook tests use an Odoo mock and do not prove live ORM/SMTP behavior. An Odoo-native test is also bundled for a test database: install/update with `--test-enable --test-tags /snabbb_newsletter_access --stop-after-init`.

For a real local Pages runtime check after the root build, start this emulator from the superapp root (all keys here are test-only):

```sh
npm exec --yes --package=wrangler@4 -- wrangler pages dev dist --ip 127.0.0.1 --port 8791 --local-protocol https --compatibility-date 2026-12-01 --binding NEWSLETTER_ORIGIN=https://127.0.0.1:8791 --binding NEWSLETTER_CAMPAIGN=newsletter-discover --binding NEWSLETTER_LINK_SECRET=local-runtime-test-secret-never-use-in-production --persist-to newsletter-landing/.wrangler/state
```

In another terminal run `npm --prefix newsletter-landing run test:pages`. This checks the actual Pages request/asset path, HTTPS cookie, denial cases, and normal app routes. It never sends email or deploys. The existing root `_redirects` catch-all may produce an ignored-loop warning in Wrangler; the Pages Worker serves the normal app routes independently.

Then send an Odoo test email to your own address and verify on the deployed Pages project:

1. The received button points to `https://app.snabbb.com/newsletter?token=...`, not `.invalid` or `/r/`.
2. Clicking it displays the page with all banners and media.
3. `/newsletter`, `/newsletter/`, and `/newsletter/index.html` without a token return the access message in both the same browser and an incognito window. The app homepage still works normally.
4. A copied image/script URL in incognito is blocked. Changing a character in the token is blocked.
5. The app CTA opens Snabbb with campaign tags and **without** the token.
6. Reopening the original link works until expiry. After expiry it is blocked.

`npm run dev` and `npm run preview` run Vite for visual work only and intentionally do not execute the Cloudflare Worker. They are not production access tests. No live email has been sent and no production configuration has been changed by the local checks.
