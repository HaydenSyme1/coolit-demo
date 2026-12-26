// Customer home: next event hero, loyalty progress, partner offers and the week's lineup.
import { html, icon, bindActions, money, relDay, fmtTime, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { nightPhoto, photoFor } from '../../photos.js';
import { partnerCard, openOffer, trackImpressions, resetImpressions } from './offer.js';
import { installCard, openInstallGuide, dismissInstall } from '../../install.js';

export function availability(e) {
  const left = store.remainingPct(e);
  const current = store.currentTier(e);
  const low = left < 0.25;
  return html`<div class="avail">
    <div class="avail-labels">
      <span>${current ? current.name : 'Online sold out'}</span>
      <span class="${low ? 'urgent' : 'ok'}">${current ? (low ? 'Selling fast' : `${Math.round(left * 100)}% left`) : 'Pay on the door'}</span>
    </div>
    <div class="progress ${low ? 'warn' : ''}"><i style="width:${Math.max(4, left * 100)}%"></i></div>
  </div>`;
}

/** Later weeks of the same night, as small date buttons that open that week's tickets. */
function laterDates(later, label = true) {
  if (!later.length) return '';
  return html`<div class="later-dates">${label ? html`<span class="faint">Also</span>` : ''}${later.map((w) => html`<button class="later-date" data-action="open" data-id="${w.id}"
    aria-label="Tickets for ${w.title} on ${new Date(w.start).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}">${new Date(w.start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</button>`)}</div>`;
}

export function eventMeta(e) {
  const v = store.venue(e.venueId);
  return html`<p class="meta">${icon('pin', 15)}${v.name}</p>
    <p class="meta">${icon('calendar', 15)}${relDay(e.start)} · ${fmtTime(e.start)} – ${fmtTime(e.end)}</p>`;
}

export default function home(root, ctx) {
  resetImpressions('home');

  const render = () => {
    const s = store.getState();
    const events = store.upcomingEvents();
    // One entry per weekly night (the next date), with its later weeks as extra dates.
    const nights = [];
    for (const e of events) {
      const n = e.seriesKey && nights.find((x) => x.next.seriesKey === e.seriesKey);
      if (n) n.later.push(e); else nights.push({ next: e, later: [] });
    }
    const [heroNight, ...rest] = nights;
    const weekAway = Date.now() + 7 * 86400000;
    const thisWeek = rest.filter((n) => new Date(n.next.start).getTime() < weekAway);
    const comingUp = rest.filter((n) => new Date(n.next.start).getTime() >= weekAway);
    const hero = heroNight?.next;
    const target = s.loyalty.stampsForFreeEntry;
    const stamps = Math.min(s.user.stamps, target);
    const partners = store.partnersFor('home');
    if (hero) partners.sort((a, b) => Number(b.venueIds.includes(hero.venueId)) - Number(a.venueIds.includes(hero.venueId)));

    root.innerHTML = String(html`
      <section class="greet">
        <p class="eyebrow">${s.settings.city} student nights</p>
        <h1 class="h1">${store.hasAccount() ? `Hey ${s.user.name.split(' ')[0]}` : 'What’s on this week'}</h1>
      </section>

      ${installCard()}

      ${!store.hasAccount() ? html`
      <a href="#/welcome?next=%2F" class="card glass signup-card tap">
        <span class="signup-ico">${icon('user', 20)}</span>
        <div class="lm-text"><b>Create your free account</b><small>Buy tickets in seconds${s.loyalty.enabled ? `, and get free entry after ${target} nights out` : ''}.</small></div>
        ${icon('chevronRight', 18, 'faint')}
      </a>` : s.loyalty.enabled ? html`
      <a href="#/rewards" class="card glass loyalty-mini tap">
        <div class="lm-stamps">${Array.from({ length: target }, (_, i) => html`<i class="${i < stamps ? 'on' : ''}">${i < stamps ? icon('check', 14) : ''}</i>`)}</div>
        <div class="lm-text">
          <b>${s.user.stamps >= target ? 'Free entry unlocked!' : `${target - stamps} more night${target - stamps === 1 ? '' : 's'} to free entry`}</b>
          <small>Get a stamp every time you're scanned in</small>
        </div>
        ${icon('chevronRight', 18, 'faint')}
      </a>` : ''}

      ${hero ? html`
      <div class="section-head"><h2 class="eyebrow">Next up</h2></div>
      <article class="card glass event-hero tap sheen ${photoFor(hero) ? 'has-photo' : ''}" data-action="open" data-id="${hero.id}" style="--glow:radial-gradient(120% 90% at 0% 0%, ${hero.color}55, transparent 60%)">
        <div class="glow"></div>
        ${nightPhoto(hero, 'eh-photo')}
        <div class="eh-top">
          <span class="badge tint" style="--c:${hero.color}">${hero.tag}</span>
          <span class="price">From ${money(store.fromPrice(hero))}</span>
        </div>
        <h2 class="eh-title">${hero.title}</h2>
        ${eventMeta(hero)}
        <p class="eh-desc">${hero.description}</p>
        ${availability(hero)}
        ${laterDates(heroNight.later)}
        <div class="eh-foot">
          <span class="faint">No booking fees</span>
          <span class="btn btn-primary">Get tickets</span>
        </div>
      </article>` : emptyState('calendar', 'No events yet', 'New nights are announced every week. Check back soon.')}

      ${partners.length ? html`
      <div class="section-head"><h2 class="eyebrow">Near the venue</h2><span class="faint" style="font-size:.75rem">Partner offers</span></div>
      <div class="offer-strip">${partners.map((p) => partnerCard(p))}</div>` : ''}

      ${[['This week', thisWeek], ['Coming up', comingUp]].map(([heading, list]) => (list.length ? html`
      <div class="section-head"><h2 class="eyebrow">${heading}</h2></div>
      <div class="event-list">
        ${list.map(({ next: e, later }) => html`
          <article class="card glass event-row tap" data-action="open" data-id="${e.id}" style="--c:${e.color}">
            <div class="date-tile ${photoFor(e) ? 'has-photo' : ''}" style="--c:${e.color}">
              ${nightPhoto(e, 'dt-photo', { thumb: true })}
              <small>${new Date(e.start).toLocaleDateString('en-GB', { weekday: 'short' })}</small>
              <b>${new Date(e.start).getDate()}</b>
            </div>
            <div class="er-main">
              <h3 class="h3">${e.title}</h3>
              <p class="meta">${icon('pin', 13)}${store.venue(e.venueId).name}</p>
              ${availability(e)}
              ${laterDates(later, false)}
            </div>
            <div class="er-price">
              <small>from</small><b>${money(store.fromPrice(e))}</b>
            </div>
          </article>`)}
      </div>` : ''))}
      <p class="foot-note">Tickets sold directly by ${s.settings.orgName}. Secure checkout, no hidden fees.</p>
    `);
    trackImpressions(partners, 'home');
  };

  render();
  ctx.onChange(render);
  return bindActions(root, {
    open: (el) => ctx.navigate(`/event/${el.dataset.id}`),
    install: () => openInstallGuide(),
    installDismiss: () => { dismissInstall(); render(); },
    offer: (el) => openOffer(el.dataset.id, store.upcomingEvents()[0]?.venueId),
  });
}
