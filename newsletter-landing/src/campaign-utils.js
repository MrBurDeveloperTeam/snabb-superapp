const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term'];

const publishedCampaignPath = './campaign.json';

function protectedMediaPath(value) {
  if (typeof value !== 'string') return '';
  // Dashboard uploads live outside the landing build. Route them back through
  // the newsletter access Worker so only a signed newsletter visit can read
  // them. Bundled ./assets and absolute HTTPS media keep their existing URLs.
  return value.startsWith('/uploads/') ? `.${value}` : value;
}

export function mergePublishedCampaign(fallback, published) {
  const live = published?.published || published;
  if (!live || !Array.isArray(live.banners) || !live.story?.media) return fallback;
  return {
    ...fallback,
    ...live,
    appUrl: fallback.appUrl,
    banners: live.banners.map((banner) => ({
      ...banner,
      image: protectedMediaPath(banner.image),
    })),
    story: {
      ...fallback.story,
      ...live.story,
      media: {
        ...fallback.story.media,
        ...live.story.media,
        src: protectedMediaPath(live.story.media.src),
        poster: protectedMediaPath(live.story.media.poster),
      },
    },
  };
}

export async function loadPublishedCampaign(fallback, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(publishedCampaignPath, {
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
  // Attribute the clicked panel without forwarding arbitrary query parameters or tokens.
  url.searchParams.set('utm_content', placement);
  return url.href;
}

export function visibleBanners(banners) {
  return Array.isArray(banners) ? banners.slice(0, 3) : [];
}

export function nextSlide(index, count) {
  return count > 0 ? (index + 1) % count : 0;
}
