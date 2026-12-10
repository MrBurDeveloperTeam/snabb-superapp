const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term'];

function publishedCampaignUrl(pathname = '/landing/', search = '') {
  const path = pathname.startsWith('/newsletter')
    ? '/newsletter/campaign.json'
    : '/landing/campaign.json';
  const incoming = new URLSearchParams(search);
  const params = new URLSearchParams({
    country: incoming.get('country') || 'my',
  });
  const locale = incoming.get('locale');
  if (locale) params.set('locale', locale);
  return `${path}?${params}`;
}

function protectedMediaPath(value) {
  if (typeof value !== 'string') return '';
  return value;
}

function isTemplateCampaign(value) {
  const active = value?.templates?.find((template) => template?.id === value.activeTemplateId);
  return Boolean(
    value &&
    typeof value.activeTemplateId === 'string' &&
    Array.isArray(value.templates) &&
    active &&
    typeof active.largeHeader === 'string' && active.largeHeader &&
    typeof active.heading === 'string' && active.heading &&
    typeof active.paragraph === 'string' && active.paragraph &&
    typeof active.video?.src === 'string' && active.video.src &&
    typeof active.signup?.heading === 'string' && active.signup.heading &&
    typeof active.signup?.buttonLabel === 'string' && active.signup.buttonLabel,
  );
}

export function activeTemplate(campaign) {
  return campaign.templates.find((template) => template.id === campaign.activeTemplateId);
}

export function mergePublishedCampaign(fallback, published) {
  // Tolerate the old store wrapper during rollout, while preferring the public
  // endpoint's direct published-campaign response.
  const live = published?.published || published?.published_campaign || published?.publishedCampaign || published;
  if (!isTemplateCampaign(live)) return fallback;

  return {
    ...live,
    appUrl: fallback.appUrl,
    templates: live.templates.map((template) => ({
      ...template,
      video: {
        ...template.video,
        src: protectedMediaPath(template.video?.src),
        poster: protectedMediaPath(template.video?.poster),
      },
    })),
  };
}

export async function loadPublishedCampaign(
  fallback,
  fetchImpl = fetch,
  pathname = '/landing/',
  search = '',
) {
  try {
    const response = await fetchImpl(publishedCampaignUrl(pathname, search), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Campaign request failed (${response.status})`);
    return mergePublishedCampaign(fallback, await response.json());
  } catch (error) {
    console.warn('[newsletter] Published campaign unavailable; using bundled fallback.', error);
    return fallback;
  }
}

export function destinationUrl(appUrl, campaignId, placement, search = '') {
  const url = new URL(appUrl);
  if (url.protocol !== 'https:') throw new Error('The app destination must use HTTPS.');
  const incoming = new URLSearchParams(search);
  const defaults = { utm_source: 'newsletter', utm_medium: 'email', utm_campaign: campaignId };
  for (const key of campaignKeys) {
    const value = incoming.get(key) || defaults[key];
    if (value) url.searchParams.set(key, value.slice(0, 200));
  }
  url.searchParams.set('utm_content', placement);
  return url.href;
}
