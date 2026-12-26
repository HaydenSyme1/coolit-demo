// Manager overview: headline KPIs, fees saved, trends and the upcoming week.
import { html, raw, icon, bindActions, money, money0, count, pct, relDay, fmtTime, fmtDate } from '../../ui.js';
import * as store from '../../store.js';
import { barChart, hBarChart, lineChart, ring } from '../../charts.js';
import { ARRIVAL_SLOTS } from '../../seed.js';
import { pageHeader, kpi, panel, historyWindow, sumBy, weekly, feesKpi } from './common.js';

export default function overview(root, ctx) {
  const render = () => {
    const s = store.getState();
    const me = store.currentStaff();
    const recent = historyWindow(28);
    const prior = historyWindow(28, 28);
    const rev = sumBy(recent, (h) => h.revenue);
    const revPrev = sumBy(prior, (h) => h.revenue);
    const sold = sumBy(recent, (h) => h.ticketsSold + h.doorSales);
    const soldPrev = sumBy(prior, (h) => h.ticketsSold + h.doorSales);
    const checkIns = sumBy(recent, (h) => h.checkIns);
    const attendance = sold ? checkIns / (sold + sumBy(recent, (h) => h.rewardEntries)) : 0; // free entries get scanned in too
    // Card fees and platform fees only apply to online sales (one fixed fee per order, not per ticket).
    const onlineRev = sumBy(recent, (h) => h.onlineRevenue ?? h.revenue);
    const fees = store.feeComparison(onlineRev, sumBy(recent, (h) => h.orders ?? h.ticketsSold), sumBy(recent, (h) => h.appFees || 0));
    const adRevenue = sumBy(s.partners.filter((p) => p.active), (p) => p.weeklyFee) * 4;

    const next = store.upcomingEvents()[0];
    const weeks = weekly(s.history, 8);
    const bySeries = {};
    for (const h of recent) {
      bySeries[h.title] = bySeries[h.title] || { label: h.title, value: 0, swatch: h.color };
      bySeries[h.title].value += h.revenue;
    }
    const seriesRows = Object.values(bySeries).sort((a, b) => b.value - a.value).map((r) => ({ ...r, monochrome: true }));
    const arrivals = ARRIVAL_SLOTS.map((label, i) => ({ label, value: recent.length ? sumBy(recent, (h) => h.arrivals[i] || 0) / recent.length : 0 }));
    const peak = arrivals.reduce((a, b) => (b.value > a.value ? b : a), arrivals[0]);

    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

    root.innerHTML = String(html`
      ${pageHeader(`${greeting}, ${me?.name.split(' ')[0] || 'there'}`, `${fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })} · last 28 days`,
        html`<a href="#/scan" class="btn btn-glass">${icon('scan', 18)}Door scanner</a><a href="#/admin/events" class="btn btn-primary">${icon('plus', 18)}New event</a>`)}

      <div class="kpi-grid">
        ${kpi('Ticket revenue', money0(rev), { ico: 'pound', delta: revPrev ? rev / revPrev - 1 : null })}
        ${kpi('Tickets sold', count(sold), { ico: 'ticket', delta: soldPrev ? sold / soldPrev - 1 : null })}
        ${kpi('Show-up rate', pct(attendance), { ico: 'door', sub: `${count(checkIns)} scanned in` })}
        ${feesKpi(fees, onlineRev, `Kept vs ${s.settings.competitorFeePct}% platform fee`)}
        ${kpi('Partner ad income', money0(adRevenue), { ico: 'megaphone', sub: `${s.partners.filter((p) => p.active).length} active partners` })}
        ${kpi('Loyalty redemptions', count(sumBy(recent, (h) => h.rewardEntries)), { ico: 'gift', sub: `${count(s.loyalty.members)} members` })}
        ${s.installs ? kpi('Home Screen app', s.installs.active30 ? pct(s.installs.home30 / s.installs.active30) : '–', {
          ico: 'phone',
          sub: s.installs.active30 ? `${count(s.installs.home30)} of ${count(s.installs.active30)} active customers · last 30 days` : 'Shows once signed-in customers open the app',
        }) : ''}
      </div>

      <div class="grid-2">
        ${next ? panel('Next night', html`
          <a href="#/admin/events/${next.id}" class="next-night">
            ${raw(ring(store.soldCount(next) / next.capacity, { size: 128, color: next.color, label: pct(store.soldCount(next) / next.capacity) }))}
            <div class="nn-info">
              <h3 class="h2">${next.title}</h3>
              <p class="muted">${relDay(next.start)} · ${fmtTime(next.start)} · ${store.venue(next.venueId).name}</p>
              <div class="nn-stats">
                <div><small>Sold</small><b class="tabnum">${count(store.soldCount(next))}<span class="faint">/${count(next.capacity)}</span></b></div>
                <div><small>Revenue</small><b class="tabnum">${money0(store.revenueOf(next))}</b></div>
                <div><small>Checked in</small><b class="tabnum">${count(next.checkIns)}</b></div>
                <div><small>Staff</small><b class="tabnum">${s.shifts.filter((x) => x.eventId === next.id).length}</b></div>
              </div>
              <p class="faint" style="font-size:.8rem;margin-top:.6rem">On sale: ${store.currentTier(next)?.name || 'Online sold out'}</p>
            </div>
          </a>`, { action: html`<a href="#/admin/events/${next.id}" class="link">Details ${icon('chevronRight', 14)}</a>` }) : ''}

        ${panel('Weekly revenue', raw(barChart(weeks.map((w) => ({ label: w.label, value: w.revenue, tip: `w/c ${w.label}: ${money(w.revenue)} · ${count(w.sold)} tickets` })), { fmt: (v) => money0(v), highlightLast: true })), { sub: 'Week commencing, last 8 weeks' })}
      </div>

      <div class="grid-2">
        ${panel('Revenue by night', raw(hBarChart(seriesRows, { fmt: money0 })), { sub: 'Last 28 days' })}
        ${panel('When people arrive', raw(lineChart(arrivals.map((a) => ({ ...a, tip: `${a.label}: ~${Math.round(a.value)} scans` })), { fmt: (v) => Math.round(v) })),
          { sub: `Average door scans per 30 min · peak ${peak.label}. Staff the door heaviest from ${ARRIVAL_SLOTS[Math.max(0, ARRIVAL_SLOTS.indexOf(peak.label) - 1)]}.` })}
      </div>

      ${panel('This week', html`
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Event</th><th>When</th><th class="num">Sold</th><th class="num">Revenue</th><th>Sell-through</th><th>Rota</th></tr></thead>
          <tbody>${store.upcomingEvents({ includeDrafts: true }).filter((e) => new Date(e.start) - Date.now() < 7 * 86400000).map((e) => {
            const soldN = store.soldCount(e);
            const st = e.capacity ? soldN / e.capacity : 0;
            const shifts = s.shifts.filter((x) => x.eventId === e.id);
            const hasDoor = shifts.some((x) => x.role === 'Door');
            return html`<tr class="tap" data-action="open" data-id="${e.id}">
              <td><span class="swatch" style="background:${e.color}"></span> <b>${e.title}</b>${e.status === 'draft' ? html` <span class="badge">Draft</span>` : ''}</td>
              <td class="muted nowrap">${relDay(e.start)}</td>
              <td class="num tabnum">${count(soldN)}</td>
              <td class="num tabnum">${money0(store.revenueOf(e))}</td>
              <td><div class="cell-bar"><div class="progress ${st > 0.85 ? 'warn' : 'blue'}"><i style="width:${st * 100}%"></i></div><span class="tabnum">${pct(st)}</span></div></td>
              <td>${hasDoor ? html`<span class="badge green">${shifts.length} staff</span>` : html`<span class="badge orange">${icon('alert', 11)}No door staff</span>`}</td>
            </tr>`;
          })}</tbody>
        </table></div>`, { action: html`<a href="#/admin/events" class="link">All events ${icon('chevronRight', 14)}</a>` })}
    `);
  };

  render();
  ctx.onChange(render);
  return bindActions(root, { open: (el) => ctx.navigate(`/admin/events/${el.dataset.id}`) });
}
