import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { activeTemplate, destinationUrl, loadPublishedCampaign, mergePublishedCampaign } from '../src/campaign-utils.js';
import { campaign } from '../src/content.js';

test('app links keep newsletter attribution without forwarding sensitive parameters', () => {
  const url = new URL(destinationUrl(campaign.appUrl, campaign.campaignId, 'footer', '?utm_campaign=december&token=secret&redirect=https://example.com'));
  assert.equal(url.origin, 'https://app.snabbb.com');
  assert.equal(url.searchParams.get('utm_campaign'), 'december');
  assert.equal(url.searchParams.get('utm_medium'), 'email');
  assert.equal(url.searchParams.get('utm_content'), 'footer');
  assert.equal(url.searchParams.has('token'), false);
  assert.equal(url.searchParams.has('redirect'), false);
  assert.throws(() => destinationUrl('javascript:alert(1)', 'x', 'y'));
});

test('published template campaign selects the active template and protects uploaded media', async () => {
  const published = {
    campaignId: 'newsletter-discover',
    activeTemplateId: 'template-2',
    templates: [
      { id: 'template-1', video: { src: '/uploads/one.mp4' }, signup: {} },
      { id: 'template-2', largeHeader: 'Published header', heading: 'Published heading', paragraph: 'Published paragraph', video: { src: '/uploads/two.mp4', poster: '/uploads/two.webp' }, signup: { heading: 'Join', buttonLabel: 'Sign up' } },
    ],
    footer: 'Published footer',
  };
  const merged = mergePublishedCampaign(campaign, published);
  assert.equal(merged.appUrl, campaign.appUrl);
  assert.equal(activeTemplate(merged).heading, 'Published heading');
  assert.equal(activeTemplate(merged).video.src, '/uploads/two.mp4');
  assert.equal(activeTemplate(merged).video.poster, '/uploads/two.webp');

  const requested = [];
  const loaded = await loadPublishedCampaign(campaign, async (url, options) => {
    requested.push({ url, options });
    return Response.json(published);
  });
  assert.equal(activeTemplate(loaded).id, 'template-2');
  assert.equal(requested[0].url, '/api/newsletter/campaign');
  assert.equal(requested[0].options.method, 'GET');
  assert.equal(requested[0].options.cache, 'no-store');
});

test('invalid or unavailable public campaign keeps the bundled fallback', async () => {
  assert.equal(mergePublishedCampaign(campaign, { activeTemplateId: 'missing', templates: [] }), campaign);
  assert.equal(mergePublishedCampaign(campaign, { activeTemplateId: 'template-1', templates: [{ id: 'template-1', video: { src: '' } }] }), campaign);
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await loadPublishedCampaign(campaign, async () => new Response('', { status: 503 })), campaign);
  } finally {
    console.warn = originalWarn;
  }
});

test('bundled fallback video exists and active template is valid', () => {
  const template = activeTemplate(campaign);
  assert.ok(template);
  assert.ok(existsSync(new URL(`../public/${template.video.src}`, import.meta.url)), `Missing ${template.video.src}`);
});

test('every static element queried by the page script exists in the document', () => {
  const script = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const document = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ids = [...script.matchAll(/\$\('#([^']+)'\)/g)].map((match) => match[1]);
  for (const id of new Set(ids)) assert.match(document, new RegExp(`id=["']${id}["']`), `Missing #${id}`);
});
