// Manager: loyalty scheme configuration and performance.
import { html, icon, bindActions, toast, money0, count } from '../../ui.js';
import * as store from '../../store.js';
import { pageHeader, kpi, panel, historyWindow, sumBy } from './common.js';

export default function loyalty(root, ctx) {
  const render = () => {
    const s = store.getState();
    const L = s.loyalty;
    const recent = historyWindow(28);
    const redeemed = sumBy(recent, (h) => h.rewardEntries);
    const avgTicket = sumBy(recent, (h) => h.revenue) / Math.max(1, sumBy(recent, (h) => h.ticketsSold + h.doorSales));
    const stampsIssued = sumBy(recent, (h) => h.checkIns);

    root.innerHTML = String(html`
      ${pageHeader('Loyalty', 'Reward regulars with free entry, and free drinks when you are ready.')}
      <div class="kpi-grid four">
        ${kpi('Members', count(L.members), { ico: 'users' })}
        ${kpi('Stamps issued', count(stampsIssued), { ico: 'star', sub: 'Last 28 days · 1 per check-in' })}
        ${kpi('Free entries redeemed', count(redeemed), { ico: 'gift', sub: 'Last 28 days' })}
        ${kpi('Cost of free entries', money0(redeemed * avgTicket), { ico: 'pound', sub: `At ${money0(avgTicket)} average ticket` })}
      </div>

      <form data-form="save" data-keep class="grid-2">
        ${panel('Scheme rules', html`
          <label class="row setting"><div class="row-main"><b>Loyalty scheme live</b><small>Show stamp card and rewards in the app</small></div><span class="switch"><input type="checkbox" name="enabled" ${L.enabled ? 'checked' : ''}><span></span></span></label>
          <div class="field" style="margin-top:.6rem"><label for="lf-entry">Stamps for free entry</label><input class="input" type="number" min="1" max="20" id="lf-entry" name="stampsForFreeEntry" value="${L.stampsForFreeEntry}"><span class="hint">Customers earn 1 stamp each time their ticket is scanned in.</span></div>
          <label class="row setting"><div class="row-main"><b>Free drink rewards</b><small>Bar staff scan vouchers with the same scanner</small></div><span class="switch"><input type="checkbox" name="drinksEnabled" ${L.drinksEnabled ? 'checked' : ''}><span></span></span></label>
          <div class="field" style="margin-top:.6rem"><label for="lf-drink">Stamps for a free drink</label><input class="input" type="number" min="1" max="20" id="lf-drink" name="stampsForDrink" value="${L.stampsForDrink}"></div>
        `)}
        ${panel('Membership levels', html`
          ${L.levels.map((l, i) => html`<div class="level-edit">
            <div class="field-row"><div class="field"><label for="lv-n-${i}">Level ${i + 1}</label><input class="input" id="lv-n-${i}" name="level-name-${i}" value="${l.name}"></div>
            <div class="field"><label for="lv-m-${i}">From (nights)</label><input class="input" type="number" min="0" id="lv-m-${i}" name="level-min-${i}" value="${l.minVisits}" ${i === 0 ? 'readonly' : ''}></div></div>
            <div class="field"><label for="lv-p-${i}">Perk</label><input class="input" id="lv-p-${i}" name="level-perk-${i}" value="${l.perk}"></div>
          </div>`)}
        `)}
        <div class="form-foot"><button class="btn btn-primary">${icon('check', 18)}Save loyalty settings</button></div>
      </form>
    `);
  };
  render();
  ctx.onChange(render);
  return bindActions(root, {
    save: (data) => {
      const levels = store.getState().loyalty.levels.map((l, i) => ({
        name: data[`level-name-${i}`] || l.name,
        minVisits: Number(data[`level-min-${i}`]) || 0,
        perk: data[`level-perk-${i}`] || '',
      })).sort((a, b) => a.minVisits - b.minVisits);
      store.saveLoyalty({
        enabled: !!data.enabled,
        drinksEnabled: !!data.drinksEnabled,
        stampsForFreeEntry: Math.max(1, Number(data.stampsForFreeEntry) || 5),
        stampsForDrink: Math.max(1, Number(data.stampsForDrink) || 3),
        levels,
      }).then(() => toast('Loyalty settings saved')).catch((err) => toast(err.message, 'error'));
    },
  });
}
