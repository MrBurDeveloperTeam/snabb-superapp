const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term'];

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
