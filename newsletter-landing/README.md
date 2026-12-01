# Snabbb newsletter landing page

A separate, independently built landing page for visitors arriving from an email newsletter. The main superapp is not modified.

## Run locally

From `snabb-superapp` (uses the already installed Vite dependency):

```sh
npm --prefix newsletter-landing run dev
```

Open http://127.0.0.1:3010. If using this folder independently, run `npm install` inside it first.

```sh
npm --prefix newsletter-landing test
npm --prefix newsletter-landing run build
npm --prefix newsletter-landing run preview
```

The production files are in `newsletter-landing/dist/`. Deploy that directory to a static host and use its public URL in your email newsletter. This implementation has not been deployed. Its separate Vite config avoids the main app's auth, worker, build hooks, and assets. Relative asset paths allow hosting at a domain root or a subdirectory.

## Update a newsletter

Edit `src/content.js`. This is the single campaign-content source; rebuild after editing.

- `appUrl`: destination for all campaign links; currently `https://app.snabbb.com`.
- `campaignId`: default analytics campaign name.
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

Videos are muted, loop inline, and have a separate pause/play control. The preview itself remains a link into the app, as requested. Use footage that makes sense without audio and include its important information in the story text. Reduced-motion users see the poster until they choose Play. Failed videos fall back to the poster; failed images show an app-link message while retaining the card copy.

## Behavior

- A full-width banner carousel above the newsletter media and details on desktop and mobile. The banner frame preserves each complete image without cropping and keeps a stable height during rotation.
- Entire visible banner and entire detail panel are semantic links to the app. Carousel navigation and pause controls only control the carousel.
- Up to three banners automatically swipe every six seconds. Rotation pauses while the mouse is over the carousel, a banner link has keyboard focus, or the tab is hidden. Moving the mouse away resumes rotation after a fresh six-second interval. There is no Pause button. Inactive slides are excluded from keyboard navigation and screen readers. Reduced-motion preference disables autoplay and animation.
- Email `utm_source`, `utm_medium`, `utm_campaign`, and `utm_term` carry through. `utm_content` records the clicked panel. Unrelated query parameters, tokens, and arbitrary redirect destinations are never forwarded. No cookies, analytics scripts, authentication, or database are required.
- To send a campaign, link the email banner/CTA to the hosted landing URL, e.g. `https://YOUR-LANDING-HOST/?utm_source=newsletter&utm_medium=email&utm_campaign=bur-kit`.
- The admin-dashboard suggestion in the sketch is not part of this implementation. Content updates currently use the configuration file; a shared authenticated editor would require a separately scoped backend and permissions.

## Visual direction

The page preserves Snabbb's teal palette and uses Open Sans throughout. The mint product panel and dark teal close-up illustrate the same subject at two scales. `src/styles.css` owns this standalone page's tokens. Native links/buttons, visible focus, image dimensions, responsive layout, motion controls, and fallback content support accessible browsing.
