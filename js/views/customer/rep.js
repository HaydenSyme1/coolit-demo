// A rep's own page: their personal ticket links (copy, share, QR), earnings and the leaderboard.
import { html, raw, icon, bindActions, toast, money, count, relDay, fmtTime, ago, openSheet, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { qrSvg } from '../../qr.js';

const base = () => `${location.origin}${location.pathname}`;
export const repLink = (code, eventId = null) => `${base()}#/${eventId ? `event/${eventId}` : ''}?rep=${encodeURIComponent(code)}`;

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Link copied'); }
  catch { prompt('Copy your link:', text); }
}

async function share(text, title) {
  if (navigator.share) {
    try { await navigator.share({ title, text: `${title} 🎟️`, url: text }); } catch { /* cancelled */ }
  } else {
    copy(text);
  }
}

function showQr(url, title) {
  openSheet({
    size: 'sheet-sm',
    render: () => html`
      <h2 class="sheet-title center">${title}</h2>
      <p class="muted center">Let people scan this to buy with your link.</p>
      <div class="rep-qr">${raw(qrSvg(url))}</div>
      <p class="hint center rep-url">${url}</p>`,
  });
}

export default function repPage(root, ctx) {
  const render = () => {
    const s = store.getState();
    const st = store.currentStaff();
    const rep = st && store.repFor(st.id);
    if (!rep || !rep.active || !s.repSettings.enabled) {
      root.innerHTML = String(html`
        <a href="#/profile" class="back-link">${icon('chevronLeft', 18)}Profile</a>
        ${emptyState('users', 'Rep links aren’t on for you', !s.repSettings.enabled ? 'Rep links are paused at the moment.' : 'Ask a manager to add you as a rep on the dashboard.')}`);
      return;
    }
    const rate = store.repRate(rep);
    const week = store.repStats(st.id, 7);
    const total = store.repStats(st.id);
    const events = store.upcomingEvents();
    // Leaderboard comes from the database (first name + initial and tickets only).
    const myName = `${st.name.split(' ')[0]} ${st.name.split(' ')[1]?.[0] || ''}.`;
    const board = s.repLeaderboard;
    const mySales = s.repSales.filter((x) => x.staffId === st.id).slice(0, 6);

    root.innerHTML = String(html`
      <a href="#/profile" class="back-link">${icon('chevronLeft', 18)}Profile</a>
      <h1 class="h1 page-title">Your rep links</h1>
      <section class="card glass rep-hero">
        <div class="rh-top"><span class="eyebrow">Your code</span><span class="rep-code lg">${rep.code}</span></div>
        <p class="muted">You earn <b>${rate.type === 'percent' ? `${rate.value}% of every ticket` : `${money(rate.value)} per ticket`}</b> bought through your links within ${s.repSettings.linkDays} day${s.repSettings.linkDays === 1 ? '' : 's'} of someone tapping one.${s.repSettings.onlyCheckedIn ? ' Commission counts once the ticket is used at the door.' : ''}</p>
        <div class="rep-stats">
          <div><small>This week</small><b>${count(week.tickets)}</b><span>tickets</span></div>
          <div><small>This week</small><b>${money(week.earned)}</b><span>earned</span></div>
          <div><small>Owed to you</small><b class="green">${money(total.owed)}</b><span>${money(total.paid)} paid so far</span></div>
        </div>
        <div class="rep-actions">
          <button class="btn btn-primary" data-action="share" data-url="${repLink(rep.code)}" data-title="Cool It Events tickets">${icon('send', 17)}Share my link</button>
          <button class="btn btn-glass" data-action="copy" data-url="${repLink(rep.code)}">${icon('copy', 17)}Copy</button>
          <button class="btn btn-glass" data-action="qr" data-url="${repLink(rep.code)}" data-title="All Cool It nights">QR</button>
        </div>
      </section>

      <div class="section-head"><h2 class="eyebrow">Links for each night</h2></div>
      ${events.length ? html`<div class="list glass">${events.map((e) => {
        const url = repLink(rep.code, e.id);
        const tier = store.currentTier(e);
        return html`<div class="row rep-event">
          <div class="row-main"><b>${e.title}</b><small>${relDay(e.start)} · ${fmtTime(e.start)} · ${tier ? `${tier.name} ${money(tier.price)}` : 'Online sold out'}</small></div>
          <button class="icon-btn" data-action="share" data-url="${url}" data-title="${e.title} tickets" aria-label="Share link for ${e.title}">${icon('send', 16)}</button>
          <button class="icon-btn" data-action="copy" data-url="${url}" aria-label="Copy link for ${e.title}">${icon('copy', 16)}</button>
          <button class="icon-btn" data-action="qr" data-url="${url}" data-title="${e.title}" aria-label="QR code for ${e.title}">${icon('scan', 16)}</button>
        </div>`;
      })}</div>` : html`<p class="muted">No nights on sale right now.</p>`}

      <div class="section-head"><h2 class="eyebrow">Leaderboard</h2><span class="faint" style="font-size:.75rem">Tickets, last 28 days</span></div>
      <div class="list glass">${board.length ? board.map((b, i) => html`<div class="row ${b.name === myName ? 'me-row' : ''}">
        <span class="rank tabnum">${i + 1}</span>
        <div class="row-main"><b>${b.name}${b.name === myName ? ' (you)' : ''}</b></div>
        <span class="tabnum">${count(b.tickets)}</span></div>`) : html`<div class="row"><div class="row-main"><small>No rep sales yet this month.</small></div></div>`}</div>

      <div class="section-head"><h2 class="eyebrow">Your recent sales</h2></div>
      ${mySales.length ? html`<div class="list glass">${mySales.map((x) => html`<div class="row">
        <div class="row-main"><b>${x.qty} × ${x.eventTitle}</b><small>${x.tierName} · ${ago(x.at)}</small></div>
        <span class="tabnum green">+${money(store.earnedOf(x))}</span></div>`)}</div>`
        : html`<p class="muted">No sales yet. Share your link to get started.</p>`}
      <p class="foot-note">Buying through your own link doesn’t earn commission. Payments are made by ${s.settings.orgName}.</p>
    `);
  };

  render();
  ctx.onChange(render);
  return bindActions(root, {
    copy: (el) => copy(el.dataset.url),
    share: (el) => share(el.dataset.url, el.dataset.title),
    qr: (el) => showQr(el.dataset.url, el.dataset.title),
  });
}
