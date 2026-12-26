// Ticket wallet in three sections: upcoming nights, drink vouchers, then used and past tickets.
import { html, icon, bindActions, relDay, fmtDate, fmtTime, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { nightPhoto } from '../../photos.js';
import { installCard, openInstallGuide, dismissInstall } from '../../install.js';

const PAST_SHOWN = 5; // past tickets shown before "Show all"

export default function tickets(root, ctx) {
  let showAllPast = false;

  const render = () => {
    const mine = store.myTickets();
    // Tickets from the database may be for nights this device hasn't loaded, so fall back to
    // what the ticket itself says. A night counts as over 6 hours after it starts if no end time.
    const night = (t) => store.eventById(t.eventId) || { title: t.eventTitle || 'Cool It night', start: t.eventStart, color: '#0a84ff', venueId: null };
    const endOf = (t) => {
      const e = night(t);
      return e.end ? new Date(e.end) : e.start ? new Date(new Date(e.start).getTime() + 6 * 3600000) : new Date(0);
    };
    const now = new Date();
    const isUpcoming = (t) => !t.cancelled && !t.scannedAt && endOf(t) > now;
    const byStart = (a, b) => new Date(night(a).start) - new Date(night(b).start) || store.ticketOrder(a, b);

    // Both sections show one entry per night, even if several tickets were bought for it.
    const byNight = (list) => {
      const groups = [];
      for (const t of list) {
        const g = groups.find((x) => x.eventId === t.eventId);
        g ? g.tickets.push(t) : groups.push({ eventId: t.eventId, tickets: [t] });
      }
      return groups;
    };
    const groups = byNight(mine.filter(isUpcoming).sort(byStart)); // soonest first
    // Used and past: checked-in tickets and finished nights, most recent first.
    const past = byNight(mine.filter((t) => !isUpcoming(t)).sort((a, b) => new Date(night(b).start) - new Date(night(a).start) || store.ticketOrder(a, b)));
    const pastShown = showAllPast ? past : past.slice(0, PAST_SHOWN);
    const vouchers = store.myVouchers().filter((v) => !v.redeemedAt);

    root.innerHTML = String(html`
      <h1 class="h1 page-title">Tickets</h1>
      ${groups.length ? installCard({ title: 'Keep your tickets one tap away', text: 'Add Cool It to your Home Screen so your QR code is ready at the door, even with no signal.' }) : ''}

      <div class="section-head first"><h2 class="eyebrow">Upcoming</h2>${groups.length ? html`<span class="faint count">${groups.length} ${groups.length === 1 ? 'night' : 'nights'}</span>` : ''}</div>
      ${groups.length ? html`<div class="wallet">${groups.map(({ tickets: ts }) => {
        const t = ts[0];
        const e = night(t);
        const tiers = [...new Set(ts.map((x) => x.tierName))].join(', ');
        return html`<a href="#/tickets/${t.id}" class="pass glass tap" style="--c:${e.color}">
          <div class="pass-band"></div>
          ${nightPhoto(e, 'pass-photo', { thumb: true })}
          <div class="pass-body">
            <div class="pass-top">
              <span class="badge tint" style="--c:${e.color}">${relDay(e.start)}</span>
              ${ts.length > 1 ? html`<span class="badge">${icon('ticket', 12)}${ts.length} tickets</span>` : ''}
              ${ts.some((x) => x.reward) ? html`<span class="badge orange">${icon('gift', 12)}Reward</span>` : ''}
            </div>
            <h3 class="h2">${e.title}</h3>
            <p class="meta">${icon('pin', 14)}${e.venueId ? store.venue(e.venueId).name : 'Liverpool'} · ${e.start ? `${fmtDate(e.start)} · ${fmtTime(e.start)}` : ''}</p>
            <div class="pass-foot"><span>${tiers}</span><span class="pass-open">${ts.length > 1 ? 'Show QR codes' : 'Show QR'} ${icon('chevronRight', 16)}</span></div>
          </div>
        </a>`;
      })}</div>` : emptyState('ticket', 'No upcoming tickets', 'Tickets you buy appear here and work without signal on the door.', html`<a href="#/" class="btn btn-primary">Browse events</a>`)}

      ${vouchers.length ? html`
        <div class="section-head"><h2 class="eyebrow">Drink vouchers</h2></div>
        <div class="wallet">${vouchers.map((v) => html`<a href="#/tickets/${v.id}" class="pass glass tap" style="--c:var(--teal)">
          <div class="pass-band"></div>
          <div class="pass-body">
            <div class="pass-top"><span class="badge tint" style="--c:var(--teal)">${icon('drink', 12)}Voucher</span></div>
            <h3 class="h2">${v.label}</h3>
            <p class="meta">Show at any Cool It bar</p>
            <div class="pass-foot"><span>Loyalty reward</span><span class="pass-open">Show QR ${icon('chevronRight', 16)}</span></div>
          </div>
        </a>`)}</div>` : ''}

      ${past.length ? html`
        <div class="section-head"><h2 class="eyebrow">Used and past</h2><span class="faint count">${past.length}</span></div>
        <div class="list glass">${pastShown.map(({ tickets: ts }) => {
          const t = ts[0];
          const e = night(t);
          const used = ts.filter((x) => x.scannedAt).length;
          const off = ts.every((x) => x.cancelled);
          const what = ts.length > 1 ? `${ts.length} tickets` : t.tierName;
          return html`<a href="#/tickets/${t.id}" class="row tap">
            <div class="row-ico">${icon('ticket', 18)}</div>
            <div class="row-main"><b>${e.title}</b><small>${e.start ? fmtDate(e.start) : ''} · ${what}</small></div>
            ${off ? html`<span class="badge red">Cancelled</span>` : used ? html`<span class="badge green">${endOf(t) <= now ? 'Attended' : 'Checked in'}</span>` : html`<span class="badge">Missed</span>`}
          </a>`;
        })}</div>
        ${past.length > PAST_SHOWN ? html`<button class="btn btn-glass btn-sm btn-block past-more" data-action="togglePast">${showAllPast ? 'Show fewer' : `Show all ${past.length}`}</button>` : ''}` : ''}
    `);
  };
  render();
  ctx.onChange(render);
  return bindActions(root, {
    togglePast: () => { showAllPast = !showAllPast; render(); },
    install: () => openInstallGuide(),
    installDismiss: () => { dismissInstall(); render(); },
  });
}
