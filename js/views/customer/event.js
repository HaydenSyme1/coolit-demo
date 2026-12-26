// Event detail: releases, quantity and checkout.
import { html, icon, bindActions, money, openSheet, toast, emptyState, fmtDate, fmtTime } from '../../ui.js';
import * as store from '../../store.js';
import { nightPhoto } from '../../photos.js';
import { eventMeta } from './home.js';
import { partnerCard, openOffer, trackImpressions } from './offer.js';
import { idLine } from './entry.js';
import { installCard, openInstallGuide } from '../../install.js';

const MAX_QTY = 4;

export default function eventView(root, ctx) {
  let qty = 1;

  const render = () => {
    const e = store.eventById(ctx.params.id);
    if (!e) {
      root.innerHTML = String(emptyState('calendar', 'Event not found', 'This night may have finished or been removed.', html`<a href="#/" class="btn btn-glass">Back to events</a>`));
      return;
    }
    const s = store.getState();
    const current = store.currentTier(e);
    const door = store.doorTier(e);
    const left = current ? current.left ?? Infinity : 0; // customers only see exact numbers for the last 50
    const canReward = store.hasAccount() && s.loyalty.enabled && s.user.stamps >= s.loyalty.stampsForFreeEntry && !!current;
    const mine = store.liveTickets().filter((t) => t.eventId === e.id);
    const owned = mine.length;
    const canBuy = Math.max(0, MAX_QTY - mine.filter((t) => !t.reward).length); // 4 paid tickets each per night

    qty = Math.max(1, Math.min(qty, left, canBuy));

    root.innerHTML = String(html`
      <a href="#/" class="back-link">${icon('chevronLeft', 18)}Events</a>
      <div class="poster" style="--c:${e.color}">
        ${nightPhoto(e, 'poster-photo') || html`<div class="poster-art"><span>${e.title}</span></div>`}
        <span class="badge tint" style="--c:${e.color}">${e.tag}</span>
      </div>
      <h1 class="h1 ev-title">${e.title}</h1>
      ${eventMeta(e)}
      ${owned ? html`<a href="#/tickets" class="owned-banner glass-lite">${icon('ticket', 18)}You have ${owned} ticket${owned > 1 ? 's' : ''} for this night ${icon('chevronRight', 16)}</a>` : ''}
      <p class="ev-desc">${e.description}</p>

      <div class="card glass-lite lineup"><span class="eyebrow">Music & atmosphere</span><p>${e.lineup}</p></div>

      <div class="section-head"><h2 class="eyebrow">Ticket releases</h2></div>
      <div class="tiers">
        ${store.onlineTiers(e).map((t) => {
          const state = t.sold >= t.allocation ? 'sold' : t === current ? 'live' : 'next';
          return html`<div class="tier glass-lite ${state}">
            <span class="tier-dot"></span>
            <div class="tier-main">
              <b>${t.name}</b>
              <small>${state === 'sold' ? 'Sold out' : state === 'live' ? (left < 50 ? `Only ${left} left` : 'On sale now') : 'Unlocks when the release above sells out'}</small>
            </div>
            <span class="tier-price">${state === 'sold' ? html`<s>${money(t.price)}</s>` : money(t.price)}</span>
          </div>`;
        })}
        ${door ? html`<div class="tier glass-lite door"><span class="tier-dot"></span><div class="tier-main"><b>On the night</b><small>Pay on the door, subject to capacity</small></div><span class="tier-price">${money(door.price)}</span></div>` : ''}
      </div>
      ${idLine()}

      ${canReward ? html`<button class="reward-banner" data-action="reward">${icon('gift', 20)}<span><b>Use your free entry</b><small>You've collected ${s.user.stamps} stamps</small></span>${icon('chevronRight', 18)}</button>` : ''}

      <div class="buy-spacer"></div>
      <div class="buy-bar glass">
        ${current && !canBuy ? html`<div class="buy-total"><small>You have ${MAX_QTY} tickets</small><b>That’s the limit</b></div><a class="btn btn-glass" href="#/tickets">View tickets</a>`
        : current ? html`
          <div class="qty">
            <button class="icon-btn" data-action="dec" aria-label="Fewer" ${qty <= 1 ? 'disabled' : ''}>−</button>
            <span class="tabnum">${qty}</span>
            <button class="icon-btn" data-action="inc" aria-label="More" ${qty >= Math.min(left, canBuy) ? 'disabled' : ''}>+</button>
          </div>
          <div class="buy-total"><small>${current.name}</small><b>${money(current.price * qty)}</b></div>
          <button class="btn btn-primary btn-lg" data-action="checkout">${store.hasAccount() ? 'Checkout' : 'Get tickets'}</button>`
        : html`<div class="buy-total"><small>Online tickets</small><b>Sold out</b></div><span class="muted">Pay on the door${door ? ` · ${money(door.price)}` : ''}</span>`}
      </div>
    `);
  };

  // Buying needs an account: send new people to sign up, then straight back here.
  const needAccount = () => {
    if (store.hasAccount()) return false;
    ctx.navigate(`/welcome?next=${encodeURIComponent(`/event/${ctx.params.id}`)}`);
    return true;
  };

  const checkout = () => {
    if (needAccount()) return;
    const e = store.eventById(ctx.params.id);
    const tier = store.currentTier(e);
    if (!tier) return;
    const total = tier.price * qty;
    const v = store.venue(e.venueId);
    let step = 'review';
    let tickets = [];
    let error = '';
    const partners = store.partnersFor('checkout', e.venueId);
    const repName = store.activeRepRef()?.code || '';

    openSheet({
      render: () => {
        if (step === 'done') {
          trackImpressions(partners, `checkout-${tickets[0]?.id}`);
          return html`<div class="done">
            <div class="done-ico">${icon('check', 34)}</div>
            <h2 class="sheet-title center">You're going!</h2>
            <p class="muted center">${qty} × ${tier.name} for ${e.title}. Your ticket${qty > 1 ? 's are' : ' is'} in your wallet and ${qty > 1 ? 'work' : 'works'} offline.</p>
            <a class="btn btn-primary btn-block btn-lg" href="#/tickets/${tickets[0].id}" data-action="viewTicket">${icon('ticket', 20)}${tickets.length > 1 ? 'View tickets' : 'View ticket'}</a>
            ${installCard({ title: `Save your ticket${qty > 1 ? 's' : ''} to your Home Screen`, text: 'Add the Cool It app so your QR code is one tap away at the door, even with no signal.', closable: false, always: true })}
            ${partners.length ? html`<div class="section-head"><h3 class="eyebrow">Sort your night out</h3></div>
              <div class="offer-col">${partners.map((p) => partnerCard(p, { compact: true }))}</div>` : ''}
          </div>`;
        }
        return html`
          <h2 class="sheet-title">Checkout</h2>
          <p class="muted">${e.title} · ${fmtDate(e.start)} · ${fmtTime(e.start)} · ${v.name}</p>
          <div class="summary glass-lite">
            <div class="sum-row"><span>${qty} × ${tier.name}</span><span>${money(total)}</span></div>
            <div class="sum-row"><span>Booking fee</span><span class="green">Free</span></div>
            ${repName ? html`<div class="sum-row rep-row"><span>Promoter</span><span>${repName}</span></div>` : ''}
            <div class="sum-row total"><span>Total</span><span>${money(total)}</span></div>
          </div>
          ${idLine()}
          ${error ? html`<p class="pin-error">${error}</p>` : ''}
          <button class="btn btn-white btn-block btn-lg pay-btn" data-action="pay" ${step === 'paying' ? 'disabled' : ''}>
            ${step === 'paying' ? html`<span class="spinner dark"></span>Processing…` : html`${icon('bolt', 18)}Express pay`}
          </button>
          <button class="btn btn-glass btn-block" data-action="pay" ${step === 'paying' ? 'disabled' : ''}>Pay with card</button>
          <p class="hint center" style="margin-top:.9rem">${icon('lock', 12)} Test mode: no payment is taken, but your tickets are saved to your account. Card payments (Apple Pay, Google Pay & cards) come with Stripe.</p>`;
      },
      handlers: {
        async pay(el, ev, sheet) {
          step = 'paying'; error = ''; sheet.update();
          try {
            if (!store.hasAccount()) {
              store.signOut();
              sheet.close();
              ctx.navigate(`/welcome?mode=signin&next=${encodeURIComponent(`/event/${e.id}`)}`);
              return;
            }
            // Saved in the database (test checkout until Stripe), so it's on every device.
            tickets = await store.purchase(e.id, tier.id, qty);
            step = 'done';
          } catch (err) {
            step = 'review'; error = err.message;
            // The release changed while they were at checkout: refresh and show the current price.
            if (/sold out|isn’t on sale yet|not on sale/i.test(err.message)) {
              await store.refresh();
              const now = store.currentTier(store.eventById(e.id));
              sheet.close();
              toast(now ? `Prices have moved on: ${now.name} is now ${money(now.price)}. Tap Checkout to buy.` : 'Online tickets have sold out. You can still pay on the door.', 'info', 5000);
              return;
            }
          }
          sheet.update();
        },
        viewTicket(el, ev, sheet) { sheet.close(); ctx.navigate(`/tickets/${tickets[0].id}`); },
        install(el, ev, sheet) { sheet.close(); openInstallGuide(); },
        offer(el) { openOffer(el.dataset.id, e.venueId); },
      },
    });
  };

  const reward = () => {
    if (needAccount()) return;
    const e = store.eventById(ctx.params.id);
    openSheet({
      size: 'sheet-sm',
      render: () => html`
        <div class="done">
          <div class="done-ico gift">${icon('gift', 30)}</div>
          <h2 class="sheet-title center">Free entry to ${e.title}?</h2>
          <p class="muted center">This uses ${store.getState().loyalty.stampsForFreeEntry} of your stamps. Your free ticket goes straight to your wallet.</p>
          <div class="btn-row"><button class="btn btn-glass" data-action="__close">Not now</button><button class="btn btn-primary" data-action="confirm">Redeem</button></div>
        </div>`,
      handlers: {
        async confirm(el, ev, sheet) {
          try {
            const t = await store.redeemFreeEntry(e.id);
            sheet.close();
            toast('Free entry added to your wallet');
            ctx.navigate(`/tickets/${t.id}`);
          } catch (err) { toast(err.message, 'error'); }
        },
      },
    });
  };

  render();
  ctx.onChange(render);
  return bindActions(root, {
    inc: () => { qty++; render(); },
    dec: () => { qty--; render(); },
    checkout,
    reward,
  });
}
