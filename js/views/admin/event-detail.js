// Manager: single event — releases, door activity, staff on shift and controls.
import { html, raw, icon, bindActions, openSheet, toast, confirmSheet, money, money0, count, pct, relDay, fmtTime, fmtDate, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { barChart, ring } from '../../charts.js';
import { ARRIVAL_SLOTS } from '../../seed.js';
import { pageHeader, kpi, panel, roleBadge, feesKpi } from './common.js';
import { openEventEditor } from './events.js';

/** Cancel a night with tickets sold: says exactly what will happen, with a message to ticket holders. */
function openCancel(e, ctx) {
  const day = fmtDate(e.start);
  let message = `Sorry, ${e.title} on ${day} isn’t going ahead. Your tickets for it no longer work.`;
  let error = '';
  let busy = false;
  openSheet({
    size: 'sheet-sm',
    render: () => html`
      <h2 class="sheet-title">Cancel ${e.title}?</h2>
      <p class="muted">${day}. This can’t be undone.</p>
      <ul class="cancel-list">
        <li>All ${count(store.soldCount(e))} tickets stop working and sales end</li>
        <li>Ticket holders and staff on shift get a notification</li>
        <li>Stamps spent on free entry are given back</li>
        <li>Card payments aren’t connected yet, so no money moves</li>
      </ul>
      <form data-form="cancel">
        <div class="field"><label for="cx-msg">Message to ticket holders</label><textarea class="input" id="cx-msg" name="message" rows="4" maxlength="240" required>${message}</textarea></div>
        ${error ? html`<p class="pin-error" role="alert">${error}</p>` : ''}
        <div class="btn-row"><button type="button" class="btn btn-glass" data-action="__close">Keep the night</button><button class="btn btn-danger" ${busy ? 'disabled' : ''}>${busy ? 'Cancelling…' : 'Cancel the night'}</button></div>
      </form>`,
    handlers: {
      async cancel(data, form, ev, sheet) {
        message = data.message; busy = true; error = ''; sheet.update();
        try {
          const r = await store.cancelEvent(e.id, message.trim());
          sheet.close();
          toast(`Cancelled. ${count(r.people)} ${r.people === 1 ? 'person' : 'people'} told.`, 'info', 5000);
          ctx.navigate('/admin/events');
        } catch (err) { busy = false; error = err.message; sheet.update(); }
      },
    },
  });
}

export default function eventDetail(root, ctx) {
  const render = () => {
    const e = store.eventById(ctx.params.id);
    if (!e) {
      root.innerHTML = String(emptyState('calendar', 'Event not found', 'It may have finished and moved to history.', html`<a href="#/admin/events" class="btn btn-glass">All events</a>`));
      return;
    }
    const s = store.getState();
    const sold = store.soldCount(e);
    const rev = store.revenueOf(e);
    const online = store.onlineTiers(e);
    const onlineRev = store.onlineRevenueOf(e);
    const off = e.status === 'cancelled';
    const fees = store.feeComparison(onlineRev, e.orders ?? online.reduce((a, t) => a + t.sold, 0), e.appFees);
    const shifts = s.shifts.filter((x) => x.eventId === e.id);
    const labour = shifts.reduce((a, x) => a + store.shiftHours(x) * (store.staffById(x.staffId)?.hourlyRate || 0), 0);
    const past = s.history.filter((h) => h.seriesKey && h.seriesKey === e.seriesKey).slice(-4);
    const avgPast = past.length ? past.reduce((a, h) => a + h.ticketsSold, 0) / past.length : null;
    // Every week of this night that's on sale, so the manager can flick between them.
    const weeks = e.seriesKey ? store.upcomingEvents({ includeDrafts: true }).filter((x) => x.seriesKey === e.seriesKey) : [];
    const wi = weeks.findIndex((x) => x.id === e.id);

    root.innerHTML = String(html`
      <a href="#/admin/events" class="back-link">${icon('chevronLeft', 18)}Events</a>
      ${pageHeader(e.title, `${relDay(e.start) === fmtDate(e.start) ? '' : `${relDay(e.start)} · `}${fmtDate(e.start)} · ${fmtTime(e.start)}–${fmtTime(e.end)} · ${store.venue(e.venueId).name}`, html`
        ${off ? html`<span class="badge red">Cancelled</span>` : html`<button class="btn btn-glass" data-action="toggle">${e.status === 'published' ? 'Unpublish' : 'Publish'}</button>`}
        <button class="btn btn-glass" data-action="edit">${icon('edit', 17)}Edit</button>
        <a class="btn btn-primary" href="#/scan">${icon('scan', 17)}Scan door</a>`)}

      ${weeks.length > 1 && wi >= 0 ? html`<nav class="week-switch glass" aria-label="Weeks of ${e.title}">
        <button class="icon-btn" data-action="week" data-id="${weeks[wi - 1]?.id || ''}" ${wi === 0 ? 'disabled' : ''} aria-label="Previous week">${icon('chevronLeft', 18)}</button>
        <div class="ws-weeks">${weeks.map((w, i) => html`<button class="ws-week ${i === wi ? 'active' : ''}" data-action="week" data-id="${w.id}" ${i === wi ? 'aria-current="page"' : ''}>
          <b>${i === 0 ? relDay(w.start) : fmtDate(w.start, { day: 'numeric', month: 'short' })}</b>
          <small class="tabnum">${count(store.soldCount(w))} sold${w.status === 'draft' ? ' · draft' : ''}</small></button>`)}</div>
        <button class="icon-btn" data-action="week" data-id="${weeks[wi + 1]?.id || ''}" ${wi === weeks.length - 1 ? 'disabled' : ''} aria-label="Next week">${icon('chevronRight', 18)}</button>
      </nav>` : ''}

      <div class="kpi-grid">
        ${kpi('Tickets sold', count(sold), { ico: 'ticket', sub: avgPast ? `Last ${past.length} weeks avg ${count(avgPast)}` : `${pct(sold / e.capacity)} of capacity` })}
        ${kpi('Revenue', money0(rev), { ico: 'pound', sub: `Incl. ${count(e.doorSales)} door sales` })}
        ${kpi('Checked in', count(e.checkIns), { ico: 'door', sub: sold ? `${pct(e.checkIns / (sold + e.doorSales))} of ticket holders` : '' })}
        ${feesKpi(fees, onlineRev, `Kept vs ${s.settings.competitorFeePct}% platform fee`)}
      </div>

      <div class="grid-2">
        ${panel('Ticket releases', html`
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Release</th><th class="num">Price</th><th class="num">Sold</th><th>Progress</th><th class="num">Revenue</th></tr></thead>
            <tbody>
              ${online.map((t) => {
                const p = t.allocation ? t.sold / t.allocation : 0;
                const status = t.sold >= t.allocation ? html`<span class="badge red">Sold out</span>` : t === store.currentTier(e) ? html`<span class="badge green">On sale</span>` : html`<span class="badge">Queued</span>`;
                return html`<tr><td><b>${t.name}</b> ${status}</td><td class="num tabnum">${money(t.price)}</td><td class="num tabnum">${count(t.sold)}/${count(t.allocation)}</td>
                  <td><div class="cell-bar"><div class="progress blue"><i style="width:${p * 100}%"></i></div></div></td><td class="num tabnum">${money0(store.tierRevenue(e, t))}</td></tr>`;
              })}
              ${e.rewardEntries ? html`<tr><td><b>Loyalty free entry</b></td><td class="num">£0.00</td><td class="num tabnum">${count(e.rewardEntries)}</td><td></td><td class="num">—</td></tr>` : ''}
              ${store.doorTier(e) ? html`<tr><td><b>On the night</b> <span class="badge">Door</span></td><td class="num tabnum">${money(store.doorTier(e).price)}</td><td class="num tabnum">${count(e.doorSales)}</td><td></td><td class="num tabnum">${money0(store.doorRevenueOf(e))}</td></tr>` : ''}
            </tbody>
          </table></div>`)}

        ${panel('Capacity', html`<div class="cap-ring">
            ${raw(ring(sold / e.capacity, { size: 150, stroke: 12, color: e.color, label: pct(sold / e.capacity) }))}
            <div><p><b class="tabnum">${count(sold)}</b> <span class="muted">sold of ${count(e.capacity)}</span></p><p><b class="tabnum">${count(Math.max(0, e.capacity - sold))}</b> <span class="muted">remaining</span></p><p><b class="tabnum">${count(e.checkIns)}</b> <span class="muted">inside now</span></p></div>
          </div>`)}
      </div>

      <div class="grid-2">
        ${panel('Door arrivals', e.checkIns
          ? raw(barChart(ARRIVAL_SLOTS.map((label, i) => ({ label, value: e.arrivals[i] || 0, tip: `${label}: ${e.arrivals[i] || 0} scanned` }))))
          : html`<p class="muted" style="padding:1rem 0">Arrivals will chart here live as staff scan tickets on the door.</p>`, { sub: 'Scans per 30 minutes' })}

        ${panel('Staff on shift', shifts.length ? html`
          <div class="list">${shifts.map((x) => {
            const st = store.staffById(x.staffId);
            return html`<div class="row"><span class="avatar">${st?.name[0] || '?'}</span><div class="row-main"><b>${st?.name || 'Removed'}</b><small>${x.start}–${x.end} · ${store.shiftHours(x).toFixed(1)}h</small></div>${roleBadge(x.role)}${x.confirmed ? '' : html`<span class="badge orange">Unconfirmed</span>`}</div>`;
          })}</div>
          <p class="faint" style="margin-top:.8rem;font-size:.82rem">Estimated labour ${money(labour)} · ${rev ? pct(labour / rev) : '—'} of revenue</p>`
          : html`<p class="muted" style="padding:1rem 0">No one on the rota yet.</p>`, { action: html`<a href="#/admin/rota" class="link">Edit rota ${icon('chevronRight', 14)}</a>` })}
      </div>

      ${off || new Date(e.end) < new Date() ? '' : html`<div class="btn-row" style="justify-content:flex-start;margin-top:1rem">
        ${sold ? html`<button class="btn btn-danger" data-action="cancelNight">${icon('close', 17)}Cancel this night</button>`
          : e.recurring ? html`<button class="btn btn-danger" data-action="skip">${icon('close', 17)}Skip this week</button>`
            : html`<button class="btn btn-danger" data-action="delete">${icon('trash', 17)}Delete event</button>`}</div>`}
    `);
  };

  render();
  ctx.onChange(render);
  // Left and right arrow keys flick between weeks too.
  const onKey = (ev) => {
    if (ev.target.closest('input, textarea, select, .sheet')) return;
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    const btn = root.querySelectorAll('.week-switch > .icon-btn')[ev.key === 'ArrowLeft' ? 0 : 1];
    if (btn && !btn.disabled && btn.dataset.id) ctx.navigate(`/admin/events/${btn.dataset.id}`);
  };
  document.addEventListener('keydown', onKey);
  const unbind = bindActions(root, {
    week: (el) => { if (el.dataset.id && el.dataset.id !== ctx.params.id) ctx.navigate(`/admin/events/${el.dataset.id}`); },
    edit: () => openEventEditor(store.eventById(ctx.params.id)),
    toggle: async () => {
      const e = store.eventById(ctx.params.id);
      const next = e.status === 'published' ? 'draft' : 'published';
      const holders = store.soldCount(e);
      if (next === 'draft' && holders && !await confirmSheet({ title: 'Hide this night?', message: `New sales stop, but the ${count(holders)} tickets already out stay valid and nobody is told. If it isn’t going ahead, use Cancel this night instead.`, confirmLabel: 'Hide it' })) return;
      try { await store.saveEvent({ id: e.id, status: next }); toast(next === 'published' ? 'Event is live' : 'Event hidden from the app'); }
      catch (err) { toast(err.message, 'error'); }
    },
    cancelNight: () => openCancel(store.eventById(ctx.params.id), ctx),
    skip: async () => {
      const e = store.eventById(ctx.params.id);
      if (!await confirmSheet({ title: 'Skip this week?', message: `${e.title} on ${fmtDate(e.start)} comes off the app. Nobody has a ticket for it. Other weeks carry on as normal.`, confirmLabel: 'Skip it', danger: true })) return;
      try { await store.skipNight(e.id); toast('That week is off'); ctx.navigate('/admin/events'); } catch (err) { toast(err.message, 'error', 5000); }
    },
    delete: async () => {
      if (await confirmSheet({ title: 'Delete this event?', message: 'Its rota shifts are removed too. Nobody has a ticket for it.', confirmLabel: 'Delete', danger: true })) {
        try {
          await store.deleteEvent(ctx.params.id);
          toast('Event deleted');
          ctx.navigate('/admin/events');
        } catch (err) { toast(err.message, 'error', 5000); }
      }
    },
  });
  return () => { document.removeEventListener('keydown', onKey); if (typeof unbind === 'function') unbind(); };
}
