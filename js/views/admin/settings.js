// Manager: organisation settings, fee comparison inputs and data tools.
import { html, icon, bindActions, toast, confirmSheet, money } from '../../ui.js';
import * as store from '../../store.js';
import { pageHeader, panel } from './common.js';
import { signOutRemote, hasSession, sessionUserId } from '../../auth.js';

export default function settings(root, ctx) {
  const render = () => {
    const s = store.getState().settings;
    // A worked example at a typical price: 400 tickets at £2.50, in 300 orders.
    const appFee = Math.min(2.5, Math.max(2.5 * s.appFeePct / 100, s.appFeeMin));
    const example = store.feeComparison(1000, 300, 400 * appFee);
    root.innerHTML = String(html`
      ${pageHeader('Settings', 'Organisation details and how savings are calculated.')}
      <form data-form="save" data-keep class="grid-2">
        ${panel('Organisation', html`
          <div class="field"><label for="st-org">Name</label><input class="input" id="st-org" name="orgName" value="${s.orgName}" required></div>
          <div class="field"><label for="st-city">City</label><input class="input" id="st-city" name="city" value="${s.city}" required></div>
        `)}
        ${panel('Fees', html`
          <div class="field"><label for="st-comp">Previous ticketing platform fee %</label><input class="input" type="number" step="0.1" min="0" id="st-comp" name="competitorFeePct" value="${s.competitorFeePct}"></div>
          <div class="field-row">
            <div class="field"><label for="st-pp">Card processing %</label><input class="input" type="number" step="0.01" min="0" id="st-pp" name="processorFeePct" value="${s.processorFeePct}"></div>
            <div class="field"><label for="st-pf">Per order £</label><input class="input" type="number" step="0.01" min="0" id="st-pf" name="processorFeeFixed" value="${s.processorFeeFixed}"></div>
          </div>
          <div class="field"><span class="label">App fee</span><p>${s.appFeePct}% of each ticket, at least ${money(s.appFeeMin)}</p></div>
          <p class="hint">Example: 400 tickets at £2.50 in 300 orders is ${money(1000)}. Card fees are ${money(example.card)} and the app fee is ${money(example.app)}, so ${money(example.ours)} in all. The previous platform would take ${money(example.competitor)}.</p>
        `)}
        <div class="form-foot"><button class="btn btn-primary">${icon('check', 18)}Save settings</button></div>
      </form>
      ${panel('Database connection', html`
        <div class="list conn-list">
          <div class="row"><div class="row-main"><b>Signed in to Supabase</b><small>${hasSession() ? store.getState().account?.email || 'yes' : 'No: sign out and back in'}</small></div>${hasSession() ? html`<span class="badge green">Yes</span>` : html`<span class="badge red">No</span>`}</div>
          <div class="row"><div class="row-main"><b>Access from the database</b><small>${store.currentStaff() ? `${store.currentStaff().role} (${store.currentStaff().email})` : 'Not on the staff list'}</small></div></div>
          <div class="row"><div class="row-main"><b>Nights</b><small>${store.upcomingEvents().length} upcoming nights on sale, ${store.getState().history.length} past nights in the stats</small></div></div>
          <div class="row"><div class="row-main"><b>Your account id</b><small class="mono">${sessionUserId() || 'none'}</small></div></div>
        </div>
        <div class="btn-row" style="justify-content:flex-start"><button class="btn btn-glass btn-sm" data-action="resync">${icon('trend', 15)}Refresh from database</button></div>`)}
      ${panel('Data', html`
        <p class="muted" style="margin-bottom:1rem">Everything is stored in your Supabase database. Export a copy of what this dashboard has loaded.</p>
        <div class="btn-row" style="justify-content:flex-start">
          <button class="btn btn-glass" data-action="export">${icon('external', 17)}Export JSON</button>
          <button class="btn btn-glass" data-action="logout">${icon('logout', 17)}Sign out</button>
        </div>`)}
    `);
  };
  render();
  ctx.onChange(render);
  return bindActions(root, {
    save: async (data) => {
      try {
        await store.saveSettings({
          orgName: data.orgName.trim(), city: data.city.trim(),
          competitorFeePct: Number(data.competitorFeePct) || 0,
          processorFeePct: Number(data.processorFeePct) || 0,
          processorFeeFixed: Number(data.processorFeeFixed) || 0,
        });
        toast('Settings saved');
      } catch (err) { toast(err.message, 'error'); }
    },
    export: () => {
      const blob = new Blob([JSON.stringify(store.getState(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `coolit-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    resync: async () => { await store.refresh(); toast('Refreshed from the database'); },
    logout: async () => { await signOutRemote(); store.signOut(); toast('Signed out'); ctx.navigate('/'); },
  });
}
