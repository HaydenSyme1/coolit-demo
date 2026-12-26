// Manager: staff directory, roles, pay rates and sign-in emails (which decide app access).
import { html, icon, bindActions, openSheet, toast, confirmSheet, money, emptyState } from '../../ui.js';
import * as store from '../../store.js';
import { pageHeader, roleBadge, ROLES } from './common.js';

function openStaffEditor(existing) {
  const st = existing ? { ...existing } : { name: '', email: '', role: 'Door', phone: '', hourlyRate: 12.71, pin: '', active: true };
  let error = '';
  const me = store.currentStaff();
  openSheet({
    size: 'sheet-sm',
    render: () => html`
      <h2 class="sheet-title">${existing ? 'Edit staff member' : 'Add staff member'}</h2>
      <form data-form="save">
        <div class="field"><label for="sf-name">Full name</label><input class="input" id="sf-name" name="name" value="${st.name}" required autocomplete="off"></div>
        <div class="field"><label for="sf-email">Sign-in email</label><input class="input" id="sf-email" name="email" type="email" value="${st.email || ''}" autocomplete="off" placeholder="The email they use for their Cool It account">
          <small class="hint">The exact email they sign in to the app with (Google or email and password). Google sign-ins get access straight away. Everyone else enters a one-time code from you.</small></div>
        <div class="field-row">
          <div class="field"><label for="sf-role">Role</label><select class="input" id="sf-role" name="role">${ROLES.map((r) => html`<option ${r === st.role ? 'selected' : ''}>${r}</option>`)}</select></div>
          <div class="field"><label for="sf-rate">Hourly rate £</label><input class="input" id="sf-rate" name="hourlyRate" type="number" step="0.01" min="0" value="${st.hourlyRate}" required><small class="hint">UK minimum from April 2026: £12.71 (21 and over), £10.85 (18 to 20).</small></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="sf-phone">Phone</label><input class="input" id="sf-phone" name="phone" type="tel" value="${st.phone}" autocomplete="off"></div>
        </div>
        <p class="hint">Everyone signs in with their own account. Managers get the dashboard. Door and Security get the ticket scanner, and Bar gets the voucher scanner.</p>
        <label class="row" style="padding:.8rem 0"><div class="row-main"><b>Active</b><small>Inactive staff can't sign in or be rota'd</small></div><span class="switch"><input type="checkbox" name="active" ${st.active ? 'checked' : ''}><span></span></span></label>
        ${error ? html`<p class="pin-error">${error}</p>` : ''}
        <div class="btn-row"><button type="button" class="btn btn-glass" data-action="__close">Cancel</button><button class="btn btn-primary">${existing ? 'Save' : 'Add'}</button></div>
      </form>`,
    handlers: {
      async save(data, form, ev, sheet) {
        Object.assign(st, data, { active: !!data.active });
        try {
          await store.saveStaff({
            ...(existing ? { id: existing.id } : {}),
            name: data.name.trim(), email: data.email.trim(), role: data.role, phone: data.phone.trim(),
            hourlyRate: Number(data.hourlyRate), active: !!data.active,
          });
        } catch (err) {
          error = err.message;
          sheet.update();
          return;
        }
        // Tell the manager whether access is live yet (it is if they already have an account).
        const saved = store.getState().staff.find((x) => x.email && x.email === data.email.trim().toLowerCase());
        const first = data.name.trim().split(' ')[0];
        if (saved && !saved.userId && saved.active && !saved.email.endsWith('@demo.invalid')) { sheet.close(); openAccessCode(saved); return; }
        else toast(existing ? 'Staff updated' : `${first} added and has access now`);
        sheet.close();
        // Editing yourself out of the manager role takes you out of the dashboard.
        if (existing && me && existing.id === me.id && store.getState().session.role !== 'manager') location.hash = '#/';
      },
    },
  });
}

/** Does this staff member match what was typed? Name, email, phone, role or rep code. */
function matches(x, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  const rep = store.repFor(x.id)?.code || '';
  const text = [x.name, x.email, x.role, rep].join(' ').toLowerCase();
  if (q.split(/\s+/).every((word) => text.includes(word))) return true;
  // Phone numbers: ignore spaces and dashes ("07700 900102" matches "0770090").
  return digits.length >= 3 && String(x.phone || '').replace(/\D/g, '').includes(digits);
}

/** Make a one-time code and show it, ready to send. */
async function openAccessCode(st) {
  let code;
  try { code = await store.createStaffCode(st.id); } catch (err) { toast(err.message, 'error', 5000); return; }
  const shown = `${code.slice(0, 5)}-${code.slice(5)}`;
  const first = st.name.split(' ')[0];
  const message = `Hi ${first}, here’s your Cool It staff code: ${shown}\n\n1. Open ${location.origin}${location.pathname}\n2. Sign in, or create an account, with ${st.email}\n3. Go to Profile, tap Enter code and type it in\n\nIt works once and lasts 7 days.`;
  openSheet({
    size: 'sheet-sm',
    render: () => html`
      <h2 class="sheet-title">Staff code for ${first}</h2>
      <p class="muted">Send this to ${first} yourself. It only works on the account for <b>${st.email}</b>, once, for the next 7 days.</p>
      <p class="staff-code tabnum">${shown}</p>
      <div class="btn-row"><button class="btn btn-glass" data-action="__close">Done</button><button class="btn btn-primary" data-action="send">${icon(navigator.share ? 'send' : 'copy', 17)}${navigator.share ? 'Send code' : 'Copy message'}</button></div>`,
    handlers: {
      send: async () => {
        if (navigator.share) { try { await navigator.share({ text: message }); } catch { /* cancelled */ } return; }
        try { await navigator.clipboard.writeText(message); toast('Message copied'); } catch { prompt('Copy this message:', message); }
      },
    },
  });
}

export default function staffPage(root, ctx) {
  let roleFilter = 'All';
  let query = '';

  // The header and search box are drawn once, so typing is never interrupted; the rest redraws.
  root.innerHTML = String(html`
    ${pageHeader('Staff', ' ', html`<button class="btn btn-primary" data-action="add">${icon('plus', 18)}Add staff</button>`)}
    <label class="staff-search glass-lite">
      ${icon('search', 18, 'faint')}
      <input type="search" id="staff-q" placeholder="Search by name, email, phone or role" autocomplete="off" spellcheck="false" aria-label="Search staff">
      <button type="button" class="icon-btn staff-search-clear" data-action="clearSearch" aria-label="Clear search" hidden>${icon('close', 14)}</button>
    </label>
    <div id="staff-body"></div>`);
  const body = root.querySelector('#staff-body');
  const input = root.querySelector('#staff-q');

  const render = () => {
    const s = store.getState();
    root.querySelector('.page-head .muted').textContent = `${s.staff.filter((x) => x.active).length} active team members`;
    const inRole = s.staff.filter((x) => roleFilter === 'All' || x.role === roleFilter);
    const list = inRole.filter((x) => matches(x, query));
    root.querySelector('.staff-search-clear').hidden = !query;
    const upcomingIds = new Set(store.upcomingEvents({ includeDrafts: true }).map((e) => e.id));
    body.innerHTML = String(html`
      <div class="chips" style="margin-bottom:1rem">${['All', ...ROLES].map((r) => html`<button class="chip ${r === roleFilter ? 'active' : ''}" data-action="filter" data-r="${r}">${r}</button>`)}</div>
      ${query.trim() ? html`<p class="faint staff-count">${list.length} of ${inRole.length} ${inRole.length === 1 ? 'person' : 'people'} match “${query.trim()}”</p>` : ''}
      ${list.length ? html`<div class="staff-grid">${list.map((x) => {
        const shifts = s.shifts.filter((sh) => sh.staffId === x.id && upcomingIds.has(sh.eventId));
        const hours = shifts.reduce((a, sh) => a + store.shiftHours(sh), 0);
        return html`<article class="card glass staff-card ${x.active ? '' : 'inactive'}">
          <div class="sc-row"><span class="avatar lg">${x.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}</span>
            <div class="row-main"><b>${x.name}</b><small>${x.phone || 'No phone'}</small></div>
            <button class="icon-btn" data-action="edit" data-id="${x.id}" aria-label="Edit ${x.name}">${icon('edit', 16)}</button></div>
          <div class="sc-meta">${roleBadge(x.role)}${x.active ? '' : html`<span class="badge">Inactive</span>`}${x.id === s.session.staffId ? html`<span class="badge blue">You</span>` : ''}${store.repFor(x.id)?.active ? html`<span class="badge tint" style="--c:#ff375f">Rep · ${store.repFor(x.id).code}</span>` : ''}<span class="faint">${money(x.hourlyRate)}/h</span></div>
          <p class="sc-access">${!x.email
            ? html`${icon('alert', 13)}No sign-in email, so no app access`
            : x.userId
              ? html`${icon('check', 13)}${x.email} · ${({ Manager: 'dashboard access', Door: 'scanner access', Security: 'scanner access', Bar: 'voucher scanner' })[x.role] || 'rota access'}`
              : x.email.endsWith('@demo.invalid')
                ? html`<span class="faint">${icon('user', 13)}Demo staff member (sample data, can’t sign in)</span>`
                : html`<span class="sc-waiting">${icon('clock', 13)}${x.email} · no access yet</span>`}</p>
          <div class="sc-stats"><div><small>Shifts this week</small><b>${shifts.length}</b></div><div><small>Hours</small><b>${hours.toFixed(1)}</b></div><div><small>Est. pay</small><b>${money(hours * x.hourlyRate)}</b></div></div>
          ${x.active && x.email && !x.userId && !x.email.endsWith('@demo.invalid') ? html`<button class="btn btn-primary btn-sm" data-action="code" data-id="${x.id}">${icon('lock', 14)}Get staff code</button>` : ''}
          <button class="btn btn-glass btn-sm danger-text" data-action="remove" data-id="${x.id}" ${x.id === s.session.staffId ? 'disabled' : ''}>${icon('trash', 14)}Remove</button>
        </article>`;
      })}</div>` : query.trim()
        ? emptyState('search', `No one matches “${query.trim()}”`, roleFilter === 'All' ? 'Check the spelling, or search by email or phone.' : `Searching ${roleFilter} only. Try All roles.`, html`<button class="btn btn-glass" data-action="clearSearch">Clear search</button>`)
        : emptyState('users', 'No staff in this role', 'Add someone to start building rotas.')}
    `);
  };
  const onSearch = () => { query = input.value; render(); };
  input.addEventListener('input', onSearch);
  render();
  ctx.onChange(render);
  const unbind = bindActions(root, {
    add: () => openStaffEditor(null),
    edit: (el) => openStaffEditor(store.staffById(el.dataset.id)),
    code: (el) => openAccessCode(store.staffById(el.dataset.id)),
    filter: (el) => { roleFilter = el.dataset.r; render(); },
    clearSearch: () => { input.value = ''; query = ''; render(); input.focus(); },
    remove: async (el) => {
      const st = store.staffById(el.dataset.id);
      if (await confirmSheet({ title: `Remove ${st.name}?`, message: 'They will be taken off all rota shifts and lose app access.', confirmLabel: 'Remove', danger: true })) {
        try {
          await store.removeStaff(st.id);
          toast(`${st.name} removed`);
        } catch (err) { toast(err.message, 'error', 4500); }
      }
    },
  });
  return () => { unbind(); input.removeEventListener('input', onSearch); };
}
