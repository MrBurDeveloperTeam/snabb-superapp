import test from 'node:test';
import assert from 'node:assert/strict';
import { destinationUrl, loadPublishedCampaign, mergePublishedCampaign, nextSlide, visibleBanners } from '../src/campaign-utils.js';
import { campaign } from '../src/content.js';
import { existsSync, readFileSync } from 'node:fs';

test('all placements go to the configured app with newsletter attribution', () => {
  for (const placement of [...campaign.banners.map((banner) => `banner-${banner.id}`), 'newsletter-detail', 'header', 'footer-cta']) {
    const url = new URL(destinationUrl(campaign.appUrl, campaign.campaignId, placement));
    assert.equal(url.origin, 'https://app.snabbb.com');
    assert.equal(url.searchParams.get('utm_medium'), 'email');
    assert.equal(url.searchParams.get('utm_content'), placement);
  }
});

test('email tags are preserved; arbitrary destinations and sensitive parameters are not forwarded', () => {
  const url = new URL(destinationUrl(campaign.appUrl, 'default', 'newsletter-detail', '?utm_campaign=november&utm_source=mailchimp&utm_medium=email&token=secret&redirect=https://example.com&utm_content=old'));
  assert.equal(url.searchParams.get('utm_campaign'), 'november');
  assert.equal(url.searchParams.get('utm_source'), 'mailchimp');
  assert.equal(url.searchParams.get('utm_content'), 'newsletter-detail');
  assert.equal(url.searchParams.has('token'), false);
  assert.equal(url.searchParams.has('redirect'), false);
  assert.throws(() => destinationUrl('javascript:alert(1)', 'x', 'y'));
});

test('carousel supports zero, one, and at most three banners and wraps', () => {
  assert.deepEqual(visibleBanners(undefined), []);
  assert.deepEqual(visibleBanners([]), []);
  assert.deepEqual(visibleBanners([1]), [1]);
  assert.deepEqual(visibleBanners([1, 2, 3, 4]), [1, 2, 3]);
  assert.equal(nextSlide(2, 3), 0);
  assert.equal(nextSlide(0, 1), 0);
  assert.equal(nextSlide(0, 0), 0);
});

test('published dashboard content replaces bundled content and protects uploaded media paths', async () => {
  const published = {
    campaignId: 'newsletter-discover',
    rotationMs: 9000,
    banners: [{ id: 'new', title: 'New banner', cta: 'Open', image: '/uploads/new-banner.png', imageAlt: 'New banner', imageOnly: true, theme: 'blue' }],
    story: { eyebrow: 'LATEST', title: 'New story', description: 'Updated', cta: 'Read', media: { type: 'video', src: '/uploads/story.mp4', poster: '/uploads/poster.webp', alt: 'Story video' } },
  };
  const merged = mergePublishedCampaign(campaign, published);
  assert.equal(merged.appUrl, campaign.appUrl);
  assert.equal(merged.rotationMs, 9000);
  assert.equal(merged.banners[0].image, './uploads/new-banner.png');
  assert.equal(merged.story.media.src, './uploads/story.mp4');
  assert.equal(merged.story.media.poster, './uploads/poster.webp');

  const requested = [];
  const loaded = await loadPublishedCampaign(campaign, async (url, options) => {
    requested.push({ url, options });
    return new Response(JSON.stringify(published), { headers: { 'Content-Type': 'application/json' } });
  });
  assert.equal(loaded.banners[0].id, 'new');
  assert.equal(requested[0].url, './campaign.json');
  assert.equal(requested[0].options.cache, 'no-store');
});

test('dashboard store response uses the published campaign rather than the draft', () => {
  const store = {
    draft: { banners: [], story: { media: { type: 'image', src: './assets/draft.png' } } },
    published: {
      campaignId: 'published-campaign',
      banners: [{ id: 'live', image: 'https://cdn.example.test/live.jpg' }],
      story: { media: { type: 'image', src: 'https://cdn.example.test/story.jpg' } },
    },
  };
  const merged = mergePublishedCampaign(campaign, store);
  assert.equal(merged.campaignId, 'published-campaign');
  assert.equal(merged.banners[0].id, 'live');
  assert.equal(merged.story.media.src, 'https://cdn.example.test/story.jpg');
});

test('campaign loader keeps the bundled campaign when the dashboard is unavailable', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await loadPublishedCampaign(campaign, async () => new Response('', { status: 503 })), campaign);
  } finally {
    console.warn = originalWarn;
  }
});

test('bundled campaign media exists and slide IDs are unique', () => {
  const sources = [...campaign.banners.map((banner) => banner.image), campaign.story.media.src];
  for (const src of sources) assert.ok(existsSync(new URL(`../public/${src}`, import.meta.url)), `Missing ${src}`);
  assert.equal(new Set(campaign.banners.map((banner) => banner.id)).size, campaign.banners.length);
});

test('every static element queried by the page script exists in the document', () => {
  const script = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const document = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ids = [...script.matchAll(/\$\('#([^']+)'\)/g)].map((match) => match[1]);
  for (const id of new Set(ids)) assert.match(document, new RegExp(`id=["']${id}["']`), `Missing #${id}`);
});
