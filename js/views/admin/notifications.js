// Manager: write and send push notifications, schedule them, run automatic ones and see results.
import { html, icon, bindActions, toast, confirmSheet, count, pct, fmtDateTime, ago, relDay } from '../../ui.js';
import * as store from '../../store.js';
import { pageHeader, kpi, panel } from './common.js';
import { getServer, makePairCode, pairDevice } from '../../notify.js';

const AUTOMATIONS = [
  ['doorsOpen', 'Doors opening', 'Ticket holders get a reminder 30 minutes before doors.'],
  ['lowStock', 'Last few tickets', 'Everyone hears when a release is 90% sold, before the price goes up.'],
  ['almostFree', 'One night from free entry', 'Sent when someone is 1 stamp away from a free night.'],
  ['freeUnlocked', 'Free entry unlocked', 'Sent the moment someone collects enough stamps.'],
  ['shiftReminder', 'Staff shift reminders', 'Staff on the rota get a reminder 3 hours before doors.'],
];

const AUTO_NAMES = Object.fromEntries(AUTOMATIONS.map(([k, name]) => [k, name]));

const TITLE_MAX = 60;
const BODY_MAX = 160;

function templates() {
  const next = store.upcomingEvents()[0];
  const v = next ? store.venue(next.venueId) : null;
  const tier = next ? store.currentTier(next) : null;
  return [
    ['Release alert', next && {
      title: `${next.title} tickets are moving`,
      body: `${tier ? `${tier.name} is on now at £${tier.price.toFixed(2)}.` : 'Final tickets on the door.'} ${relDay(next.start)} at ${v.name}.`,
      url: `/event/${next.id}`, audience: 'all',
    }],
    ['Doors opening', next && {
      title: 'Doors open in 30 mins',
      body: `${next.title} at ${v.name}. Have your ticket ready, it works offline.`,
      url: '/tickets', audience: `event:${next.id}`,
    }],
    ['Last chance', next && {
      title: 'Last chance before door price',
      body: `Grab ${next.title} tickets now before they're gone.`,
      url: `/event/${next.id}`, audience: 'all',
    }],
    ['Rewards nudge', {
      title: "You're close to a free night",
      body: 'Come out this week to collect a stamp and unlock free entry.',
      url: '/rewards', audience: 'nearFree',
    }],
  ].filter(([, t]) => t);
}

const blankDraft = () => ({ title: '', body: '', url: '/', audience: 'all', when: 'now', sendAt: '' });

function localInputValue(d) {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
}

export default function notifications(root, ctx) {
  let draft = blankDraft();
  let pending = false;

  const audienceOptions = () => {
    const events = store.upcomingEvents();
    return [
      ['all', store.audienceLabel('all')],
      ...events.map((e) => [`event:${e.id}`, store.audienceLabel(`event:${e.id}`)]),
      ['nearFree', store.audienceLabel('nearFree')],
      ['staff', store.audienceLabel('staff')],
    ].map(([value, label]) => ({ value, label, size: store.audienceSize(value) }));
  };

  const linkOptions = () => [
    ['/', 'Home'],
    ...store.upcomingEvents().map((e) => [`/event/${e.id}`, `Event: ${e.title} (${relDay(e.start)})`]),
    ['/tickets', 'Tickets'],
    ['/rewards', 'Rewards'],
  ];

  const preview = () => html`
    <div class="phone-preview" aria-label="Lock screen preview">
      <div class="pp-time">${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
      <div class="pp-date">${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <div class="pp-note">
        <span class="pb-app"><img src="icons/logo.svg" alt=""></span>
        <span class="pb-text"><span class="pb-meta">COOL IT EVENTS <i>now</i></span>
          <b id="pv-title">${draft.title || 'Your title'}</b>
          <span id="pv-body">${draft.body || 'Your message shows here, just like on a customer’s lock screen.'}</span></span>
      </div>
    </div>`;

  const composer = () => {
    const aud = audienceOptions();
    const reach = store.audienceSize(draft.audience);
    return html`
      <form data-form="send" class="composer" autocomplete="off">
        <div class="chips tpl-chips">${templates().map(([name], i) => html`<button type="button" class="chip" data-action="template" data-i="${i}">${name}</button>`)}</div>
        <div class="field"><label for="nt-aud">Send to</label>
          <select class="input" id="nt-aud" name="audience">
            ${aud.map((a) => html`<option value="${a.value}" ${a.value === draft.audience ? 'selected' : ''}>${a.label} (${count(a.size)})</option>`)}
          </select>
        </div>
        <div class="field">
          <label for="nt-title">Title <span class="counter" id="ct-title">${draft.title.length}/${TITLE_MAX}</span></label>
          <input class="input" id="nt-title" name="title" maxlength="${TITLE_MAX}" value="${draft.title}" placeholder="e.g. MODA final release is live" required>
        </div>
        <div class="field">
          <label for="nt-body">Message <span class="counter" id="ct-body">${draft.body.length}/${BODY_MAX}</span></label>
          <textarea class="input" id="nt-body" name="body" maxlength="${BODY_MAX}" rows="3" placeholder="Keep it short. Most phones show about two lines." required>${draft.body}</textarea>
        </div>
        <div class="field"><label for="nt-url">Tapping it opens</label>
          <select class="input" id="nt-url" name="url">
            ${linkOptions().map(([value, label]) => html`<option value="${value}" ${value === draft.url ? 'selected' : ''}>${label}</option>`)}
          </select>
        </div>
        <div class="field"><span class="label">When</span>
          <div class="segmented when-seg">
            <label><input type="radio" name="when" value="now" ${draft.when === 'now' ? 'checked' : ''}><span>Send now</span></label>
            <label><input type="radio" name="when" value="later" ${draft.when === 'later' ? 'checked' : ''}><span>Schedule</span></label>
          </div>
        </div>
        <div class="field" id="when-later" ${draft.when === 'later' ? '' : 'hidden'}>
          <label for="nt-at">Send at</label>
          <input class="input" type="datetime-local" id="nt-at" name="sendAt" value="${draft.sendAt}" min="${localInputValue(new Date())}">
        </div>
        <p class="push-status" id="push-status">${icon('bell', 15)}<span>Checking push server…</span></p>
        <div class="composer-foot">
          <span class="muted" id="reach">${icon('users', 16)} <span><b>${count(reach)}</b> ${reach === 1 ? 'person sees' : 'people see'} it in the app<span id="reach-phones"></span></span></span>
          <button class="btn btn-primary" id="send-btn">${icon('send', 17)}<span>${draft.when === 'later' ? 'Schedule' : 'Send now'}</span></button>
        </div>
      </form>`;
  };

  const history = (n) => {
    const opens = store.opensOf(n);
    const status = n.status === 'scheduled'
      ? html`<span class="badge blue">Scheduled</span>`
      : n.status === 'cancelled' ? html`<span class="badge">Cancelled</span>` : html`<span class="badge green">Sent</span>`;
    return html`<tr>
      <td class="nt-cell"><b>${n.title}</b><small>${n.body}</small>${n.auto ? html`<span class="badge tint auto-badge" style="--c:#bf5af2">${icon('bolt', 12)}${AUTO_NAMES[n.auto] || 'Automatic'}</span>` : ''}</td>
      <td>${n.audienceLabel}</td>
      <td class="nowrap">${n.status === 'sent' ? html`<span title="${fmtDateTime(n.sentAt)}">${ago(n.sentAt)}</span>` : fmtDateTime(n.sendAt)}</td>
      <td class="num tabnum">${n.status === 'sent' ? count(n.recipients) : '–'}</td>
      <td class="num tabnum">${n.status === 'sent' ? html`${count(opens)} <span class="faint">${pct(n.recipients ? opens / n.recipients : 0)}</span>` : '–'}</td>
      <td class="num">${status}${n.status === 'scheduled' ? html` <button class="btn btn-glass btn-sm" data-action="cancel" data-id="${n.id}">Cancel</button>` : ''}
        ${n.push ? (n.push.error
          ? html`<small class="push-res bad">${n.push.error}</small>`
          : html`<small class="push-res">${icon('send', 12)} Pushed to ${count(n.push.sent)} phone${n.push.sent === 1 ? '' : 's'}${n.push.failed ? ` · ${n.push.failed} failed` : ''}</small>`) : ''}</td>
    </tr>`;
  };

  const render = () => {
    const s = store.getState();
    const N = s.notifications;
    const recentCut = Date.now() - 28 * 86400000;
    const recent = N.sent.filter((n) => n.status === 'sent' && new Date(n.sentAt).getTime() >= recentCut);
    const reached = recent.reduce((a, n) => a + n.recipients, 0);
    const opened = recent.reduce((a, n) => a + store.opensOf(n), 0);
    const scheduled = N.sent.filter((n) => n.status === 'scheduled').length;

    root.innerHTML = String(html`
      ${pageHeader('Notifications', 'Send alerts straight to customers’ lock screens.')}
      <div class="kpi-grid four">
        ${kpi('Notifications on', count(N.optedIn), { ico: 'bell', sub: `${pct(s.loyalty.members ? N.optedIn / s.loyalty.members : 0)} of ${count(s.loyalty.members)} members` })}
        ${kpi('Sent', count(recent.length), { ico: 'send', sub: `${count(reached)} delivered · last 28 days` })}
        ${kpi('Open rate', pct(reached ? opened / reached : 0), { ico: 'trend', sub: `${count(opened)} opens · last 28 days` })}
        ${kpi('Scheduled', count(scheduled), { ico: 'clock', sub: scheduled ? 'Waiting to send' : 'Nothing queued' })}
      </div>

      <div class="grid-2 compose-grid">
        ${panel('New notification', composer())}
        ${panel('Preview', preview(), { sub: 'How it looks on an iPhone lock screen' })}
      </div>
      <div class="pair-box glass-lite" id="pair-box" hidden></div>

      ${panel('Automatic notifications', html`
        <form data-form="noop" class="list auto-list">
          ${AUTOMATIONS.map(([key, name, desc]) => html`
            <label class="row setting"><div class="row-main"><b>${name}</b><small>${desc}</small></div>
              <span class="switch"><input type="checkbox" data-change="auto" data-key="${key}" ${N.automations[key] ? 'checked' : ''}><span></span></span></label>`)}
        </form>`, { sub: 'Sent for you when something happens. Each one goes once per night or person.' })}

      ${panel('History', N.sent.length ? html`
        <div class="table-wrap"><table class="table nt-table">
          <thead><tr><th>Notification</th><th>Audience</th><th>When</th><th class="num">Reached</th><th class="num">Opened</th><th class="num">Status</th></tr></thead>
          <tbody>${N.sent.slice(0, 30).map(history)}</tbody>
        </table></div>` : html`<p class="muted">Nothing sent yet.</p>`)}

      <p class="hint nt-note">${icon('alert', 14)} Everyone in the audience sees it in the app’s inbox. Lock-screen alerts only reach phones that have added the app to their Home Screen and allowed notifications. Opens are people who tapped it in the app.</p>
    `);
    showPushStatus();
  };

  // Real devices registered with the push server on this laptop.
  const showPushStatus = async () => {
    const srv = await getServer(true);
    const el = root.querySelector('#push-status span');
    if (!el) return;
    const box = el.parentElement;
    box.classList.toggle('warn', !srv || !srv.devices);
    showPairing(srv);
    if (srv?.via === 'supabase' && srv.devices == null) el.textContent = 'Push isn’t switched on in Supabase yet (see HOSTING.md). Notifications still show in the app.';
    else if (!srv) el.textContent = 'Push notifications aren’t set up, so only this device gets notifications.';
    else el.textContent = srv.devices ? `${srv.devices} phone${srv.devices === 1 ? '' : 's'} registered for push notifications` : 'No phones registered yet. On a phone, open the app and turn on push notifications in Profile.';
  };

  // Sending from other devices: the laptop makes a one-time code, the phone enters it.
  let pairCode = null;
  const showPairing = (srv) => {
    const box = root.querySelector('#pair-box');
    if (!box) return;
    // Online, managers send with their own account: no pairing needed.
    box.hidden = !srv || srv.via === 'supabase';
    if (box.hidden) return;
    if (srv.canSend === true) {
      box.innerHTML = String(pairCode
        ? html`<div class="pair-row">${icon('lock', 18)}<div class="row-main"><b>Pairing code: <span class="pair-code tabnum">${pairCode.code}</span></b>
            <small>On your phone, open the dashboard → Notifications and enter this code. Works once, for 10 minutes.</small></div></div>`
        : html`<div class="pair-row">${icon('send', 18)}<div class="row-main"><b>Send from your phone too</b>
            <small>Pair a phone once and it can send notifications from anywhere.</small></div>
            <button class="btn btn-glass btn-sm" data-action="pairCode">Pair a device</button></div>`);
    } else if (srv.canSend === 'paired') {
      box.innerHTML = String(html`<div class="pair-row ok">${icon('check', 18)}<div class="row-main"><b>This device is paired</b><small>Notifications you send here go to every registered phone.</small></div></div>`);
    } else {
      box.innerHTML = String(html`<form class="pair-row" data-form="pairSubmit" autocomplete="off">${icon('lock', 18)}
        <div class="row-main"><b>Pair this device to send pushes</b><small>On the laptop running the app, open Notifications → Pair a device, then enter the code here.</small></div>
        <input class="input pair-input" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="6-digit code" required aria-label="Pairing code">
        <button class="btn btn-primary btn-sm">Pair</button></form>`);
    }
  };

  // Re-render on data changes, but never while the manager is typing.
  const formFocused = () => root.querySelector('.composer')?.contains(document.activeElement) || root.querySelector('#pair-box')?.contains(document.activeElement);
  const refresh = () => { if (formFocused()) pending = true; else renderAll(); };
  const onFocusOut = () => setTimeout(() => { if (pending && !formFocused()) { pending = false; renderAll(); } }, 0);

  // Live preview, counters and reach while typing (no full re-render).
  const onInput = (e) => {
    const form = e.target.closest('.composer');
    if (!form) return;
    const d = Object.fromEntries(new FormData(form).entries());
    draft = { ...draft, ...d };
    const $ = (id) => root.querySelector(id);
    $('#pv-title').textContent = draft.title || 'Your title';
    $('#pv-body').textContent = draft.body || 'Your message shows here, just like on a customer’s lock screen.';
    $('#ct-title').textContent = `${draft.title.length}/${TITLE_MAX}`;
    $('#ct-body').textContent = `${draft.body.length}/${BODY_MAX}`;
    $('#when-later').hidden = draft.when !== 'later';
    $('#send-btn span').textContent = draft.when === 'later' ? 'Schedule' : 'Send now';
    const reach = store.audienceSize(draft.audience);
    $('#reach b').textContent = count(reach);
    showPhones();
    if (draft.when === 'later' && !draft.sendAt) {
      const soon = new Date(Date.now() + 60 * 60000);
      draft.sendAt = localInputValue(soon);
      $('#nt-at').value = draft.sendAt;
    }
  };

  // How many of those people will also get a lock-screen alert (phones registered for push).
  const phones = {};
  const showPhones = async () => {
    const audience = draft.audience;
    if (!(audience in phones)) phones[audience] = await store.pushPhonesFor(audience);
    const el = root.querySelector('#reach-phones');
    const n = phones[audience];
    if (!el || audience !== draft.audience) return;
    el.textContent = n == null ? '' : ` · ${count(n)} phone${n === 1 ? '' : 's'} get a lock-screen alert`;
  };
  const renderAll = () => { render(); showPhones(); };

  renderAll();
  ctx.onChange(refresh);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onInput);
  root.addEventListener('focusout', onFocusOut);
  const tick = setInterval(refresh, 15000); // opens climb in the demo

  const unbind = bindActions(root, {
    template: (el) => {
      const t = templates()[Number(el.dataset.i)]?.[1];
      if (!t) return;
      draft = { ...draft, ...t };
      renderAll();
      root.querySelector('#nt-title')?.focus();
    },
    send: async (data) => {
      const later = data.when === 'later';
      if (later && !data.sendAt) { toast('Pick a time to send it', 'error'); return; }
      const reach = store.audienceSize(data.audience);
      const ok = await confirmSheet({
        title: later ? 'Schedule this notification?' : `Send to ${count(reach)} ${reach === 1 ? 'person' : 'people'}?`,
        message: `“${data.title.trim()}” will go to ${store.audienceLabel(data.audience).toLowerCase()} ${later ? `on ${fmtDateTime(new Date(data.sendAt))}` : 'straight away'}.`,
        confirmLabel: later ? 'Schedule' : 'Send',
      });
      if (!ok) return;
      try {
        await store.sendNotification({ title: data.title, body: data.body, url: data.url, audience: data.audience, sendAt: later ? new Date(data.sendAt).toISOString() : null });
        toast(later ? 'Scheduled' : `Sent to ${count(reach)} ${reach === 1 ? 'person' : 'people'}`);
        draft = blankDraft();
        renderAll();
      } catch (err) {
        toast(err.message, 'error');
      }
    },
    cancel: async (el) => {
      if (await confirmSheet({ title: 'Cancel this notification?', message: 'It won’t be sent.', confirmLabel: 'Cancel it', danger: true })) {
        try { await store.cancelNotification(el.dataset.id); toast('Cancelled'); } catch (err) { toast(err.message, 'error'); }
      }
    },
    auto: async (el) => {
      try { await store.saveAutomations({ [el.dataset.key]: el.checked }); toast(`${AUTO_NAMES[el.dataset.key]} ${el.checked ? 'on' : 'off'}`); }
      catch (err) { el.checked = !el.checked; toast(err.message, 'error'); }
    },
    noop: () => {},
    pairCode: async () => {
      try { pairCode = await makePairCode(); showPairing(await getServer(true)); } catch (err) { toast(err.message, 'error'); }
      setTimeout(() => { pairCode = null; getServer(true).then(showPairing); }, 10 * 60000);
    },
    pairSubmit: async (data) => {
      try { await pairDevice(data.code); toast('Paired. This device can now send push notifications'); showPushStatus(); } catch (err) { toast(err.message, 'error', 4500); }
    },
  });

  return () => {
    unbind();
    clearInterval(tick);
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onInput);
    root.removeEventListener('focusout', onFocusOut);
  };
}
