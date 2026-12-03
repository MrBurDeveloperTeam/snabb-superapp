import { campaign as bundledCampaign } from './content.js';
import { destinationUrl, loadPublishedCampaign, nextSlide, visibleBanners } from './campaign-utils.js';

async function start() {
  const campaign = await loadPublishedCampaign(bundledCampaign);

const $ = (selector) => document.querySelector(selector);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const destination = (placement) => destinationUrl(campaign.appUrl, campaign.campaignId, placement, window.location.search);

document.querySelectorAll('.app-link').forEach((link) => {
  link.href = destination(link.dataset.placement);
});
$('#year').textContent = new Date().getFullYear();

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function imageWithFallback(src, alt, className) {
  const image = element('img', className);
  image.src = src;
  image.alt = alt;
  image.width = 720;
  image.height = 440;
  image.addEventListener('error', () => {
    const fallback = element('span', 'media-fallback', 'See the full collection on Snabbb');
    image.replaceWith(fallback);
  }, { once: true });
  return image;
}

const banners = visibleBanners(campaign.banners);
const carousel = $('#carousel');
const slides = [];
let active = 0;
let paused = reducedMotion.matches;
let hovering = false;
let timer;
const rotationDuration = Math.max(4000, Number(campaign.rotationMs) || 6000);

banners.forEach((banner, index) => {
  const slide = element('a', `banner theme-${['mint', 'blue', 'peach'].includes(banner.theme) ? banner.theme : 'mint'}`);
  slide.href = destination(`banner-${banner.id}`);
  if (banner.imageOnly) slide.classList.add('banner-artwork');
  slide.setAttribute('aria-label', `${banner.title.replace(/\n/g, ' ')} — ${banner.cta} on Snabbb`);
  slide.inert = index !== 0;
  const copy = element('div', 'banner-copy');
  copy.append(element('p', 'eyebrow', banner.eyebrow), element('h3', '', banner.title), element('p', 'banner-description', banner.description));
  const visual = element('div', 'banner-visual');
  visual.append(imageWithFallback(banner.image, banner.imageAlt, 'banner-image'));
  if (banner.note) visual.append(element('span', 'illustration-note', banner.note));
  const bottom = element('div', 'banner-bottom');
  bottom.append(element('span', 'banner-cta', banner.cta), element('span', 'banner-hint', 'Go on, take a look'));
  if (!banner.imageOnly) slide.append(copy);
  slide.append(visual, bottom);
  $('#slides').append(slide);
  slides.push(slide);
});

function showSlide(index, announce = false, direction = 1) {
  const previous = active;
  active = index;
  slides.forEach((slide, i) => {
    slide.getAnimations().forEach((animation) => animation.cancel());
    slide.style.transform = `translateX(${i === active ? 0 : 100}%)`;
    slide.style.zIndex = i === active ? '2' : '0';
    slide.inert = i !== active;
    slide.setAttribute('aria-hidden', String(i !== active));
  });
  if (previous !== active && !reducedMotion.matches) {
    const options = { duration: 850, easing: 'cubic-bezier(.22, 1, .36, 1)' };
    slides[previous].style.zIndex = '1';
    slides[previous].animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-direction * 100}%)` }], options);
    slides[active].animate([{ transform: `translateX(${direction * 100}%)` }, { transform: 'translateX(0)' }], options);
  }
  if (announce) $('#slide-status').textContent = `Highlight ${active + 1} of ${slides.length}: ${banners[active].cta}`;
}

function syncRotation() {
  clearInterval(timer);
  timer = undefined;
  const focused = slides.some((slide) => slide.contains(document.activeElement));
  if (!paused && !hovering && !focused && !document.hidden && slides.length > 1) {
    timer = setInterval(() => showSlide(nextSlide(active, slides.length)), rotationDuration);
  }
}

carousel.addEventListener('mouseenter', () => { hovering = true; syncRotation(); });
carousel.addEventListener('mouseleave', () => { hovering = false; syncRotation(); });
carousel.addEventListener('focusin', syncRotation);
carousel.addEventListener('focusout', () => queueMicrotask(syncRotation));
document.addEventListener('visibilitychange', syncRotation);
if (slides.length) showSlide(0);
else {
  const emptyLink = element('a', 'empty-banner', 'Discover more on Snabbb');
  emptyLink.href = destination('banner-empty');
  $('#slides').append(emptyLink);
}
for (const [selector, direction] of [['#banner-previous', -1], ['#banner-next', 1]]) {
  const button = $(selector);
  button.hidden = slides.length < 2;
  button.addEventListener('click', () => {
    showSlide((active + direction + slides.length) % slides.length, true, direction);
    syncRotation();
  });
}
syncRotation();

const story = campaign.story;
$('#story-eyebrow').textContent = story.eyebrow;
$('#story-title').textContent = story.title;
$('#story-description').textContent = story.description;
$('#story-link').textContent = story.cta;
const media = $('#story-media');
if (story.media.type === 'video') {
  $('.story-card').classList.add('story-card-video');
  $('.story-body').hidden = true;
  media.classList.add('story-media-video');
  const video = element('video', 'story-inline-video');
  video.autoplay = true;
  video.loop = true;
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.controls = true;
  video.preload = 'auto';
  video.setAttribute('controlslist', 'nodownload');
  video.poster = story.media.poster || '';
  video.src = story.media.src;
  video.setAttribute('aria-label', story.media.alt);
  const videoToggle = element('button', 'story-video-toggle');
  videoToggle.type = 'button';
  videoToggle.setAttribute('aria-label', 'Pause video');
  videoToggle.setAttribute('data-playing', 'true');
  videoToggle.append(element('span', 'story-video-toggle-icon'));

  const syncVideoToggle = () => {
    const playing = !video.paused && !video.ended;
    videoToggle.dataset.playing = String(playing);
    videoToggle.setAttribute('aria-label', playing ? 'Pause video' : 'Play video');
  };
  videoToggle.addEventListener('click', () => {
    if (video.paused || video.ended) video.play().catch(() => {});
    else video.pause();
  });
  video.addEventListener('play', syncVideoToggle);
  video.addEventListener('pause', syncVideoToggle);
  video.addEventListener('ended', syncVideoToggle);
  video.addEventListener('error', () => {
    const fallback = imageWithFallback(story.media.poster || '', story.media.alt, 'story-image');
    videoToggle.remove();
    video.replaceWith(fallback);
  }, { once: true });
  media.append(video, videoToggle);
  video.play().catch(() => { /* Controls remain available if autoplay is blocked. */ });
} else {
  media.append(imageWithFallback(story.media.src, story.media.alt, 'story-image'));
}
reducedMotion.addEventListener('change', () => {
  paused = reducedMotion.matches;
  syncRotation();
});
}

void start();
