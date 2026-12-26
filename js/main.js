// Entry point: hash router, layout shells and role guards.
import { html, icon, toast, openSheet } from './ui.js';
import * as store from './store.js';
import { openLogin, openManagerAccess } from './views/login.js';
import { startNotifications, openInbox, updateBell } from './notify.js';
import { handleAuthReturn, hasSession, onSessionLost } from './auth.js';
import { shouldShowGetApp } from './install.js';

const routes = [
  { path: '/', layout: 'customer', tab: 'home', load: () => import('./views/customer/home.js') },
  { path: '/event/:id', layout: 'customer', tab: 'home', load: () => import('./views/customer/event.js') },
  { path: '/welcome', layout: 'bare', load: () => import('./views/welcome.js') },
  { path: '/get-app', layout: 'bare', load: () => import('./views/get-app.js') },
  { path: '/tickets', layout: 'customer', tab: 'tickets', account: true, load: () => import('./views/customer/tickets.js') },
  { path: '/tickets/:id', layout: 'customer', tab: 'tickets', account: true, load: () => import('./views/customer/ticket.js') },
  { path: '/rewards', layout: 'customer', tab: 'rewards', account: true, load: () => import('./views/customer/rewards.js') },
  { path: '/profile', layout: 'customer', tab: 'profile', load: () => import('./views/customer/profile.js') },
  { path: '/rep', layout: 'customer', role: 'staff', tab: 'profile', load: () => import('./views/customer/rep.js') },
  { path: '/rota', layout: 'customer', role: 'staff', tab: 'profile', load: () => import('./views/customer/staff-rota.js') },
  { path: '/scan', layout: 'staff', role: 'staff', load: () => import('./views/scanner.js') },
  { path: '/admin', layout: 'admin', role: 'manager', tab: 'overview', load: () => import('./views/admin/overview.js') },
  { path: '/admin/events', layout: 'admin', role: 'manager', tab: 'events', load: () => import('./views/admin/events.js') },
  { path: '/admin/events/:id', layout: 'admin', role: 'manager', tab: 'events', load: () => import('./views/admin/event-detail.js') },
  { path: '/admin/staff', layout: 'admin', role: 'manager', tab: 'staff', load: () => import('./views/admin/staff.js') },
  { path: '/admin/rota', layout: 'admin', role: 'manager', tab: 'rota', load: () => import('./views/admin/rota.js') },
  { path: '/admin/loyalty', layout: 'admin', role: 'manager', tab: 'loyalty', load: () => import('./views/admin/loyalty.js') },
  { path: '/admin/partners', layout: 'admin', role: 'manager', tab: 'partners', load: () => import('./views/admin/partners.js') },
  { path: '/admin/reps', layout: 'admin', role: 'manager', tab: 'reps', load: () => import('./views/admin/reps.js') },
  { path: '/admin/notifications', layout: 'admin', role: 'manager', tab: 'notifications', load: () => import('./views/admin/notifications.js') },
  { path: '/admin/settings', layout: 'admin', role: 'manager', tab: 'settings', load: () => import('./views/admin/settings.js') },
];

export const navigate = (path) => { location.hash = `#${path}`; };

function match(path) {
  for (const r of routes) {
    const keys = [];
    const re = new RegExp(`^${r.path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
    const m = path.match(re);
    if (m) return { route: r, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

const CUSTOMER_TABS = [
  ['home', '/', 'home', 'Events'],
  ['tickets', '/tickets', 'ticket', 'Tickets'],
  ['rewards', '/rewards', 'gift', 'Rewards'],
  ['profile', '/profile', 'user', 'Profile'],
];

const ADMIN_TABS = [
  ['overview', '/admin', 'chart', 'Overview'],
  ['events', '/admin/events', 'calendar', 'Events'],
  ['rota', '/admin/rota', 'clock', 'Rota'],
  ['staff', '/admin/staff', 'users', 'Staff'],
  ['loyalty', '/admin/loyalty', 'gift', 'Loyalty'],
  ['partners', '/admin/partners', 'megaphone', 'Partners'],
  ['reps', '/admin/reps', 'star', 'Reps'],
  ['notifications', '/admin/notifications', 'bell', 'Notifications'],
  ['settings', '/admin/settings', 'settings', 'Settings'],
];

function openAdminMore() {
  const items = [...ADMIN_TABS.slice(4), ['scan', '/scan', 'scan', 'Door scanner'], ['app', '/', 'ticket', 'Customer app']];
  openSheet({
    size: 'sheet-sm',
    render: () => html`<h2 class="sheet-title">More</h2>
      <div class="list glass-lite" style="margin-top:.8rem">${items.map(([, href, ic, label]) => html`
        <a class="row tap" href="#${href}" data-action="go">${html`<span class="row-ico">${icon(ic, 18)}</span>`}<span class="row-main"><b>${label}</b></span>${icon('chevronRight', 16, 'faint')}</a>`)}</div>`,
    handlers: { go: (el, e, sheet) => { sheet.close(); location.hash = el.getAttribute('href'); } },
  });
}

const logo = html`<img class="logo-img" src="icons/logo.svg" alt="Cool It Events" width="71" height="46">`;

function shell(layout) {
  const app = document.getElementById('app');
  app.dataset.layout = layout;
  if (layout === 'customer') {
    const role = store.getState().session.role;
    app.innerHTML = String(html`
      <header class="topbar glass">
        <a href="#/" class="brand" aria-label="Home">${logo}</a>
        <div class="top-actions">
          ${role === 'customer' ? '' : role === 'manager'
            ? html`<a class="pill-link" href="#/admin">${icon('chart', 16)}Dashboard</a>`
            : store.myRep() ? html`<a class="pill-link" href="#/rep">${icon('star', 16)}My links</a>`
              : store.canOpenScanner() ? html`<a class="pill-link" href="#/scan">${icon('scan', 16)}Scanner</a>`
                : html`<a class="pill-link" href="#/rota">${icon('clock', 16)}Rota</a>`}
          <button class="icon-btn bell" data-bell aria-label="Notifications">${icon('bell', 19)}<span class="bell-count" data-bell-count hidden></span></button>
        </div>
      </header>
      <main id="view" class="view"></main>
      <nav class="tabbar glass" aria-label="Main">
        ${CUSTOMER_TABS.map(([key, href, ic, label]) => html`<a href="#${href}" data-tab="${key}">${icon(ic, 22)}<span>${label}</span></a>`)}
      </nav>`);
    app.querySelector('[data-bell]').addEventListener('click', openInbox);
    updateBell();
  } else if (layout === 'admin') {
    const me = store.currentStaff();
    app.innerHTML = String(html`
      <aside class="sidebar glass">
        <a href="#/admin" class="brand">${logo}<small>Manager</small></a>
        <nav>${ADMIN_TABS.map(([key, href, ic, label]) => html`<a href="#${href}" data-tab="${key}">${icon(ic, 20)}<span>${label}</span></a>`)}</nav>
        <div class="sidebar-foot">
          <a href="#/scan" class="side-link">${icon('scan', 18)}Door scanner</a>
          <a href="#/" class="side-link">${icon('ticket', 18)}Customer app</a>
          <div class="me"><span class="avatar">${(me?.name || '?')[0]}</span><div><b>${me?.name || ''}</b><small>${me?.role || ''}</small></div></div>
        </div>
      </aside>
      <header class="admin-topbar glass">
        <a href="#/admin" class="brand">${logo}</a>
        <a href="#/" class="icon-btn" aria-label="Customer app">${icon('ticket', 18)}</a>
      </header>
      <main id="view" class="admin-main"></main>
      <nav class="tabbar glass admin-tabbar" aria-label="Manager">
        ${ADMIN_TABS.slice(0, 4).map(([key, href, ic, label]) => html`<a href="#${href}" data-tab="${key}">${icon(ic, 21)}<span>${label}</span></a>`)}
        <a href="#" id="admin-more" data-tab-group="loyalty partners reps notifications settings">${icon('settings', 21)}<span>More</span></a>
      </nav>`);
    app.querySelector('#admin-more').addEventListener('click', (e) => { e.preventDefault(); openAdminMore(); });
  } else if (layout === 'bare') {
    app.innerHTML = '<main id="view" class="bare-main"></main>';
  } else {
    app.innerHTML = '<main id="view" class="staff-main"></main>';
  }
}

let current = { layout: null, cleanup: null, role: null };
let renderId = 0;
let enterTimer = null;

async function render() {
  const id = ++renderId;
  const [path, qs = ''] = (location.hash.replace(/^#/, '') || '/').split('?');
  const found = match(path || '/');
  if (!found) { navigate('/'); return; }
  const { route, params } = found;
  const query = new URLSearchParams(qs);
  const session = store.getState().session;

  // Opened from a rep's link (?rep=CODE): tidy the address first (so a re-render can't read
  // the code again), then remember who to credit.
  if (query.has('rep')) {
    const code = query.get('rep');
    query.delete('rep');
    const rest = query.toString();
    history.replaceState(null, '', `#${path || '/'}${rest ? `?${rest}` : ''}`);
    store.setRepRef(code);
    if (id !== renderId) return; // saving the code re-rendered the page already
  }

  // Phones in a browser: offer the Home Screen app before anything else (once per visit).
  // Not while finishing a sign-in that's already under way.
  const finishingSignIn = path === '/welcome' && /^(finish|profile)$/.test(query.get('step') || '');
  if (path !== '/get-app' && !finishingSignIn && shouldShowGetApp()) {
    history.replaceState(null, '', `#/get-app?next=${encodeURIComponent(`${path}${qs ? `?${qs}` : ''}`)}`);
    render();
    return;
  }

  // New here: show the sign-up screen first. Tickets and rewards always need an account.
  // Staff pages (scanner, rota, rep links) only need staff access, never the customer details.
  const st = store.getState();
  const staffPage = route.role && session.role !== 'customer';
  if (route.layout === 'customer' && !store.hasAccount() && !staffPage) {
    // Signed in but never finished their details: take them back to finish, not to sign-up.
    if (hasSession() && st.needsProfile) {
      history.replaceState(null, '', `#/welcome?step=profile&next=${encodeURIComponent(path)}`);
      render();
      return;
    }
    if (route.account || !st.welcomeSeen) {
      history.replaceState(null, '', `#/welcome?next=${encodeURIComponent(path)}`);
      render();
      return;
    }
  }

  // Role guards.
  if (route.role === 'manager' && session.role !== 'manager') {
    openManagerAccess({ then: path });
    if (!current.layout) navigate('/profile');
    else history.replaceState(null, '', current.lastHash || '#/');
    return;
  }
  if (route.role === 'staff' && session.role === 'customer') {
    openLogin({ then: path });
    if (!current.layout) navigate('/profile');
    else history.replaceState(null, '', current.lastHash || '#/');
    return;
  }

  // The scanner is for the door team and bar staff, not everyone on the staff list.
  if (path === '/scan' && !store.canOpenScanner()) {
    toast('The scanner is for door and bar staff. Ask a manager if your role should change.', 'error', 5000);
    navigate('/profile');
    return;
  }

  if (current.cleanup) { try { current.cleanup(); } catch { /* ignore */ } current.cleanup = null; }
  if (current.layout !== route.layout || current.role !== session.role) {
    shell(route.layout);
    current.layout = route.layout;
    current.role = session.role;
  }
  current.lastHash = location.hash || '#/';

  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === route.tab));
  document.querySelectorAll('[data-tab-group]').forEach((a) => a.classList.toggle('active', a.dataset.tabGroup.split(' ').includes(route.tab)));

  const viewEl = document.getElementById('view');
  viewEl.scrollTop = 0;
  window.scrollTo(0, 0);

  const unsubs = [];
  const ctx = {
    params,
    query,
    navigate,
    // New data redraws the page, unless someone is part-way through a form marked data-keep:
    // then it waits, so a ticket sale elsewhere can't wipe what they're typing.
    onChange(fn) { unsubs.push(store.subscribe((s) => { if (!viewEl.querySelector('form[data-keep][data-dirty]')) fn(s); })); },
  };
  try {
    const mod = await route.load();
    if (id !== renderId) return; // a newer navigation started while loading
    viewEl.classList.remove('enter');
    void viewEl.offsetWidth;
    viewEl.classList.add('enter');
    // The slide-in only plays when you arrive on a page. Take it off afterwards, otherwise every
    // later redraw (e.g. new data) replays it and the page visibly jumps.
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => viewEl.classList.remove('enter'), 800);
    const cleanup = mod.default(viewEl, ctx);
    current.cleanup = () => { unsubs.forEach((u) => u()); if (typeof cleanup === 'function') cleanup(); };
  } catch (err) {
    console.error(err);
    viewEl.innerHTML = '<div class="empty"><h3>Something went wrong</h3><p class="muted">Please reload the app.</p></div>';
  }
}

// Re-draw the shell when the signed-in role changes (e.g. after staff login).
store.subscribe((s) => {
  if (!current.role || s.session.role === current.role) return;
  // Signed out (or reset) while on a protected page: go home rather than prompting for a PIN.
  const found = match(location.hash.replace(/^#/, '').split('?')[0] || '/');
  // On the sign-in screen nothing depends on the role, and redrawing it would wipe the form a new
  // staff member is filling in (their staff access is often found while they type).
  if (found?.route.layout === 'bare') return;
  const allowed = !found?.route.role || (found.route.role === 'staff' ? s.session.role !== 'customer' : s.session.role === 'manager');
  if (allowed) render(); else navigate('/');
});

window.addEventListener('hashchange', render);

const markDirty = (e) => { const f = e.target.closest?.('form[data-keep]'); if (f) f.dataset.dirty = ''; };
document.addEventListener('input', markDirty);
document.addEventListener('change', markDirty);
document.addEventListener('submit', (e) => { delete e.target.dataset?.dirty; }, true);

// Handle in-app links ourselves so the phone never treats a tab tap as a full page load.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#/"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
  e.preventDefault();
  const path = a.getAttribute('href').slice(1);
  if (location.hash !== `#${path}`) navigate(path);
});

// Fade out the launch screen once the first screen has drawn, keeping it up long
// enough for the logo animation to finish (about 1.8s) and be seen.
const SPLASH_MIN_MS = 2800;
function hideSplash() {
  const el = document.getElementById('splash');
  if (!el) return;
  try { sessionStorage.setItem('coolit.launched', '1'); } catch { /* private mode */ }
  if (document.documentElement.classList.contains('warm')) { el.remove(); return; }
  const wait = Math.max(0, SPLASH_MIN_MS - performance.now());
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 700);
  }, wait);
}

async function boot() {
  // Opened from an "Open in Chrome / Safari" link (?to=/event/123): go to that page.
  const to = new URLSearchParams(location.search).get('to');
  if (to && to.startsWith('/') && !/access_token=/.test(location.hash)) {
    history.replaceState(null, '', `${location.pathname}#${to}`);
  }
  // Coming back from Apple/Google sign-in: pick up the session before routing.
  try { await handleAuthReturn(); } catch (err) { console.warn('Sign-in return failed', err); }
  // An account on this device without a database sign-in can't be trusted: sign in again.
  if (store.getState().account && !hasSession()) {
    store.signOut();
    setTimeout(() => toast('Please sign in again', 'info', 4000), 1800);
  }
  // The sign-in stopped working (e.g. signed out on another device): say so and ask them to sign
  // in again, instead of carrying on with an empty account. Their tickets come back when they do.
  onSessionLost(() => {
    const path = location.hash.replace(/^#/, '').split('?')[0] || '/';
    store.signOut();
    toast('You’ve been signed out. Please sign in again to see your tickets.', 'info', 6000);
    if (path !== '/welcome') navigate(`/welcome?mode=signin&next=${encodeURIComponent(path)}`);
  });
  startNotifications();
  // Everything comes from the database. Wait briefly for the first load (behind the splash)
  // so the right screens and access show straight away; the offline copy covers no signal.
  await Promise.race([store.refresh(), new Promise((r) => setTimeout(r, 4000))]);
  let lastAccount = store.getState().account?.email || null;
  store.subscribe((s) => {
    const now = s.account?.email || null;
    if (now !== lastAccount) { lastAccount = now; store.refresh(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') store.refresh(); });
  setInterval(() => store.refresh(), 60_000);
  render().finally(hideSplash);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker not registered:', err));
  });
}
