// Partner (advertiser) offer cards and detail sheet, shared by customer screens.
import { html, icon, openSheet, toast } from '../../ui.js';
import * as store from '../../store.js';

const seen = new Set();

/** Count an impression once per partner per screen visit. */
export function trackImpressions(partners, screenKey) {
  for (const p of partners) {
    const k = `${screenKey}:${p.id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    store.trackPartner(p.id, 'impression');
  }
}
export const resetImpressions = (screenKey) => { for (const k of [...seen]) if (k.startsWith(`${screenKey}:`)) seen.delete(k); };

export function partnerCard(p, { compact = false } = {}) {
  return html`<button class="offer-card glass ${compact ? 'compact' : ''}" data-action="offer" data-id="${p.id}" style="--c:${p.color}">
    <span class="offer-emoji">${p.emoji}</span>
    <span class="offer-text">
      <small>${p.name}${p.walkMins ? html` · ${p.walkMins} min walk` : ''}</small>
      <b>${p.offer}</b>
    </span>
    <span class="sponsored">Sponsored</span>
  </button>`;
}

export function openOffer(id, venueId) {
  const p = store.getState().partners.find((x) => x.id === id);
  if (!p) return;
  store.trackPartner(p.id, 'click');
  const v = store.venue(venueId || p.venueIds[0]);
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} near ${v.name} Liverpool`)}`;
  openSheet({
    size: 'sheet-sm',
    render: () => html`
      <div class="offer-sheet" style="--c:${p.color}">
        <div class="offer-hero"><span>${p.emoji}</span></div>
        <span class="badge">Sponsored partner</span>
        <h2 class="sheet-title center">${p.offer}</h2>
        <p class="muted center">${p.name} · ${p.category}${p.walkMins ? html` · ${p.walkMins} min from ${v.name}` : ''}</p>
        <div class="offer-code glass-lite">
          <small>Show this code at the counter</small>
          <b>${p.code}</b>
        </div>
        <div class="btn-row">
          <button class="btn btn-glass" data-action="copy">${icon('copy', 18)}Copy code</button>
          <a class="btn btn-primary" href="${mapUrl}" target="_blank" rel="noopener">${icon('pin', 18)}Directions</a>
        </div>
        <p class="hint center" style="margin-top:1rem">Offers are provided by our partners. Cool It Events isn't responsible for third-party products.</p>
      </div>`,
    handlers: {
      async copy() {
        try { await navigator.clipboard.writeText(p.code); toast('Code copied'); } catch { toast(p.code); }
      },
    },
  });
}
