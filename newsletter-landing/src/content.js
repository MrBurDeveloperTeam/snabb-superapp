// Safe bundled fallback used only when the published campaign API is unavailable.
export const campaign = {
  appUrl: 'https://app.snabbb.com',
  campaignId: 'newsletter-discover',
  activeTemplateId: 'template-1',
  templates: [
    {
      id: 'template-1',
      name: 'Template 1',
      layout: 'video-left',
      largeHeader: 'FREE Management Tools for Dental Clinics',
      largeHeaderColor: '#0F3D3B',
      largeHeaderHighlights: [],
      heading: 'Claim your free tools by watching the video',
      paragraph: 'Watch the video, then create your account to get started.',
      video: {
        src: './assets/newsletter-product-preview.mp4',
        poster: './assets/bur-detail.svg',
        alt: 'A preview of Snabbb management tools',
      },
      signup: { heading: 'Create your free account', buttonLabel: 'Sign up' },
    },
  ],
  footer: '© 2026 Snabbb. All rights reserved.',
};
