// Manager: advertising partners (local businesses), placements and performance.
import { html, icon, bindActions, openSheet, toast, confirmSheet, money, money0, count, pct, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { pageHeader, kpi } from './common.js';
import { partnerCard } from '../customer/offer.js';

const PLACEMENTS = [
  ['home', 'Home feed', 'Shown on the events screen'],
  ['ticket', 'On tickets', 'Shown under the QR for nearby venues'],
  ['checkout', 'After checkout', 'Shown on the purchase confirmation'],
];

function openPartnerEditor(existing) {
  const s = store.getState();
  const p = existing ? structuredClone(existing) : {
    name: '', category: 'Late-night food', emoji: '🍔', color: '#ff9f0a', offer: '', code: '',
    venueIds: [], walkMins: 3, placements: ['home', 'ticket'], weeklyFee: 40, active: true,
  };
  openSheet({
    size: 'sheet-lg',
    render: () => html`
      <h2 class="sheet-title">${existing ? 'Edit partner' : 'New partner'}</h2>
      <p class="muted">Local businesses pay a weekly fee to show offers to customers near your venues.</p>
      <form data-form="save" style="margin-top:1rem">
        <div class="field-row">
          <div class="field"><label for="pf-name">Business name</label><input class="input" id="pf-name" name="name" value="${p.name}" required></div>
          <div class="field"><label for="pf-cat">Category</label><input class="input" id="pf-cat" name="category" value="${p.category}" required></div>
        </div>
        <div class="field-row three">
          <div class="field"><label for="pf-emoji">Icon (emoji)</label><input class="input" id="pf-emoji" name="emoji" value="${p.emoji}" maxlength="4"></div>
          <div class="field"><label for="pf-color">Accent</label><input class="input" type="color" id="pf-color" name="color" value="${p.color}" style="padding:.3rem"></div>
          <div class="field"><label for="pf-walk">Walk (mins)</label><input class="input" type="number" min="0" id="pf-walk" name="walkMins" value="${p.walkMins}"></div>
        </div>
        <div class="field"><label for="pf-offer">Offer headline</label><input class="input" id="pf-offer" name="offer" value="${p.offer}" required maxlength="60" placeholder="e.g. 20% off after 2am"></div>
        <div class="field-row">
          <div class="field"><label for="pf-code">Redemption code</label><input class="input" id="pf-code" name="code" value="${p.code}" required style="text-transform:uppercase"></div>
          <div class="field"><label for="pf-fee">Weekly fee £</label><input class="input" type="number" min="0" step="1" id="pf-fee" name="weeklyFee" value="${p.weeklyFee}" required></div>
        </div>
        <div class="field"><span class="label">Show near these venues</span><div class="pill-wrap">${s.venues.map((v) => html`<label class="check-pill"><input type="checkbox" name="venue-${v.id}" ${p.venueIds.includes(v.id) ? 'checked' : ''}>${v.name}</label>`)}</div></div>
        <div class="field"><span class="label">Placements</span><div class="pill-wrap">${PLACEMENTS.map(([k, l]) => html`<label class="check-pill"><input type="checkbox" name="place-${k}" ${p.placements.includes(k) ? 'checked' : ''}>${l}</label>`)}</div></div>
        <label class="row setting"><div class="row-main"><b>Campaign live</b><small>Pause any time without losing stats</small></div><span class="switch"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}><span></span></span></label>
        <div class="btn-row"><button type="button" class="btn btn-glass" data-action="__close">Cancel</button><button class="btn btn-primary">${existing ? 'Save' : 'Add partner'}</button></div>
      </form>`,
    handlers: {
      async save(data, form, ev, sheet) {
        const venueIds = s.venues.filter((v) => data[`venue-${v.id}`]).map((v) => v.id);
        const placements = PLACEMENTS.filter(([k]) => data[`place-${k}`]).map(([k]) => k);
        if (!venueIds.length || !placements.length) { toast('Pick at least one venue and placement', 'error'); return; }
        try {
          await store.savePartner({
            ...(existing ? { id: existing.id } : {}),
            name: data.name.trim(), category: data.category.trim(), emoji: data.emoji || '⭐', color: data.color,
            offer: data.offer.trim(), code: data.code.trim().toUpperCase(), walkMins: Number(data.walkMins) || 0,
            weeklyFee: Number(data.weeklyFee) || 0, active: !!data.active, venueIds, placements,
          });
        } catch (err) { toast(err.message, 'error', 4500); return; }
        toast(existing ? 'Partner updated' : 'Partner added');
        sheet.close();
      },
    },
  });
}

export default function partners(root, ctx) {
  const render = () => {
    const s = store.getState();
    const list = s.partners;
    const active = list.filter((p) => p.active);
    const imps = list.reduce((a, p) => a + p.impressions, 0);
    const clicks = list.reduce((a, p) => a + p.clicks, 0);
    const weekly = active.reduce((a, p) => a + p.weeklyFee, 0);

    root.innerHTML = String(html`
      ${pageHeader('Partners', 'Sell ad space to local businesses near your venues.', html`<button class="btn btn-primary" data-action="add">${icon('plus', 18)}New partner</button>`)}
      <div class="kpi-grid four">
        ${kpi('Weekly ad income', money0(weekly), { ico: 'pound', tone: 'hero', sub: `${money0(weekly * 52)} a year at this rate` })}
        ${kpi('Active partners', String(active.length), { ico: 'megaphone', sub: `${list.length - active.length} paused` })}
        ${kpi('Impressions', count(imps), { ico: 'chart' })}
        ${kpi('Click-through', imps ? pct(clicks / imps, 1) : '—', { ico: 'trend', sub: `${count(clicks)} offer opens` })}
      </div>
      ${list.length ? html`<div class="partner-grid">${list.map((p) => html`
        <article class="card glass partner ${p.active ? '' : 'paused'}">
          <div class="pt-preview">${partnerCard(p, { compact: true })}</div>
          <div class="pt-head"><div><b>${p.name}</b><small class="muted"> · ${p.category}</small></div>${p.active ? html`<span class="badge green">Live</span>` : html`<span class="badge">Paused</span>`}</div>
          <div class="pt-stats">
            <div><small>Impressions</small><b class="tabnum">${count(p.impressions)}</b></div>
            <div><small>Opens</small><b class="tabnum">${count(p.clicks)}</b></div>
            <div><small>CTR</small><b class="tabnum">${p.impressions ? pct(p.clicks / p.impressions, 1) : '—'}</b></div>
            <div><small>Fee</small><b class="tabnum">${money(p.weeklyFee)}/wk</b></div>
          </div>
          <p class="faint pt-where">${icon('pin', 13)}${p.venueIds.length ? p.venueIds.map((id) => store.venue(id).name).join(', ') : 'All venues'}</p>
          <div class="btn-row" style="margin-top:.8rem">
            <button class="btn btn-glass btn-sm" data-action="toggle" data-id="${p.id}">${p.active ? 'Pause' : 'Resume'}</button>
            <button class="btn btn-glass btn-sm" data-action="edit" data-id="${p.id}">${icon('edit', 14)}Edit</button>
            <button class="btn btn-glass btn-sm danger-text" data-action="remove" data-id="${p.id}" aria-label="Remove">${icon('trash', 14)}</button>
          </div>
        </article>`)}</div>` : emptyState('megaphone', 'No partners yet', 'Add a local business to start earning from ad space.')}
    `);
  };
  render();
  ctx.onChange(render);
  return bindActions(root, {
    add: () => openPartnerEditor(null),
    edit: (el) => openPartnerEditor(store.getState().partners.find((p) => p.id === el.dataset.id)),
    toggle: async (el) => {
      const p = store.getState().partners.find((x) => x.id === el.dataset.id);
      try { await store.savePartner({ id: p.id, active: !p.active }); toast(!p.active ? `${p.name} is live` : `${p.name} paused`); }
      catch (err) { toast(err.message, 'error'); }
    },
    offer: () => {}, // preview cards are not interactive here
    remove: async (el) => {
      const p = store.getState().partners.find((x) => x.id === el.dataset.id);
      if (await confirmSheet({ title: `Remove ${p.name}?`, message: 'Their offer disappears from the app and stats are deleted.', confirmLabel: 'Remove', danger: true })) {
        try { await store.removePartner(p.id); toast('Partner removed'); } catch (err) { toast(err.message, 'error'); }
      }
    },
  });
}
