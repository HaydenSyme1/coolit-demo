// Photos for each weekly night, from Cool It's own Instagram pages.
// To change one: replace images/<key>.jpg (wide) and images/<key>-thumb.jpg (small, near-square),
// then bump VERSION in sw.js so phones fetch the new file. A night with no photo keeps its colour design.
import { html } from './ui.js';

const NIGHTS = new Set(['moda', 'skint', 'wlw', 'antics', 'groove', 'space']);

/** Path to a night's photo, or '' if it has none. */
export const photoFor = (e, thumb = false) => (NIGHTS.has(e?.seriesKey) ? `images/${e.seriesKey}${thumb ? '-thumb' : ''}.jpg` : '');

/** The photo as an image tag, or '' if the night has none. Decorative: the night's name is always beside it. */
export const nightPhoto = (e, cls, { thumb = false } = {}) => {
  const src = photoFor(e, thumb);
  return src ? html`<img class="${cls}" src="${src}" alt="" decoding="async">` : '';
};

/** Crowd photo that fades out behind the top of the first screens people see. */
export const crowdBackdrop = () => html`<div class="crowd-top" aria-hidden="true"><img src="images/welcome.jpg" alt="" decoding="async"></div>`;
