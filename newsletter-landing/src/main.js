import { campaign } from './content.js';
import { destinationUrl, nextSlide, visibleBanners } from './campaign-utils.js';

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
const dots = [];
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
  const dot = element('button', 'slide-dot');
  dot.type = 'button';
  dot.setAttribute('aria-label', `Show highlight ${index + 1}: ${banner.cta}`);
  dot.setAttribute('aria-pressed', String(index === 0));
  dot.addEventListener('click', () => {
    showSlide(index, true);
    syncRotation();
  });
  $('#slide-dots').append(dot);
  dots.push(dot);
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
  dots.forEach((dot, i) => dot.setAttribute('aria-pressed', String(i === active)));
  $('#slide-counter').textContent = `${active + 1} / ${slides.length}`;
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
$('#carousel-controls').hidden = slides.length < 2;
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
$('#story-cta').textContent = story.cta;
const media = $('#story-media');
let video;
if (story.media.type === 'video') {
  video = element('video', 'story-image');
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.poster = story.media.poster || '';
  video.src = story.media.src;
  video.setAttribute('aria-label', story.media.alt);
  // Media is a preview within the link; the whole panel opens Snabbb.
  video.addEventListener('error', () => {
    video.replaceWith(imageWithFallback(story.media.poster || '', story.media.alt, 'story-image'));
    if (videoToggle) videoToggle.hidden = true;
  }, { once: true });
  media.append(video);
} else {
  media.append(imageWithFallback(story.media.src, story.media.alt, 'story-image'));
}
media.append(element('span', 'media-label', story.media.label), element('span', 'media-caption', story.media.caption));

let videoToggle;
let videoPaused = reducedMotion.matches;
async function syncVideo() {
  if (!video) return;
  if (videoPaused || document.hidden) video.pause();
  else {
    try { await video.play(); } catch { videoPaused = true; }
  }
  videoToggle.textContent = videoPaused ? 'Play preview' : 'Pause preview';
}
if (video) {
  videoToggle = element('button', 'video-toggle', 'Pause preview');
  videoToggle.type = 'button';
  videoToggle.addEventListener('click', () => { videoPaused = !videoPaused; syncVideo(); });
  // A sibling control avoids nesting a button inside the clickable media link.
  $('#story-link').after(videoToggle);
  document.addEventListener('visibilitychange', syncVideo);
  syncVideo();
}
reducedMotion.addEventListener('change', () => {
  paused = reducedMotion.matches;
  videoPaused = reducedMotion.matches;
  syncRotation();
  syncVideo();
});
