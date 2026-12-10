import { campaign as bundledCampaign } from './content.js';
import { activeTemplate, destinationUrl, loadPublishedCampaign } from './campaign-utils.js';
import { renderParagraphRichText } from './rich-text.js';

const $ = (selector) => document.querySelector(selector);
const validColor = (value) => /^#[0-9A-F]{6}$/i.test(value || '');

function renderLargeHeader(element, template) {
  const text = template.largeHeader;
  const baseColor = validColor(template.largeHeaderColor) ? template.largeHeaderColor : '#0F3D3B';
  const highlights = Array.isArray(template.largeHeaderHighlights)
    ? template.largeHeaderHighlights.filter((highlight) => (
      Number.isInteger(highlight?.start) && Number.isInteger(highlight?.end) &&
      highlight.start >= 0 && highlight.end > highlight.start && highlight.end <= text.length &&
      validColor(highlight.color)
    ))
    : [];
  const boundaries = [...new Set([0, text.length, ...highlights.flatMap((highlight) => [highlight.start, highlight.end])])]
    .sort((left, right) => left - right);
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index];
    const end = boundaries[index + 1];
    const highlight = [...highlights].reverse().find((item) => item.start <= start && item.end >= end);
    const segment = document.createElement('span');
    segment.textContent = text.slice(start, end);
    segment.style.color = highlight?.color || baseColor;
    fragment.append(segment);
  }
  element.replaceChildren(fragment);
}

async function start() {
  const campaign = await loadPublishedCampaign(
    bundledCampaign,
    fetch,
    window.location.pathname,
    window.location.search,
  );
  const template = activeTemplate(campaign);
  const destination = (placement) => destinationUrl(
    campaign.appUrl,
    campaign.campaignId,
    placement,
    window.location.search,
  );

  document.querySelectorAll('.app-link').forEach((link) => {
    link.href = destination(link.dataset.placement);
  });

  renderLargeHeader($('#large-header'), template);
  $('#template-heading').textContent = template.heading;
  renderParagraphRichText($('#template-paragraph'), template.paragraph);
  $('#signup-heading').textContent = template.signup.heading;
  $('#signup-button').textContent = template.signup.buttonLabel;
  $('#footer-copy').textContent = campaign.footer;

  const video = $('#template-video');
  video.src = template.video.src;
  video.poster = template.video.poster || '';
  video.setAttribute('aria-label', template.video.alt || template.heading);
  video.addEventListener('error', () => {
    video.hidden = true;
    $('#video-fallback').hidden = false;
  }, { once: true });
}

void start();
