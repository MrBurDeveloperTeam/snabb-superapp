import test from 'node:test';
import assert from 'node:assert/strict';
import { destinationUrl, nextSlide, visibleBanners } from '../src/campaign-utils.js';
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
