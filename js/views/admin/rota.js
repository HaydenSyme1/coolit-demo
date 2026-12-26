// Manager: weekly shift rota across the upcoming nights.
import { html, icon, bindActions, openSheet, toast, money, money0, relDay, fmtDate, fmtTime, pct } from '../../ui.js';
import * as store from '../../store.js';
import { pageHeader, kpi, ROLES, ROLE_COLORS } from './common.js';

// "Tonight · 7 Nov", "Monday · 9 Nov", or just "Sat 14 Nov" when the day name already has the date.
function dayLabel(start) {
  const rel = relDay(start);
  const date = fmtDate(start, { day: 'numeric', month: 'short' });
  return rel.includes(date) ? rel : `${rel} · ${date}`;
}

// Minimum cover each night needs; used to flag gaps.
const REQUIRED = { Manager: 1, Door: 2, Security: 1 };

function openShiftEditor({ eventId, shift }) {
  const s = store.getState();
  const e = store.eventById(eventId || shift.eventId);
  const draft = shift ? { ...shift } : { eventId: e.id, staffId: s.staff.find((x) => x.active)?.id, role: 'Door', start: '22:00', end: '03:00' };
  const staffDefaultRole = (id) => store.staffById(id)?.role;
  if (!shift && draft.staffId) draft.role = staffDefaultRole(draft.staffId) || 'Door';

  openSheet({
    size: 'sheet-sm',
    render: () => {
      const conflicts = store.shiftConflicts(draft);
      return html`
        <h2 class="sheet-title">${shift ? 'Edit shift' : 'Add shift'}</h2>
        <p class="muted">${e.title} · ${relDay(e.start)} · ${store.venue(e.venueId).name}</p>
        <form data-form="save" style="margin-top:1rem">
          <div class="field"><label for="rf-staff">Staff member</label>
            <select class="input" id="rf-staff" name="staffId" data-change="staff">${s.staff.filter((x) => x.active).map((x) => html`<option value="${x.id}" ${x.id === draft.staffId ? 'selected' : ''}>${x.name} · ${x.role}</option>`)}</select></div>
          <div class="field"><label for="rf-role">Working as</label>
            <select class="input" id="rf-role" name="role">${ROLES.map((r) => html`<option ${r === draft.role ? 'selected' : ''}>${r}</option>`)}</select></div>
          <div class="field-row">
            <div class="field"><label for="rf-start">Start</label><input class="input" type="time" id="rf-start" name="start" value="${draft.start}" required></div>
            <div class="field"><label for="rf-end">Finish</label><input class="input" type="time" id="rf-end" name="end" value="${draft.end}" required></div>
          </div>
          ${conflicts.length ? html`<p class="warn-note">${icon('alert', 15)}Already on this night's rota as ${conflicts.map((c) => c.role).join(', ')}.</p>` : ''}
          <div class="btn-row">
            ${shift ? html`<button type="button" class="btn btn-danger" data-action="remove">${icon('trash', 16)}</button>` : ''}
            <button type="button" class="btn btn-glass" data-action="__close">Cancel</button>
            <button class="btn btn-primary">${shift ? 'Save' : 'Add to rota'}</button>
          </div>
        </form>`;
    },
    handlers: {
      staff(el, ev, sheet) {
        const form = el.form;
        draft.staffId = el.value;
        draft.role = staffDefaultRole(el.value) || draft.role;
        draft.start = form.start.value; draft.end = form.end.value;
        sheet.update();
      },
      async save(data, form, ev, sheet) {
        try {
          await store.saveShift({ ...(shift ? { id: shift.id } : {}), eventId: e.id, staffId: data.staffId, role: data.role, start: data.start, end: data.end, ...(shift ? {} : { confirmed: false }) });
        } catch (err) { toast(err.message, 'error', 4500); return; }
        toast(shift ? 'Shift updated' : `${store.staffById(data.staffId).name} added to ${e.title}`);
        sheet.close();
      },
      async remove(el, ev, sheet) {
        try { await store.removeShift(shift.id); toast('Shift removed'); sheet.close(); } catch (err) { toast(err.message, 'error'); }
      },
    },
  });
}

export default function rota(root, ctx) {
  const render = () => {
    const s = store.getState();
    const events = store.upcomingEvents({ includeDrafts: true }).slice(0, 7);
    const ids = new Set(events.map((e) => e.id));
    const shifts = s.shifts.filter((x) => ids.has(x.eventId));
    const cost = shifts.reduce((a, x) => a + store.shiftHours(x) * (store.staffById(x.staffId)?.hourlyRate || 0), 0);
    const hours = shifts.reduce((a, x) => a + store.shiftHours(x), 0);
    const unconfirmed = shifts.filter((x) => !x.confirmed).length;
    const revenue = events.reduce((a, e) => a + store.revenueOf(e), 0);
    let gaps = 0;

    const columns = events.map((e) => {
      const list = shifts.filter((x) => x.eventId === e.id).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
      const missing = Object.entries(REQUIRED).filter(([role, n]) => list.filter((x) => x.role === role).length < n)
        .map(([role, n]) => `${n - list.filter((x) => x.role === role).length} ${role}`);
      gaps += missing.length ? 1 : 0;
      const nightCost = list.reduce((a, x) => a + store.shiftHours(x) * (store.staffById(x.staffId)?.hourlyRate || 0), 0);
      return html`<section class="rota-col glass">
        <header class="rota-head" style="--c:${e.color}">
          <span class="eyebrow">${dayLabel(e.start)}</span>
          <b>${e.title}</b>
          <small class="faint">${store.venue(e.venueId).name} · doors ${fmtTime(e.start)}</small>
        </header>
        ${missing.length ? html`<p class="warn-note">${icon('alert', 14)}Needs ${missing.join(', ')}</p>` : html`<p class="ok-note">${icon('check', 14)}Fully staffed</p>`}
        <div class="rota-shifts">
          ${list.map((x) => {
            const st = store.staffById(x.staffId);
            return html`<button class="shift" data-action="edit" data-id="${x.id}" style="--c:${ROLE_COLORS[x.role] || '#8e8e93'}">
              <span class="shift-bar"></span>
              <span class="shift-main"><b>${st?.name || 'Unknown'}</b><small>${x.role} · ${x.start}–${x.end}</small></span>
              ${x.confirmed ? html`<span class="shift-ok" title="Confirmed">${icon('check', 13)}</span>` : html`<span class="shift-pending" title="Awaiting confirmation"></span>`}
            </button>`;
          })}
        </div>
        <button class="btn btn-glass btn-sm btn-block" data-action="add" data-event="${e.id}">${icon('plus', 15)}Add shift</button>
        <p class="rota-foot faint">${list.length} staff · ${money0(nightCost)}</p>
      </section>`;
    });

    root.innerHTML = String(html`
      ${pageHeader('Rota', 'Shifts for the next 7 nights. Staff confirm shifts from their scanner app.')}
      <div class="kpi-grid four">
        ${kpi('Shifts', String(shifts.length), { ico: 'clock', sub: `${hours.toFixed(0)} hours total` })}
        ${kpi('Labour cost', money0(cost), { ico: 'pound', sub: revenue ? `${pct(cost / revenue)} of ticket revenue` : '' })}
        ${kpi('Awaiting confirmation', String(unconfirmed), { ico: 'alert', tone: unconfirmed ? 'warn' : '' })}
        ${kpi('Nights short-staffed', String(gaps), { ico: 'users', tone: gaps ? 'warn' : '', sub: 'Min: 1 manager, 2 door, 1 security' })}
      </div>
      <div class="rota-board">${columns}</div>
    `);
  };
  render();
  ctx.onChange(render);
  return bindActions(root, {
    add: (el) => openShiftEditor({ eventId: el.dataset.event }),
    edit: (el) => openShiftEditor({ shift: store.getState().shifts.find((x) => x.id === el.dataset.id) }),
  });
}
