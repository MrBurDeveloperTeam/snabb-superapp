import { campaign as bundledCampaign } from './content.js';
import { activeTemplate, destinationUrl, loadPublishedCampaign } from './campaign-utils.js';

const $ = (selector) => document.querySelector(selector);

async function start() {
  const campaign = await loadPublishedCampaign(bundledCampaign);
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

  $('#large-header').textContent = template.largeHeader;
  $('#template-heading').textContent = template.heading;
  $('#template-paragraph').textContent = template.paragraph;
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
