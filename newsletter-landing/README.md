# Snabbb newsletter landing page

A landing page at `https://app.snabbb.com/newsletter` for visitors arriving from an Odoo email newsletter. The main Cloudflare Pages Worker verifies signed email links before serving the page or its assets. The main build includes this page under `dist/newsletter/`; the React app's routes and authentication remain independent.

See [EMAIL-ACCESS.md](./EMAIL-ACCESS.md) for Cloudflare settings, the Odoo addon, and the exact link to paste into your email editor. The code is implemented locally; installing the addon and configuring/deploying Cloudflare are separate steps.

## Run locally

From `snabb-superapp` (uses the already installed Vite dependency):

```sh
npm --prefix newsletter-landing run dev
```

Open http://127.0.0.1:3010/newsletter/. If using this folder independently, run `npm install` inside it first. Vite dev and preview are local visual previews only: they do not execute the Cloudflare access Worker. Do not publish or expose these servers. Use the deployed Pages project to verify the complete email-access flow. Tests require Node.js 22+ and Python 3 (available as `python`).

```sh
npm --prefix newsletter-landing test
npm --prefix newsletter-landing run build
npm --prefix newsletter-landing run preview
```

The standalone command above checks the newsletter artifact in `newsletter-landing/dist/`. For deployment, run **`npm run build` from the superapp root** and deploy the root **`dist/`** to the existing app Pages project. `scripts/build-newsletter.mjs` includes the page and bundles the access gate into `dist/_worker.js`. Do not deploy `newsletter-landing/dist/` on its own: it is only a static intermediate artifact and has no access protection. Configure the existing Pages project's runtime using EMAIL-ACCESS.md.

## Update a newsletter

Published content is loaded at runtime from the newsletter dashboard. Set the Cloudflare Pages variable `NEWSLETTER_DASHBOARD_ORIGIN` to the dashboard service's HTTPS origin (for example, `https://newsletter-admin.example.com`). The protected Worker fetches `/api/public/campaign` from that service and proxies its `/uploads/*` media through the signed newsletter session. Responses are not cached, so **Publish changes** is reflected on the next landing-page load without rebuilding.

`src/content.js` remains the bundled fallback used when the dashboard service is unavailable. Rebuild after changing fallback content.

- `appUrl`: destination for all campaign links; currently `https://app.snabbb.com`.
- `campaignId`: campaign name; keep it identical to Cloudflare's `NEWSLETTER_CAMPAIGN` and the email placeholder's `campaign` value.
- `rotationMs`: banner interval in milliseconds (minimum 4 seconds).
- `banners`: one to three banners, each with copy, image, accessible image description, CTA, and theme (`mint`, `blue`, `peach`). Additional entries are ignored. Zero entries shows a usable app link.
- `story`: right-column headline, expanded newsletter copy, CTA, and media.

Put approved campaign images/videos in `public/assets/`. JPG, PNG, WebP, SVG and browser-supported MP4/WebM files work. Replace the sample bur illustrations and sample copy with actual campaign assets before sending the newsletter; these are illustrations, not photographs or specifications of an actual product. The supplied logos are copied from the parent application's assets. Google Fonts loads Open Sans for all page text; local system fonts are the fallback.

To use a video preview:

```js
media: {
  type: 'video',
  src: './assets/newsletter-video.mp4',
  poster: './assets/newsletter-poster.jpg',
  alt: 'A silent product preview of the featured bur kit',
  label: 'PRODUCT SPOTLIGHT',
  caption: 'Video preview',
}
```

Video stories show their poster as a cover with a clear play button. Selecting it opens a compact modal player with native controls for play/pause, seeking, volume, and fullscreen; closing the modal pauses playback. The separate story CTA opens the app, so using the player never triggers navigation. Use footage that makes sense without audio and include its important information in the story text. Failed videos show an in-player error while the cover and card copy remain usable.

## Behavior

- A full-width banner carousel above the newsletter media and details on desktop and mobile. The banner frame preserves each complete image without cropping and keeps a stable height during rotation.
- Each visible banner links to the app. The detail panel keeps the video player interactive and uses a separate CTA link for the app.
- Up to three banners automatically swipe every six seconds. Rotation pauses while the mouse is over the carousel, a banner link has keyboard focus, or the tab is hidden. Moving the mouse away resumes rotation after a fresh six-second interval. There is no Pause button. Inactive slides are excluded from keyboard navigation and screen readers. Reduced-motion preference disables autoplay and animation.
- Email `utm_source`, `utm_medium`, `utm_campaign`, and `utm_term` carry through. `utm_content` records the clicked panel. Unrelated query parameters, tokens, and arbitrary redirect destinations are never forwarded to the app. No analytics scripts are added. The access Worker issues a 30-minute secure, HTTP-only cookie for assets only; it never unlocks the plain page URL.
- In Odoo, use the placeholder `https://newsletter.snabbb.invalid/snabbb-newsletter-link?campaign=newsletter-discover` as the email banner/button link. The addon replaces it at send time with the actual hosted URL and a signed, expiring token. The plain hosted URL is intentionally blocked.
- The admin-dashboard suggestion in the sketch is not part of this implementation. Content updates currently use the configuration file; a shared authenticated editor would require a separately scoped backend and permissions.

## Visual direction

The page preserves Snabbb's teal palette and uses Open Sans throughout. The mint product panel and dark teal close-up illustrate the same subject at two scales. `src/styles.css` owns this standalone page's tokens. Native links/buttons, visible focus, image dimensions, responsive layout, motion controls, and fallback content support accessible browsing.
