// Rota for all staff (door, bar, security, promoters and managers): your own shifts, and who
// else is working each night. Staff who aren't managers can't open the dashboard, so this is
// where they see the rota.
import { html, icon, bindActions, toast, relDay, fmtTime, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { roleBadge } from '../admin/common.js';

const initials = (name) => String(name || '?').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

export default function staffRota(root, ctx) {
  let tab = 'mine';

  const render = () => {
    const s = store.getState();
    const me = store.currentStaff();
    const now = Date.now();
    const night = (id) => store.eventById(id);
    const upcoming = (eventId) => { const e = night(eventId); return !e || new Date(e.end).getTime() > now; };
    const startOf = (x) => new Date(night(x.eventId)?.start || 0).getTime();

    // Your shifts (works even before the team rota is switched on in Supabase).
    const mine = s.shifts.filter((x) => x.staffId === me?.id && upcoming(x.eventId)).sort((a, b) => startOf(a) - startOf(b));
    const hours = mine.reduce((a, x) => a + store.shiftHours(x), 0);
    const toConfirm = mine.filter((x) => !x.confirmed).length;

    // Everyone, grouped by night.
    const team = (s.teamRota || []).filter((x) => upcoming(x.eventId));
    const nights = [];
    for (const x of team) {
      const g = nights.find((n) => n.eventId === x.eventId);
      g ? g.people.push(x) : nights.push({ eventId: x.eventId, people: [x] });
    }
    nights.sort((a, b) => startOf(a) - startOf(b));

    const nightTitle = (e) => (e ? e.title : 'Night not announced yet');
    const nightMeta = (e) => (e ? `${store.venue(e.venueId).name} · doors ${fmtTime(e.start)}` : '');

    root.innerHTML = String(html`
      <h1 class="h1 page-title">Rota</h1>
      <div class="segmented rota-tabs" role="tablist">
        <button data-action="tab" data-tab="mine" class="${tab === 'mine' ? 'active' : ''}" role="tab" aria-selected="${tab === 'mine'}">My shifts${toConfirm ? html` <span class="badge orange">${toConfirm}</span>` : ''}</button>
        <button data-action="tab" data-tab="team" class="${tab === 'team' ? 'active' : ''}" role="tab" aria-selected="${tab === 'team'}">Everyone</button>
      </div>

      ${tab === 'mine' ? html`
        ${mine.length ? html`
          <p class="muted rota-summary">${mine.length} upcoming shift${mine.length === 1 ? '' : 's'} · ${hours % 1 ? hours.toFixed(1) : hours} hours${toConfirm ? ` · ${toConfirm} to confirm` : ''}</p>
          <div class="list glass">${mine.map((x) => {
            const e = night(x.eventId);
            return html`<div class="row rota-row">
              <div class="row-ico" style="color:${e?.color || 'var(--blue)'}">${icon('clock', 18)}</div>
              <div class="row-main"><b>${e ? relDay(e.start) : ''} · ${nightTitle(e)}</b><small>${x.role} · ${x.start}–${x.end} (${store.shiftHours(x)}h)${e ? ` · ${store.venue(e.venueId).name}` : ''}</small></div>
              ${x.confirmed ? html`<span class="badge green">Confirmed</span>` : html`<button class="btn btn-primary btn-sm" data-action="confirm" data-id="${x.id}">Confirm</button>`}
            </div>`;
          })}</div>
          <p class="hint center rota-note">Confirming lets your manager know you’ll be there. Can’t make a shift? Tell your manager as soon as you can.</p>`
          : emptyState('clock', 'No shifts yet', 'When your manager puts you on the rota, your shifts show up here.')}`
      : s.teamRota == null
        ? emptyState('users', 'The full rota isn’t switched on yet', 'Your own shifts are under My shifts. Ask a manager to switch on the full rota.')
        : nights.length ? html`
          <p class="muted rota-summary">Who’s working over the next 2 weeks</p>
          ${nights.map(({ eventId, people }) => {
            const e = night(eventId);
            return html`<section class="rota-night">
              <div class="section-head"><h2 class="eyebrow" style="color:${e?.color || 'inherit'}">${e ? relDay(e.start) : ''} · ${nightTitle(e)}</h2><span class="faint count">${people.length}</span></div>
              ${e ? html`<p class="faint rota-venue">${nightMeta(e)}</p>` : ''}
              <div class="list glass">${people.map((p) => html`<div class="row ${p.isMe ? 'rota-me' : ''}">
                <span class="avatar">${initials(p.name)}</span>
                <div class="row-main"><b>${p.name}${p.isMe ? html` <span class="badge blue">You</span>` : ''}</b><small>${p.start}–${p.end}</small></div>
                ${roleBadge(p.role)}
              </div>`)}</div>
            </section>`;
          })}`
          : emptyState('users', 'No one is on the rota yet', 'Shifts for the next 2 weeks show here once a manager adds them.')}
    `);
  };

  render();
  ctx.onChange(render);
  return bindActions(root, {
    tab: (el) => { tab = el.dataset.tab; render(); },
    confirm: async (el) => {
      el.disabled = true;
      try { await store.confirmShift(el.dataset.id); toast('Shift confirmed'); } catch (err) { el.disabled = false; toast(err.message, 'error'); }
    },
  });
}
