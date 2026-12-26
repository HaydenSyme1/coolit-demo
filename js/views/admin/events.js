// Manager: list of events and the create/edit event sheet.
import { html, icon, bindActions, openSheet, toast, money, money0, count, pct, relDay, fmtTime, fmtDate, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { pageHeader } from './common.js';

const COLORS = ['#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff9f0a', '#30d158', '#64d2ff', '#ff6482'];

const toLocalInput = (iso) => {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Create or edit an event, including its ticket releases. */
export function openEventEditor(existing, onSaved) {
  const s = store.getState();
  const e = existing ? structuredClone(existing) : {
    title: '', tag: '', venueId: s.venues[0].id, capacity: 500, color: COLORS[0], description: '', lineup: '',
    start: (() => { const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(22, 30, 0, 0); return d.toISOString(); })(),
    end: null, status: 'draft',
    tiers: [
      { id: `t${Date.now()}a`, name: 'Early Bird', price: 2, allocation: 150, sold: 0 },
      { id: `t${Date.now()}b`, name: '1st Release', price: 4, allocation: 250, sold: 0 },
      { id: `t${Date.now()}c`, name: 'On the Night', price: 6, allocation: 0, sold: 0, door: true },
    ],
  };
  const startTime = fmtTime(e.start);
  const endTime = e.end ? fmtTime(e.end) : '04:00';
  let error = '';

  // Keep in-progress form values when the sheet re-renders (e.g. adding a tier).
  const readForm = (form) => {
    const fd = new FormData(form);
    e.title = fd.get('title'); e.tag = fd.get('tag'); e.venueId = fd.get('venueId');
    e.capacity = Number(fd.get('capacity')); e.description = fd.get('description'); e.lineup = fd.get('lineup');
    e._template = !!fd.get('template');
    e.color = fd.get('color') || e.color; e._date = fd.get('date'); e._start = fd.get('startTime'); e._end = fd.get('endTime');
    e.tiers = e.tiers.map((t, i) => ({ ...t, name: fd.get(`tier-name-${i}`), price: Number(fd.get(`tier-price-${i}`)), allocation: t.door ? 0 : Number(fd.get(`tier-alloc-${i}`)) }));
  };

  openSheet({
    size: 'sheet-lg',
    render: () => html`
      <h2 class="sheet-title">${existing ? 'Edit event' : 'New event'}</h2>
      <form data-form="save" class="event-form" id="event-form">
        <div class="field"><label for="ef-title">Event name</label><input class="input" id="ef-title" name="title" value="${e.title}" required placeholder="e.g. Halloween Takeover"></div>
        <div class="field-row">
          <div class="field"><label for="ef-tag">Tagline badge</label><input class="input" id="ef-tag" name="tag" value="${e.tag}" placeholder="e.g. Halloween Special"></div>
          <div class="field"><label for="ef-venue">Venue</label><select class="input" id="ef-venue" name="venueId">${s.venues.map((v) => html`<option value="${v.id}" ${v.id === e.venueId ? 'selected' : ''}>${v.name}</option>`)}</select></div>
        </div>
        <div class="field-row three">
          <div class="field"><label for="ef-date">Date</label><input class="input" type="date" id="ef-date" name="date" value="${e._date || toLocalInput(e.start)}" required></div>
          <div class="field"><label for="ef-st">Doors</label><input class="input" type="time" id="ef-st" name="startTime" value="${e._start || startTime}" required></div>
          <div class="field"><label for="ef-et">Close</label><input class="input" type="time" id="ef-et" name="endTime" value="${e._end || endTime}" required></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="ef-cap">Venue capacity</label><input class="input" type="number" min="1" id="ef-cap" name="capacity" value="${e.capacity}" required></div>
          <div class="field"><span class="label">Colour</span><div class="color-row">${COLORS.map((c) => html`<label class="color-dot" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === e.color ? 'checked' : ''} aria-label="${c}"><span></span></label>`)}</div></div>
        </div>
        <div class="field"><label for="ef-desc">Description</label><textarea class="input" id="ef-desc" name="description" rows="3">${e.description}</textarea></div>
        <div class="field"><label for="ef-lineup">Music / lineup</label><input class="input" id="ef-lineup" name="lineup" value="${e.lineup}" placeholder="House · Hip-Hop · Pop"></div>

        <div class="section-head"><h3 class="eyebrow">Ticket releases</h3><button type="button" class="btn btn-glass btn-sm" data-action="addTier">${icon('plus', 15)}Add release</button></div>
        <p class="hint" style="margin-top:-.4rem;margin-bottom:.6rem">Releases sell in order: the next one unlocks when the one above sells out.</p>
        <div class="tier-editor">
          <div class="te-head"><span>Name</span><span>Price £</span><span>Allocation</span><span></span></div>
          ${e.tiers.map((t, i) => html`<div class="te-row ${t.door ? 'door' : ''}">
            <input class="input" name="tier-name-${i}" value="${t.name}" required aria-label="Release name">
            <input class="input" type="number" step="0.01" min="0" name="tier-price-${i}" value="${t.price}" required aria-label="Price">
            ${t.door ? html`<span class="faint te-door">On the door</span>` : html`<input class="input" type="number" min="${t.sold || 0}" name="tier-alloc-${i}" value="${t.allocation}" required aria-label="Allocation">`}
            ${t.sold ? html`<span class="faint te-sold" title="Already sold">${t.sold} sold</span>` : html`<button type="button" class="icon-btn" data-action="removeTier" data-i="${i}" aria-label="Remove release">${icon('trash', 15)}</button>`}
          </div>`)}
        </div>
        ${existing?.recurring ? html`<label class="check"><input type="checkbox" name="template" ${e._template ? 'checked' : ''}><span>Use these details for future weeks too. Weeks already on sale don’t change.</span></label>` : ''}
        ${error ? html`<p class="pin-error">${error}</p>` : ''}
        <div class="btn-row">
          <button type="button" class="btn btn-glass" data-action="__close">Cancel</button>
          ${existing ? '' : html`<button type="submit" class="btn btn-glass" name="publish" value="0">Save draft</button>`}
          <button type="submit" class="btn btn-primary" name="publish" value="1">${existing ? 'Save changes' : 'Publish'}</button>
        </div>
      </form>`,
    handlers: {
      addTier(el, ev, sheet) {
        readForm(sheet.el.querySelector('#event-form'));
        const doorIdx = e.tiers.findIndex((t) => t.door);
        const tier = { id: `t${Date.now()}`, name: `Release ${e.tiers.length}`, price: 5, allocation: 100, sold: 0 };
        if (doorIdx >= 0) e.tiers.splice(doorIdx, 0, tier); else e.tiers.push(tier);
        sheet.update();
      },
      removeTier(el, ev, sheet) {
        readForm(sheet.el.querySelector('#event-form'));
        e.tiers.splice(Number(el.dataset.i), 1);
        sheet.update();
      },
      async save(data, form, ev, sheet) {
        readForm(form);
        const [y, m, d] = e._date.split('-').map(Number);
        const [sh, sm] = e._start.split(':').map(Number);
        const [eh, em] = e._end.split(':').map(Number);
        const start = new Date(y, m - 1, d, sh, sm);
        const end = new Date(y, m - 1, d, eh, em);
        if (end <= start) end.setDate(end.getDate() + 1);
        const online = e.tiers.filter((t) => !t.door).reduce((a, t) => a + t.allocation, 0);
        error = '';
        if (!e.tiers.some((t) => !t.door)) error = 'Add at least one online release.';
        else if (online > e.capacity) error = `Releases total ${online} tickets but capacity is ${e.capacity}.`;
        // Paying on the door shouldn't be cheaper than the last online price. Ask once, then allow it.
        const door = e.tiers.find((t) => t.door);
        const top = Math.max(...e.tiers.filter((t) => !t.door).map((t) => t.price));
        if (!error && door && door.price < top && e._doorOk !== door.price) {
          e._doorOk = door.price;
          error = `The door price (${money(door.price)}) is lower than your last online price (${money(top)}), so waiting would be cheaper. Save again to keep it.`;
        }
        if (error) { sheet.update(); return; }
        const publish = ev.submitter?.value !== '0';
        const { _date, _start, _end, _doorOk, _template, ...clean } = e;
        try {
          await store.saveEvent({ ...clean, start: start.toISOString(), end: end.toISOString(), status: existing ? existing.status : publish ? 'published' : 'draft' });
          if (_template) await store.saveSeriesTemplate(e.id);
        } catch (err) {
          error = err.message;
          sheet.update();
          return;
        }
        toast(existing ? 'Event updated' : publish ? 'Event published' : 'Draft saved');
        sheet.close();
        if (onSaved) onSaved();
      },
    },
  });
}

/** Short date for a week chip, e.g. "Fri 13". */
const weekLabel = (d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });

/** Upcoming events grouped into one entry per weekly night (one-off events stand alone). Soonest first. */
export function groupBySeries(list) {
  const groups = new Map();
  for (const e of list) {
    const key = e.seriesKey || e.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  return [...groups.values()];
}

export default function events(root, ctx) {
  let filter = 'all';
  const render = () => {
    const all = store.upcomingEvents({ includeDrafts: true });
    const list = all.filter((e) => filter === 'all' || e.status === filter);
    const groups = groupBySeries(list);
    const nights = groupBySeries(all).length;
    root.innerHTML = String(html`
      ${pageHeader('Events', `${nights} night${nights === 1 ? '' : 's'} · ${all.length} dates on sale · tap a night to flick through its weeks`, html`<button class="btn btn-primary" data-action="new">${icon('plus', 18)}New event</button>`)}
      <div class="segmented" style="margin-bottom:1rem">
        ${[['all', 'All'], ['published', 'Live'], ['draft', 'Drafts']].map(([k, l]) => html`<button data-action="filter" data-f="${k}" class="${filter === k ? 'active' : ''}">${l}</button>`)}
      </div>
      ${groups.length ? html`<div class="event-cards">${groups.map((weeks) => {
        const e = weeks[0];
        const sold = store.soldCount(e);
        const st = e.capacity ? sold / e.capacity : 0;
        const tier = store.currentTier(e);
        const ahead = weeks.reduce((a, w) => a + store.soldCount(w), 0);
        return html`<article class="card glass tap admin-event" data-action="open" data-id="${e.id}" style="--c:${e.color}">
          <div class="ae-band"></div>
          <div class="ae-top"><span class="badge tint" style="--c:${e.color}">${relDay(e.start)}</span>${e.status === 'draft' ? html`<span class="badge">Draft</span>` : html`<span class="badge green">Live</span>`}${e.recurring ? html`<span class="badge">Weekly</span>` : ''}</div>
          <h3 class="h2">${e.title}</h3>
          <p class="muted">${store.venue(e.venueId).name} · ${fmtTime(e.start)}</p>
          <div class="ae-stats">
            <div><small>Sold</small><b class="tabnum">${count(sold)}</b></div>
            <div><small>Revenue</small><b class="tabnum">${money0(store.revenueOf(e))}</b></div>
            <div><small>On sale</small><b>${tier ? money(tier.price) : 'Sold out'}</b></div>
          </div>
          <div class="progress ${st > 0.85 ? 'warn' : 'blue'}"><i style="width:${st * 100}%"></i></div>
          <p class="faint" style="font-size:.78rem;margin-top:.4rem">${pct(st)} of ${count(e.capacity)} capacity${tier ? ` · ${tier.name}` : ''}</p>
          ${weeks.length > 1 ? html`<div class="ae-weeks" aria-label="Weeks on sale">
            ${weeks.map((w) => {
              const p = w.capacity ? store.soldCount(w) / w.capacity : 0;
              return html`<button class="ae-week" data-action="open" data-id="${w.id}" title="${fmtDate(w.start)} · ${count(store.soldCount(w))} sold">
                <span>${weekLabel(w.start)}</span><i style="--p:${Math.min(1, p) * 100}%"></i></button>`;
            })}
            <span class="ae-weeks-sum faint">${count(ahead)} sold across ${weeks.length} weeks</span>
          </div>` : ''}
        </article>`;
      })}</div>` : emptyState('calendar', 'Nothing here', 'Create an event to start selling tickets.')}
    `);
  };
  render();
  ctx.onChange(render);
  return bindActions(root, {
    new: () => openEventEditor(null),
    filter: (el) => { filter = el.dataset.f; render(); },
    open: (el) => ctx.navigate(`/admin/events/${el.dataset.id}`),
  });
}
