// Campaign content: replace these illustrative examples with approved newsletter copy.
// Put JPG, PNG, WebP, or MP4 files in public/assets and reference them as ./assets/filename.
export const campaign = {
  appUrl: 'https://app.snabbb.com',
  campaignId: 'newsletter-discover',
  rotationMs: 6000,
  banners: [
    {
      id: '30-day-terms',
      title: 'Buy smarter, manage cash better — 30 days terms',
      cta: 'Explore on Snabbb',
      image: './assets/30-day-terms.png',
      imageAlt: 'Buy smarter, manage cash better. 30 days terms. Dental handpieces and burs in a beach scene.',
      imageOnly: true,
      theme: 'mint',
    },
    {
      id: 'buy-now-pay-later',
      title: 'Buy now, pay later — 30 days terms',
      cta: 'Explore on Snabbb',
      image: './assets/buy-now-pay-later.png',
      imageAlt: 'Buy now, pay later. 30 days terms. A Kaneiko handpiece and dental bur kit.',
      imageOnly: true,
      theme: 'mint',
    },
    {
      id: 'invoice-parcel-tracking',
      title: 'Find your invoice and parcel tracking at Snabbb',
      cta: 'Open Snabbb',
      image: './assets/invoice-parcel-tracking.png',
      imageAlt: 'Find your invoice and parcel tracking at Snabbb. A clinician checks her phone beside invoice and delivery illustrations.',
      imageOnly: true,
      theme: 'mint',
    },
  ],
  story: {
    eyebrow: 'BEYOND THE INBOX',
    title: 'Meet the details behind the kit.',
    description: 'Different shapes. A closer perspective. Explore the burs behind your newsletter highlight and continue to Snabbb for product details.',
    cta: 'Take a closer look on Snabbb',
    media: {
      type: 'video', // 'video' autoplays inline; 'image' displays a static image. Both use the description above.
      src: './assets/newsletter-product-preview.mp4',
      poster: './assets/bur-detail.svg',
      alt: 'Newsletter product video preview',
    },
  },
};
