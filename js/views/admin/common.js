// Shared building blocks for manager dashboard pages.
import { html, icon, money, money0 } from '../../ui.js';
import * as store from '../../store.js';

export function pageHeader(title, subtitle = '', actions = '') {
  return html`<header class="page-head">
    <div><h1 class="h1">${title}</h1>${subtitle ? html`<p class="muted">${subtitle}</p>` : ''}</div>
    ${actions ? html`<div class="page-actions">${actions}</div>` : ''}
  </header>`;
}

export function kpi(label, value, { sub = '', ico = '', tone = '', delta = null } = {}) {
  return html`<div class="kpi glass ${tone}">
    <div class="kpi-top"><span class="kpi-label">${label}</span>${ico ? html`<span class="kpi-ico">${icon(ico, 17)}</span>` : ''}</div>
    <div class="kpi-value tabnum">${value}</div>
    ${delta != null ? html`<div class="kpi-sub ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta * 100).toFixed(0)}% <span class="faint">vs previous 4 weeks</span></div>` : sub ? html`<div class="kpi-sub faint">${sub}</div>` : ''}
  </div>`;
}

export function panel(title, body, { action = '', sub = '', cls = '' } = {}) {
  return html`<section class="panel glass ${cls}">
    <div class="panel-head"><div><h2 class="h3">${title}</h2>${sub ? html`<p class="faint panel-sub">${sub}</p>` : ''}</div>${action}</div>
    ${body}
  </section>`;
}

/** History entries within the last `days` days, offset by `offsetDays`. */
export function historyWindow(days, offsetDays = 0) {
  const end = Date.now() - offsetDays * 86400000;
  const start = end - days * 86400000;
  return store.getState().history.filter((h) => { const t = new Date(h.start).getTime(); return t >= start && t < end; });
}

export function sumBy(arr, fn) { return arr.reduce((a, x) => a + fn(x), 0); }

/** Group history into Monday-starting weeks. Returns [{ label, start, revenue, sold, checkIns }] oldest first. */
export function weekly(history, weeks = 8) {
  const monday = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const thisWeek = monday(new Date());
  const out = [];
  for (let i = weeks; i >= 1; i--) {
    const s = new Date(thisWeek); s.setDate(s.getDate() - 7 * i);
    const e = new Date(s); e.setDate(e.getDate() + 7);
    const rows = history.filter((h) => { const t = new Date(h.start); return t >= s && t < e; });
    out.push({
      label: s.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      start: s,
      revenue: sumBy(rows, (r) => r.revenue),
      sold: sumBy(rows, (r) => r.ticketsSold + r.doorSales),
      checkIns: sumBy(rows, (r) => r.checkIns),
    });
  }
  return out;
}

export const ROLES = ['Manager', 'Door', 'Security', 'Bar', 'Promoter', 'Host'];
export const ROLE_COLORS = { Manager: '#bf5af2', Door: '#0a84ff', Security: '#ff9f0a', Bar: '#64d2ff', Promoter: '#ff375f', Host: '#30d158' };

export function roleBadge(role) {
  return html`<span class="badge tint" style="--c:${ROLE_COLORS[role] || '#8e8e93'}">${role}</span>`;
}

/**
 * The "money kept by selling direct" card. It counts everything Cool It pays to sell here: card
 * fees and the app's own fee. On very cheap tickets that can cost more than a platform's
 * percentage would, so then it shows the fees plainly instead of a saving.
 */
export function feesKpi(fees, revenue, label) {
  if (fees.saved > 0) {
    return kpi(label, money0(fees.saved), { ico: 'trend', tone: 'hero', sub: `${money0(fees.ours)} in card and app fees instead of ${money0(fees.competitor)}` });
  }
  return kpi('Selling fees', money0(fees.ours), { ico: 'pound', sub: revenue ? `Card ${money0(fees.card)} + app ${money0(fees.app)} · ${(fees.ours / revenue * 100).toFixed(1)}% of online sales` : 'No sales yet' });
}
