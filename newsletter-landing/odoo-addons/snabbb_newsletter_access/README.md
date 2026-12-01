# Snabbb Newsletter Email Access (Odoo 18)

Install this addon, then set these administrator-only System Parameters:

- `snabbb_newsletter.origin`: `https://app.snabbb.com`, without a trailing slash or path. Links automatically target `/newsletter`.
- `snabbb_newsletter.secret`: the same random secret as the Pages runtime secret `NEWSLETTER_LINK_SECRET` (at least 32 bytes; never commit it).
- `snabbb_newsletter.ttl_seconds`: optional, defaults to `604800` (7 days), maximum `2592000` (30 days).

Set an Odoo email button/banner's link to:

```text
https://newsletter.snabbb.invalid/snabbb-newsletter-link?campaign=newsletter-discover
```

The placeholder is replaced immediately before the outgoing message is sent, through your existing outgoing mail server. It works with mail templates and Email Marketing. Send individual messages with one recipient and no CC; use Email Marketing for mailing lists. Unrelated mail is unchanged. This module does not send anything on installation.

The receiving access gate lives in the superapp repository's `newsletter-landing/server/access.js`, mounted by `public/_worker.js` at `/newsletter`. Its `NEWSLETTER_ORIGIN`, `NEWSLETTER_LINK_SECRET`, and `NEWSLETTER_CAMPAIGN` must match this configuration and the button campaign. Build/deploy the entire superapp's root `dist/` with the supplied `_routes.json` (no excluded routes), and configure Cloudflare to **fail closed** on Functions quota exhaustion. Full instructions are in the superapp's `newsletter-landing/EMAIL-ACCESS.md`.

Editor previews cannot open the placeholder; send yourself an actual Odoo test email after configuration. Newsletter CTA links bypass link shortening, while ordinary tracking/unsubscribe links retain Odoo behavior. Existing links that were already shortened should be replaced with the fresh placeholder in the editor before sending.

The plain landing URL remains blocked. Complete signed links can be copied/forwarded until expiry; they are bearer credentials, not proof of the visitor's identity. No login or account session is created. Rotating the shared secret in both services revokes all existing links. Never log tokens or secrets.

Odoo-native tests (no SMTP): install/update in a test database with `--test-enable --test-tags /snabbb_newsletter_access --stop-after-init`. The superapp repository also contains standalone Python contract tests and a Python-to-Cloudflare interoperability test.
