// Single ticket / voucher pass with QR code and nearby partner offers.
import { html, raw, icon, bindActions, relDay, fmtDate, fmtTime, fmtDateTime, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { nightPhoto, photoFor } from '../../photos.js';
import { qrSvg } from '../../qr.js';
import { partnerCard, openOffer, trackImpressions, resetImpressions } from './offer.js';
import { idCard } from './entry.js';

function qr(text) {
  try { return raw(qrSvg(text)); } catch { return html`<div class="qr-fallback">${text}</div>`; }
}

export default function ticket(root, ctx) {
  resetImpressions(`ticket-${ctx.params.id}`);

  const render = () => {
    const s = store.getState();
    const t = s.tickets.find((x) => x.id === ctx.params.id && x.userId === 'me');
    const v = s.vouchers.find((x) => x.id === ctx.params.id && x.userId === 'me');

    if (v) {
      root.innerHTML = String(html`
        <a href="#/tickets" class="back-link">${icon('chevronLeft', 18)}Tickets</a>
        <div class="big-pass glass" style="--c:var(--teal)">
          <div class="bp-head"><span class="eyebrow">Drink voucher</span><h1 class="h2">${v.label}</h1><p class="muted">Show at any Cool It bar</p></div>
          <div class="bp-qr ${v.redeemedAt ? 'used' : ''}">${qr(store.voucherPayload(v))}${v.redeemedAt ? html`<span class="used-stamp">Redeemed</span>` : ''}</div>
          <p class="bp-code tabnum">${v.code}</p>
        </div>`);
      return;
    }
    if (!t) {
      root.innerHTML = String(emptyState('ticket', 'Ticket not found', 'It may have been for a night that has finished.', html`<a href="#/tickets" class="btn btn-glass">Back to tickets</a>`));
      return;
    }

    const e = store.eventById(t.eventId);
    const venue = e ? store.venue(e.venueId) : null;
    const partners = e ? store.partnersFor('ticket', e.venueId) : [];
    const mapUrl = venue ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.name}, ${venue.address}`)}` : '#';
    // Several tickets for the same night: flick between them (each has its own QR for the door).
    const same = s.tickets.filter((x) => x.eventId === t.eventId && x.userId === 'me')
      .sort(store.ticketOrder);
    const pos = same.findIndex((x) => x.id === t.id);

    root.innerHTML = String(html`
      <a href="#/tickets" class="back-link">${icon('chevronLeft', 18)}Tickets</a>
      ${same.length > 1 ? html`<nav class="ticket-switch" aria-label="Your tickets for this night">
        <a class="ts-step tap ${pos > 0 ? '' : 'off'}" href="#/tickets/${same[Math.max(pos - 1, 0)].id}" aria-label="Previous ticket">${icon('chevronLeft', 18)}</a>
        <span class="ts-label">Ticket <b class="tabnum">${pos + 1}</b> of ${same.length}</span>
        <div class="ts-dots">${same.map((x, i) => html`<a href="#/tickets/${x.id}" class="ts-dot ${i === pos ? 'on' : ''} ${x.scannedAt ? 'used' : ''}" aria-label="Ticket ${i + 1}${x.scannedAt ? ' (used)' : ''}"></a>`)}</div>
        <a class="ts-step tap ${pos < same.length - 1 ? '' : 'off'}" href="#/tickets/${same[Math.min(pos + 1, same.length - 1)].id}" aria-label="Next ticket">${icon('chevronRight', 18)}</a>
      </nav>` : ''}
      <div class="big-pass glass ${photoFor(e) ? 'has-photo' : ''}" style="--c:${e ? e.color : 'var(--blue)'}">
        ${nightPhoto(e, 'bp-photo')}
        <div class="bp-head">
          <span class="eyebrow">${e ? relDay(e.start) : t.eventStart ? relDay(t.eventStart) : 'Past night'}</span>
          <h1 class="h2">${e ? e.title : t.eventTitle || 'Cool It night'}</h1>
          ${e ? html`<p class="muted">${venue.name} · ${fmtDate(e.start)} · doors ${fmtTime(e.start)}</p>` : ''}
        </div>
        <div class="bp-qr ${t.scannedAt || t.cancelled ? 'used' : ''}">
          ${qr(store.ticketPayload(t))}
          ${t.cancelled ? html`<span class="used-stamp">Cancelled</span>` : t.scannedAt ? html`<span class="used-stamp">Checked in</span>` : ''}
        </div>
        <p class="bp-code tabnum">${t.code}</p>
        <div class="bp-grid">
          <div><small>Name</small><b>${t.holder}</b></div>
          <div><small>Ticket</small><b>${t.tierName}</b></div>
          <div><small>Paid</small><b>${t.price ? `£${t.price.toFixed(2)}` : 'Free'}</b></div>
          <div><small>Status</small><b>${t.cancelled || (t.scannedAt ? `In at ${fmtTime(t.scannedAt)}` : 'Valid')}</b></div>
        </div>
        ${t.cancelled ? html`<p class="hint center">This ticket no longer works. Contact ${s.settings.orgName} about a refund if you paid for it.</p>` : html`<p class="hint center">Turn your brightness up at the door. Purchased ${fmtDateTime(t.purchasedAt)}.</p>`}
      </div>
      ${t.scannedAt || t.cancelled ? '' : idCard()}
      ${e ? html`<a class="btn btn-glass btn-block" href="${mapUrl}" target="_blank" rel="noopener">${icon('pin', 18)}Directions to ${venue.name}</a>` : ''}
      ${partners.length ? html`
        <div class="section-head"><h2 class="eyebrow">Before & after the night</h2><span class="faint" style="font-size:.75rem">Near ${venue.name}</span></div>
        <div class="offer-col">${partners.map((p) => partnerCard(p, { compact: true }))}</div>` : ''}
    `);
    trackImpressions(partners, `ticket-${ctx.params.id}`);
  };

  render();
  ctx.onChange(render);
  return bindActions(root, {
    offer: (el) => {
      const t = store.getState().tickets.find((x) => x.id === ctx.params.id);
      openOffer(el.dataset.id, t && store.eventById(t.eventId)?.venueId);
    },
  });
}
