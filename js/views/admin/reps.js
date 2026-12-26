// Manager: reps (promoters with personal ticket links): who can sell, what they earn, payouts.
import { html, icon, bindActions, openSheet, toast, money, count, pct, fmtDate, ago, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { pageHeader, kpi, panel, historyWindow, sumBy } from './common.js';

const rateText = (rate) => (rate.type === 'percent' ? `${rate.value}% of each ticket` : `${money(rate.value)} per ticket`);

function openRepEditor(existing) {
  const s = store.getState();
  const taken = new Set(s.reps.map((r) => r.staffId));
  const choices = s.staff.filter((x) => x.active && (!taken.has(x.id) || x.id === existing?.staffId))
    .sort((a, b) => Number(b.role === 'Promoter') - Number(a.role === 'Promoter') || a.name.localeCompare(b.name));
  const first = existing ? store.staffById(existing.staffId) : choices[0];
  const draft = {
    staffId: existing?.staffId || first?.id || '',
    code: existing?.code || (first ? store.suggestRepCode(first.name) : ''),
    active: existing ? existing.active : true,
    custom: !!existing?.rate,
    type: existing?.rate?.type || s.repSettings.type,
    value: existing?.rate?.value ?? s.repSettings.value,
  };
  let error = '';

  openSheet({
    size: 'sheet-sm',
    render: () => {
      const def = { type: store.getState().repSettings.type, value: store.getState().repSettings.value };
      return html`
      <h2 class="sheet-title">${existing ? 'Edit rep' : 'Add a rep'}</h2>
      ${!choices.length ? html`<p class="muted">Everyone on the team is already a rep. Add new promoters on the Staff page first.</p>` : html`
      <form data-form="save" autocomplete="off">
        <div class="field"><label for="rp-staff">Staff member</label>
          <select class="input" id="rp-staff" name="staffId" data-change="pickStaff" ${existing ? 'disabled' : ''}>
            ${choices.map((x) => html`<option value="${x.id}" ${x.id === draft.staffId ? 'selected' : ''}>${x.name} · ${x.role}</option>`)}
          </select>
          ${existing ? '' : html`<small class="hint">New promoter? Add them on the Staff page first, with their sign-in email so they can see their links.</small>`}</div>
        <div class="field"><label for="rp-code">Link code</label>
          <input class="input rep-code-input" id="rp-code" name="code" value="${draft.code}" maxlength="12" required autocapitalize="characters" spellcheck="false">
          <small class="hint">Their links end in <b>?rep=${draft.code || 'CODE'}</b>. Letters and numbers only.</small></div>
        <label class="row setting"><div class="row-main"><b>Can give out links</b><small>Turn off to stop new sales counting for this rep</small></div>
          <span class="switch"><input type="checkbox" name="active" ${draft.active ? 'checked' : ''}><span></span></span></label>
        <div class="field" style="margin-top:.9rem"><span class="label">Commission</span>
          <div class="segmented when-seg">
            <label><input type="radio" name="custom" value="no" data-change="toggleCustom" ${draft.custom ? '' : 'checked'}><span>Default (${rateText(def)})</span></label>
            <label><input type="radio" name="custom" value="yes" data-change="toggleCustom" ${draft.custom ? 'checked' : ''}><span>Custom</span></label>
          </div>
        </div>
        <div class="field-row" ${draft.custom ? '' : 'hidden'} id="rp-custom">
          <div class="field"><label for="rp-type">Type</label>
            <select class="input" id="rp-type" name="type">
              <option value="percent" ${draft.type === 'percent' ? 'selected' : ''}>% of ticket price</option>
              <option value="perTicket" ${draft.type === 'perTicket' ? 'selected' : ''}>£ per ticket</option>
            </select></div>
          <div class="field"><label for="rp-value">Amount</label><input class="input" id="rp-value" name="value" type="number" step="0.01" min="0" value="${draft.value}"></div>
        </div>
        ${error ? html`<p class="pin-error">${error}</p>` : ''}
        <div class="btn-row">
          ${existing ? html`<button type="button" class="btn btn-danger" data-action="remove">Remove rep</button>` : html`<button type="button" class="btn btn-glass" data-action="__close">Cancel</button>`}
          <button class="btn btn-primary">${existing ? 'Save' : 'Add rep'}</button>
        </div>
      </form>`}`;
    },
    handlers: {
      pickStaff: (el, e, sheet) => {
        draft.staffId = el.value;
        draft.code = store.suggestRepCode(store.staffById(el.value)?.name);
        sheet.update();
      },
      toggleCustom: (el, e, sheet) => {
        draft.custom = el.value === 'yes';
        sheet.el.querySelector('#rp-custom').hidden = !draft.custom;
      },
      async save(data, form, ev, sheet) {
        Object.assign(draft, { code: data.code, active: !!data.active, type: data.type || draft.type, value: data.value ?? draft.value });
        try {
          await store.saveRep({
            staffId: existing?.staffId || data.staffId,
            code: data.code,
            active: !!data.active,
            rate: data.custom === 'yes' ? { type: data.type, value: Number(data.value) } : null,
          });
        } catch (err) {
          error = err.message;
          sheet.update();
          return;
        }
        toast(existing ? 'Rep updated' : `${store.staffById(existing?.staffId || data.staffId).name} can now give out links`);
        sheet.close();
      },
      async remove(el, e, sheet) {
        try { await store.removeRep(existing.staffId); } catch (err) { error = err.message; sheet.update(); return; }
        toast('Rep removed. Their sales history is kept.');
        sheet.close();
      },
    },
  });
}

function openPay(staffId) {
  const st = store.staffById(staffId);
  const owed = store.repStats(staffId).owed;
  let error = '';
  openSheet({
    size: 'sheet-sm',
    render: () => html`
      <h2 class="sheet-title">Pay ${st?.name || 'rep'}</h2>
      <p class="muted">They’re owed <b>${money(owed)}</b> in commission. Pay them the usual way (bank transfer), then record it here.</p>
      <form data-form="pay">
        <div class="field"><label for="py-amt">Amount paid £</label><input class="input" id="py-amt" name="amount" type="number" step="0.01" min="0.01" value="${owed.toFixed(2)}" required></div>
        <div class="field"><label for="py-note">Note (optional)</label><input class="input" id="py-note" name="note" placeholder="e.g. Bank transfer, week of 3 Nov"></div>
        ${error ? html`<p class="pin-error">${error}</p>` : ''}
        <div class="btn-row"><button type="button" class="btn btn-glass" data-action="__close">Cancel</button><button class="btn btn-primary">Mark as paid</button></div>
      </form>`,
    handlers: {
      async pay(data, form, ev, sheet) {
        try { await store.payRep(staffId, data.amount, data.note.trim()); } catch (err) { error = err.message; sheet.update(); return; }
        toast(`Recorded ${money(Number(data.amount))} paid to ${st?.name}`);
        sheet.close();
      },
    },
  });
}

export default function repsPage(root, ctx) {
  const render = () => {
    const s = store.getState();
    const S = s.repSettings;
    const days = 28;
    const all = store.repStats(null, days);
    const onlineSold = sumBy(historyWindow(days), (h) => h.ticketsSold);
    const share = onlineSold ? all.tickets / onlineSold : 0;
    const owedTotal = store.repStats(null).owed;

    const rows = s.reps.map((rep) => {
      const st = store.staffById(rep.staffId);
      return { rep, st, recent: store.repStats(rep.staffId, days), total: store.repStats(rep.staffId) };
    }).sort((a, b) => b.recent.tickets - a.recent.tickets);
    // Former reps who are still owed money.
    const former = Object.keys(s.repTotals).filter((id) => !store.repFor(id))
      .map((id) => ({ st: store.staffById(id), id, total: store.repStats(id) })).filter((x) => x.total.owed > 0);

    root.innerHTML = String(html`
      ${pageHeader('Reps', 'Promoters with personal ticket links, and what they earn.', html`<button class="btn btn-primary" data-action="add">${icon('plus', 18)}Add rep</button>`)}
      <div class="kpi-grid four">
        ${kpi('Tickets via reps', count(all.tickets), { ico: 'ticket', sub: `${pct(share)} of online sales · last ${days} days` })}
        ${kpi('Revenue via reps', money(all.gross), { ico: 'pound', sub: `${count(all.orders)} orders · last ${days} days` })}
        ${kpi('Commission earned', money(all.earned), { ico: 'trend', sub: `last ${days} days` })}
        ${kpi('Owed to reps', money(owedTotal), { ico: 'clock', sub: owedTotal ? 'Not paid yet' : 'All paid up' })}
      </div>

      ${panel('Reps', rows.length ? html`
        <div class="table-wrap"><table class="table rep-table">
          <thead><tr><th>#</th><th>Rep</th><th>Commission</th><th class="num">Tickets</th><th class="num">Revenue</th><th class="num">Earned</th><th class="num">Owed</th><th></th></tr></thead>
          <tbody>${rows.map(({ rep, st, recent, total }, i) => html`<tr class="${rep.active ? '' : 'muted-row'}">
            <td class="faint tabnum">${i + 1}</td>
            <td><b>${st?.name || 'Former staff'}</b><small class="rep-sub"><span class="rep-code">${rep.code}</span>${rep.active ? '' : ' · links off'}${st && !st.email ? ' · no sign-in email' : ''}</small></td>
            <td>${rateText(store.repRate(rep))}${rep.rate ? html` <span class="badge tint" style="--c:#bf5af2">Custom</span>` : ''}</td>
            <td class="num tabnum">${count(recent.tickets)}</td>
            <td class="num tabnum">${money(recent.gross)}</td>
            <td class="num tabnum">${money(recent.earned)}</td>
            <td class="num tabnum"><b>${money(total.owed)}</b></td>
            <td class="num nowrap">
              <button class="btn btn-glass btn-sm" data-action="pay" data-id="${rep.staffId}" ${total.owed ? '' : 'disabled'}>Pay</button>
              <button class="icon-btn" data-action="edit" data-id="${rep.staffId}" aria-label="Edit ${st?.name}">${icon('edit', 15)}</button>
            </td>
          </tr>`)}
          ${former.map(({ st, id, total }) => html`<tr class="muted-row"><td></td><td><b>${st?.name || 'Former staff'}</b><small class="rep-sub">No longer a rep</small></td><td>–</td><td class="num">–</td><td class="num">–</td><td class="num">–</td>
            <td class="num tabnum"><b>${money(total.owed)}</b></td><td class="num"><button class="btn btn-glass btn-sm" data-action="pay" data-id="${id}">Pay</button></td></tr>`)}
          </tbody>
        </table></div>
        <p class="hint">Tickets, revenue and earned are for the last ${days} days. Owed is everything earned minus what’s been paid.</p>`
        : emptyState('users', 'No reps yet', 'Add a promoter to give them their own ticket links.', html`<button class="btn btn-primary" data-action="add">Add rep</button>`), { sub: 'Ranked by tickets sold' })}

      <div class="grid-2">
        ${panel('Rules', html`
          <form data-form="settings" data-keep class="rep-settings" autocomplete="off">
            <label class="row setting"><div class="row-main"><b>Rep links on</b><small>Turn off to pause all rep sales</small></div>
              <span class="switch"><input type="checkbox" name="enabled" ${S.enabled ? 'checked' : ''}><span></span></span></label>
            <div class="field-row" style="margin-top:.9rem">
              <div class="field"><label for="rs-type">Default commission</label>
                <select class="input" id="rs-type" name="type">
                  <option value="percent" ${S.type === 'percent' ? 'selected' : ''}>% of ticket price</option>
                  <option value="perTicket" ${S.type === 'perTicket' ? 'selected' : ''}>£ per ticket</option>
                </select></div>
              <div class="field"><label for="rs-value">Amount</label><input class="input" id="rs-value" name="value" type="number" step="0.01" min="0" value="${S.value}" required></div>
            </div>
            <div class="field"><label for="rs-days">A link counts for</label>
              <select class="input" id="rs-days" name="linkDays">${[1, 3, 7, 14, 30].map((d) => html`<option value="${d}" ${S.linkDays === d ? 'selected' : ''}>${d} day${d === 1 ? '' : 's'} after it’s tapped</option>`)}</select></div>
            <label class="row setting"><div class="row-main"><b>Only pay for tickets used</b><small>Commission counts once the ticket is scanned in at the door</small></div>
              <span class="switch"><input type="checkbox" name="onlyCheckedIn" ${S.onlyCheckedIn ? 'checked' : ''}><span></span></span></label>
            <p class="hint" style="margin-top:.8rem">New rates apply to new sales. Past sales keep the rate they were made at. Buying through your own link never earns commission.</p>
            <div class="form-foot"><button class="btn btn-primary">${icon('check', 17)}Save rules</button></div>
          </form>`)}
        ${panel('Recent rep sales', s.repSales.length ? html`
          <div class="list rep-sales">${s.repSales.slice(0, 8).map((x) => html`<div class="row">
            <span class="rep-code sm">${x.code}</span>
            <div class="row-main"><b>${x.qty} × ${x.eventTitle}</b><small>${x.tierName} · ${money(x.gross)} · ${ago(x.at)}</small></div>
            <span class="tabnum green">+${money(store.earnedOf(x))}</span></div>`)}</div>
          ${s.repPayouts.length ? html`<p class="hint" style="margin-top:.8rem">Last payout: ${money(s.repPayouts[0].amount)} to ${store.staffById(s.repPayouts[0].staffId)?.name || 'a rep'}, ${fmtDate(s.repPayouts[0].at)}.</p>` : ''}`
          : html`<p class="muted">No rep sales yet.</p>`)}
      </div>
    `);
  };

  render();
  ctx.onChange(render);
  return bindActions(root, {
    add: () => openRepEditor(null),
    edit: (el) => openRepEditor(store.repFor(el.dataset.id)),
    pay: (el) => openPay(el.dataset.id),
    settings: async (data) => {
      try {
        await store.saveRepSettings({ enabled: !!data.enabled, type: data.type, value: Number(data.value), linkDays: Number(data.linkDays), onlyCheckedIn: !!data.onlyCheckedIn });
        toast('Rep rules saved');
      } catch (err) { toast(err.message, 'error'); }
    },
  });
}
