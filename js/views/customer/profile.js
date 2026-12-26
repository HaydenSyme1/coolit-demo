// Profile: account details, stats and staff sign-in.
import { html, icon, bindActions, toast, confirmSheet, fmtDate, relDay } from '../../ui.js';
import * as store from '../../store.js';
import { openLogin, openStaffCode } from '../login.js';
import { openInbox, permission, requestPermission, pushBlocker } from '../../notify.js';
import { isStandalone, openInstallGuide } from '../../install.js';
import { signOutRemote } from '../../auth.js';

/** "Next: Tonight · Door 22:00–02:30", or a prompt when they have no shifts. */
function nextShift(s, staff) {
  const now = Date.now();
  const next = s.shifts
    .filter((x) => x.staffId === staff.id)
    .map((x) => ({ ...x, e: store.eventById(x.eventId) }))
    .filter((x) => x.e && new Date(x.e.end).getTime() > now)
    .sort((a, b) => new Date(a.e.start) - new Date(b.e.start))[0];
  return next ? `Next: ${relDay(next.e.start)} · ${next.role} ${next.start}–${next.end}` : 'Your shifts and who else is working';
}

export default function profile(root, ctx) {
  let editing = false;

  const render = () => {
    const s = store.getState();
    const u = s.user;
    const staff = store.currentStaff();
    const { current } = store.loyaltyLevel();
    const attended = store.myTickets().filter((t) => t.scannedAt).length;
    const perm = permission();
    const unread = s.inbox.filter((x) => !x.read).length;

    root.innerHTML = String(html`
      <h1 class="h1 page-title">Profile</h1>
      ${!store.hasAccount() ? html`
      <section class="card glass signed-out">
        <img src="icons/logo.svg" alt="" width="110" height="72">
        <h2 class="h2">You’re not signed in</h2>
        <p class="muted">Create a free account to buy tickets, collect stamps for free entry and get release alerts.</p>
        <a href="#/welcome?mode=signin&next=%2Fprofile" class="btn btn-primary btn-lg btn-block">Sign in</a>
        <a href="#/welcome?next=%2Fprofile" class="btn btn-glass btn-block">Create an account</a>
      </section>` : html`
      <section class="card glass profile-card">
        <span class="avatar xl">${u.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}</span>
        ${editing ? html`
          <form data-form="save" data-keep class="profile-form">
            <div class="field"><label for="pf-name">Name</label><input class="input" id="pf-name" name="name" value="${u.name}" required autocomplete="name"></div>
            <div class="field"><label for="pf-email">Email</label><input class="input" id="pf-email" name="email" type="email" value="${u.email}" readonly autocomplete="email"><small class="hint">Your sign-in email can’t be changed here yet.</small></div>
            <div class="field"><label for="pf-uni">University</label><input class="input" id="pf-uni" name="uni" value="${u.uni}" autocomplete="organization"></div>
            <div class="btn-row"><button type="button" class="btn btn-glass" data-action="cancel">Cancel</button><button class="btn btn-primary">Save</button></div>
          </form>` : html`
          <div class="profile-info">
            <h2 class="h2">${u.name}</h2>
            <p class="muted">${u.email}</p>
            <p class="faint">${u.uni} · member since ${fmtDate(u.joined, { month: 'short', year: 'numeric' })}</p>
          </div>
          <button class="icon-btn" data-action="edit" aria-label="Edit profile">${icon('edit', 17)}</button>`}
      </section>

      <div class="stat-trio">
        <div class="glass-lite"><b>${u.lifetimeVisits}</b><small>Nights out</small></div>
        <div class="glass-lite"><b>${u.stamps}</b><small>Stamps</small></div>
        <div class="glass-lite"><b>${current.name}</b><small>Level</small></div>
      </div>`}

      <div class="section-head"><h2 class="eyebrow">Staff</h2></div>
      <div class="list glass">
        ${staff ? html`
          <div class="row"><span class="avatar">${staff.name[0]}</span><div class="row-main"><b>${staff.name}</b><small>${staff.role} · ${s.session.via === 'pin' ? 'signed in with door PIN' : 'via your account'}</small></div></div>
          ${store.myRep() ? html`<a href="#/rep" class="row tap"><div class="row-ico">${icon('star', 18)}</div><div class="row-main"><b>My rep links</b><small>Code ${store.myRep().code} · ${store.repStats(staff.id, 7).tickets} tickets this week</small></div>${icon('chevronRight', 18, 'faint')}</a>` : ''}
          ${store.canOpenScanner() ? html`<a href="#/scan" class="row tap"><div class="row-ico">${icon('scan', 18)}</div><div class="row-main"><b>${store.canScanTickets() ? 'Door scanner' : 'Voucher scanner'}</b><small>${store.canScanTickets() ? 'Scan tickets & vouchers' : 'Scan drink vouchers'}</small></div>${icon('chevronRight', 18, 'faint')}</a>` : ''}
          <a href="#/rota" class="row tap"><div class="row-ico">${icon('clock', 18)}</div><div class="row-main"><b>Rota</b><small>${nextShift(s, staff)}</small></div>${icon('chevronRight', 18, 'faint')}</a>
          ${s.session.role === 'manager' ? html`<a href="#/admin" class="row tap"><div class="row-ico">${icon('chart', 18)}</div><div class="row-main"><b>Manager dashboard</b><small>Sales, staff, rota & partners</small></div>${icon('chevronRight', 18, 'faint')}</a>` : ''}
          ${s.session.via === 'pin' ? html`<button class="row tap" style="width:100%;text-align:left" data-action="logout"><div class="row-ico">${icon('logout', 18)}</div><div class="row-main"><b>End door PIN session</b></div></button>` : ''}`
        : html`
          ${store.isLiveMode() ? '' : html`<a href="#/admin" class="row tap"><div class="row-ico">${icon('chart', 18)}</div><div class="row-main"><b>Manager dashboard</b><small>For accounts on the team list</small></div>${icon('chevronRight', 18, 'faint')}</a>`}
          <div class="row"><div class="row-ico">${icon('lock', 18)}</div><div class="row-main"><b>Work for Cool It?</b><small>${store.hasAccount() ? 'Your manager will give you a one-time staff code.' : 'Create an account or sign in with the email your manager added.'}</small></div>${store.hasAccount() ? html`<button class="btn btn-glass btn-sm" data-action="staffCode">Enter code</button>` : ''}</div>`}
      </div>

      ${store.hasAccount() ? html`
      <div class="section-head"><h2 class="eyebrow">Notifications</h2></div>
      <div class="list glass">
        <label class="row tap"><div class="row-ico">${icon('bell', 18)}</div><div class="row-main"><b>Notifications</b><small>Ticket releases, door reminders and rewards</small></div>
          <span class="switch"><input type="checkbox" data-change="notify" ${u.notify ? 'checked' : ''} aria-label="Notifications"><span></span></span></label>
        ${u.notify ? (perm === 'granted'
          ? html`<div class="row"><div class="row-ico">${icon('check', 18)}</div><div class="row-main"><b>Push notifications on</b><small>You'll get them on your lock screen, even when the app is closed</small></div></div>`
          : perm === 'default'
            ? html`<button class="row tap" style="width:100%;text-align:left" data-action="allow"><div class="row-ico">${icon('lock', 18)}</div><div class="row-main"><b>Turn on push notifications</b><small>Lock-screen alerts so you don't miss a release</small></div>${icon('chevronRight', 18, 'faint')}</button>`
            : perm === 'denied'
              ? html`<div class="row"><div class="row-ico">${icon('alert', 18)}</div><div class="row-main"><b>Lock-screen alerts blocked</b><small>Turn them on in your phone's Settings → Notifications</small></div></div>`
              : html`<div class="row"><div class="row-ico">${icon('alert', 18)}</div><div class="row-main"><b>In-app only on this device</b><small>${pushBlocker() || 'Lock-screen alerts aren’t available here'}</small></div></div>`) : ''}
        <button class="row tap" style="width:100%;text-align:left" data-action="inbox"><div class="row-ico">${icon('megaphone', 18)}</div><div class="row-main"><b>Inbox</b><small>${unread ? `${unread} unread` : 'All caught up'}</small></div>${icon('chevronRight', 18, 'faint')}</button>
      </div>` : ''}

      <div class="section-head"><h2 class="eyebrow">App</h2></div>
      <div class="list glass">
        ${store.hasAccount() ? html`<div class="row"><div class="row-ico">${icon('ticket', 18)}</div><div class="row-main"><b>${attended} ticket${attended === 1 ? '' : 's'} scanned in</b><small>Tickets work offline once loaded</small></div></div>` : ''}
        ${isStandalone() ? '' : html`<button class="row tap" style="width:100%;text-align:left" data-action="install"><div class="row-ico">${icon('plus', 18)}</div><div class="row-main"><b>Add to Home Screen</b><small>Use Cool It like an app, with push alerts</small></div>${icon('chevronRight', 18, 'faint')}</button>`}
        ${store.hasAccount() ? html`<button class="row tap" style="width:100%;text-align:left" data-action="signout"><div class="row-ico">${icon('logout', 18)}</div><div class="row-main"><b>Sign out</b><small>Signed in with ${({ apple: 'Apple', google: 'Google', email: 'email' })[s.account.provider] || s.account.provider} · ${s.account.email}</small></div></button>` : ''}
      </div>
      <p class="foot-note">${s.settings.orgName} · ${s.settings.city}</p>
    `);
  };

  render();
  ctx.onChange(render);
  return bindActions(root, {
    edit: () => { editing = true; render(); },
    cancel: () => { editing = false; render(); },
    save: async (data) => {
      try { await store.updateUser({ name: data.name.trim(), uni: data.uni.trim() }); editing = false; toast('Profile saved'); render(); }
      catch (err) { toast(err.message, 'error'); }
    },
    notify: async (el) => {
      try { await store.setNotify(el.checked); toast(el.checked ? 'Notifications on' : 'Notifications off'); }
      catch (err) { el.checked = !el.checked; toast(err.message, 'error'); }
    },
    allow: async () => { await requestPermission(); render(); },
    inbox: () => openInbox(),
    install: () => openInstallGuide(),
    signout: async () => {
      if (await confirmSheet({ title: 'Sign out?', message: 'Your tickets stay safe in your account. Sign back in any time.', confirmLabel: 'Sign out' })) {
        await signOutRemote();
        store.signOut();
        toast('Signed out');
      }
    },
    staffCode: () => openStaffCode(),
    login: () => openLogin({ then: '/scan' }),
    logout: () => { store.logout(); toast('Door PIN session ended'); },
  });
}
