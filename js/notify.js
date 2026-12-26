// Notifications on this device: an in-app banner, the inbox behind the bell, and real
// push notifications (lock screen). Pushes go through the "push" Supabase Edge Function, or
// through server.mjs when the app is run on the laptop with start.command.
import { html, icon, openSheet, ago, toast } from './ui.js';
import * as store from './store.js';
import { CONFIG } from './config.js';
import { db, accessToken } from './auth.js';

const seen = new Set(store.getState().inbox.map((x) => x.id));
let bannerTimer = null;
let server; // undefined = not checked yet, null = no push server, object = { publicKey, devices, canSend }
let subscribed = false;

/* ---------- Capability checks ---------- */

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const pushSupported = () => window.isSecureContext && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
export const permission = () => (pushSupported() ? Notification.permission : 'unsupported');
export const isSubscribed = () => subscribed;

/** Plain-English reason push can't work here yet, or '' if it can. */
export function pushBlocker() {
  if (!window.isSecureContext) return 'Open the app from the secure https link, then add it to your Home Screen.';
  if (isIOS() && !isInstalled()) return 'On iPhone, tap Share → Add to Home Screen, then open the app from there.';
  if (!pushSupported()) return 'This browser doesn’t support push notifications.';
  return '';
}

// Device key from pairing, so this device can send pushes when it isn't the laptop.
const DEVICE_KEY = 'coolit.deviceKey';
const deviceKey = () => { try { return localStorage.getItem(DEVICE_KEY) || ''; } catch { return ''; } };
const keyHeader = () => (deviceKey() ? { 'X-Device-Key': deviceKey() } : {});

export async function getServer(refresh = false) {
  if (server !== undefined && !refresh) return server;
  server = (await localServer()) || (await supabasePush());
  return server;
}

// The laptop push server (start.command), if this page is being served by it.
async function localServer() {
  try {
    const res = await fetch('api/push/key', { cache: 'no-store', headers: keyHeader() });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return null;
    return { ...(await res.json()), via: 'local' };
  } catch { return null; }
}

// Online: phones are saved in the database and managers send with their own account.
async function supabasePush() {
  if (!CONFIG.vapidPublicKey) return null;
  const manager = store.getState().session.role === 'manager';
  let devices = null;
  if (manager) { try { devices = Number(await db('rpc/push_device_count', { method: 'POST', body: {} })) || 0; } catch { /* not set up yet */ } }
  return { via: 'supabase', publicKey: CONFIG.vapidPublicKey, devices, canSend: manager ? 'account' : false };
}

const b64ToBytes = (b64) => {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function postJson(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...keyHeader() }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/* ---------- Registering this device for push ---------- */

let lastTags = '';
const tagKey = () => JSON.stringify([store.pushTags(), store.getState().user.id || null]);
async function registerSubscription(sub) {
  const tags = store.pushTags();
  lastTags = tagKey();
  const device = isIOS() ? 'iPhone' : navigator.platform || 'Browser';
  if (server?.via === 'supabase') {
    // The database works out audiences itself, so only the phone's address and keys are saved.
    const j = sub.toJSON();
    await db('rpc/save_push_subscription', { method: 'POST', body: { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_device: device } });
  } else {
    await postJson('api/push/subscribe', { subscription: sub.toJSON(), tags, device });
  }
  subscribed = true;
}

async function subscribe() {
  const srv = await getServer();
  if (!srv) throw new Error('Push notifications aren’t set up yet.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(srv.publicKey) });
  await registerSubscription(sub);
}

/** Ask for permission and register this phone for push. Must be called from a tap. */
export async function enablePush() {
  const blocker = pushBlocker();
  if (blocker) { toast(blocker, 'error', 4500); return false; }
  const result = await Notification.requestPermission();
  if (result !== 'granted') {
    toast(result === 'denied' ? 'Blocked. Turn notifications on in Settings → Notifications → Cool It.' : 'Notifications not allowed', 'error', 4500);
    return false;
  }
  try {
    await subscribe();
    toast('Push notifications are on for this device');
    return true;
  } catch (err) {
    toast(err.message || 'Couldn’t register for push', 'error', 4500);
    return false;
  }
}
export const requestPermission = enablePush;

/** Keep the registration fresh on every launch (and re-create it if the phone dropped it). */
async function refreshSubscription() {
  if (permission() !== 'granted') return;
  try { await subscribe(); } catch { /* server offline: try again next launch */ }
}

// Tell the server when ticket/staff status changes so targeted sends reach this device.
let tagTimer = null;
function syncTags() {
  if (!subscribed) return;
  clearTimeout(tagTimer);
  tagTimer = setTimeout(async () => {
    if (tagKey() === lastTags) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await registerSubscription(sub);
    } catch { /* offline */ }
  }, 1200);
}

/* ---------- Sending from the manager dashboard ---------- */

async function pushOut(n) {
  if (store.getState().session.role !== 'manager' || n?.audience === 'me') return;
  const srv = await getServer(true);
  if (!n) { // automatic or scheduled ones the database has just sent
    if (srv?.via === 'supabase') sendViaSupabase().catch((err) => console.warn('Push', err));
    return;
  }
  const fail = (error) => {
    store.setPushResult(n.id, { error });
    if (!n.auto) toast(`Not pushed to phones: ${error}`, 'error', 6000);
  };
  if (!srv) { fail('push notifications aren’t set up yet.'); return; }
  const msg = { id: n.id, tag: n.tag, title: n.title, body: n.body, url: n.url, audience: n.audience };
  try {
    const online = srv.via === 'supabase';
    const r = online ? (await sendViaSupabase()).results?.[n.id] : await postJson('api/push/send', msg);
    if (!r) return; // the server's own timer got there first: the result shows in the history
    store.setPushResult(n.id, { sent: r.sent, failed: r.failed, at: new Date().toISOString(), saved: online });
    if (r.failed) console.warn('Some pushes failed', r.errors);
    if (!n.auto) {
      if (r.sent) toast(`Pushed to ${r.sent} phone${r.sent === 1 ? '' : 's'}`);
      else if (r.failed) toast('Couldn’t reach the registered phones. Open the app on the phone to reconnect it.', 'error', 6000);
      else toast('No phones are registered for this audience yet', 'error', 5000);
    }
  } catch (err) {
    fail(err.message);
  }
}

/** Ask the push function to send everything that's waiting. Each message only ever goes once. */
async function sendViaSupabase() {
  const res = await fetch(`${CONFIG.supabaseUrl}/functions/v1/push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CONFIG.supabaseAnonKey, Authorization: `Bearer ${await accessToken()}` },
    body: JSON.stringify({ dispatch: true }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 404) throw new Error('the push function isn’t deployed to Supabase yet');
  if (!res.ok) throw new Error(data.error || data.message || `push failed (${res.status})`);
  return data;
}

/** On the laptop: get a one-time code for pairing another device. */
export async function makePairCode() {
  return postJson('api/push/pair-code', {});
}

/** On another device: enter the code from the laptop to be allowed to send. */
export async function pairDevice(code) {
  const r = await postJson('api/push/pair', { code: String(code).trim(), device: isIOS() ? 'iPhone' : navigator.platform || 'Browser' });
  try { localStorage.setItem(DEVICE_KEY, r.key); } catch { /* ignore */ }
  await getServer(true);
}

/* ---------- Catching up on notifications this device missed ---------- */

/** Pick up notifications this device missed: they're all in the database now. */
function catchUp() { store.refresh(); }

/* ---------- Showing notifications ---------- */

function openItem(item) {
  store.openInboxItem(item.id);
  if (item.url) location.hash = `#${item.url}`;
}

function findItem({ inboxId, tag }) {
  const inbox = store.getState().inbox;
  return inbox.find((x) => x.id === inboxId) || inbox.find((x) => (x.tag || x.nid) === tag);
}

async function systemNotify(item) {
  // When the app is open the in-app banner is enough; real pushes are shown by the service worker.
  if (permission() !== 'granted' || document.visibilityState === 'visible' || item.quiet) return;
  const opts = { body: item.body, tag: item.tag || item.id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: item.url, inboxId: item.id, tag: item.tag } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(item.title, opts); return; }
  } catch { /* fall back below */ }
  try {
    const n = new Notification(item.title, opts);
    n.onclick = () => { window.focus(); openItem(item); n.close(); };
  } catch { /* not allowed here */ }
}

function showBanner(item) {
  let el = document.getElementById('push-banner');
  if (!el) {
    el = document.createElement('button');
    el.id = 'push-banner';
    el.type = 'button';
    el.className = 'push-banner glass';
    document.body.appendChild(el);
  }
  el.innerHTML = String(html`
    <span class="pb-app"><img src="icons/logo.svg" alt=""></span>
    <span class="pb-text"><span class="pb-meta">COOL IT EVENTS <i>now</i></span><b>${item.title}</b><span>${item.body}</span></span>`);
  el.onclick = () => { hideBanner(); openItem(item); };
  requestAnimationFrame(() => { el.classList.add('show'); document.body.classList.add('banner-up'); });
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(hideBanner, 6000);
}

function hideBanner() {
  document.getElementById('push-banner')?.classList.remove('show');
  document.body.classList.remove('banner-up');
}

/** Update the unread count on the bell in the customer top bar. */
export function updateBell() {
  const unread = store.getState().inbox.filter((x) => !x.read).length;
  document.querySelectorAll('[data-bell-count]').forEach((b) => {
    b.textContent = unread > 9 ? '9+' : String(unread);
    b.hidden = unread === 0;
  });
}

export function openInbox() {
  catchUp();
  return openSheet({
    size: 'sheet-sm',
    render: () => {
      const s = store.getState();
      const items = s.inbox;
      const blocker = pushBlocker();
      const showAllow = s.user.notify && !blocker && permission() === 'default';
      return html`
        <h2 class="sheet-title">Notifications</h2>
        ${!s.user.notify ? html`<p class="hint inbox-hint">Notifications are off. Turn them on in Profile to hear about releases and rewards.</p>`
          : showAllow ? html`<button class="btn btn-glass btn-block inbox-allow" data-action="allow">${icon('bell', 17)}Turn on push notifications</button>` : ''}
        ${items.length ? html`
          <div class="list glass-lite inbox">
            ${items.map((x) => html`<button class="row tap inbox-item ${x.read ? '' : 'unread'}" data-action="open" data-id="${x.id}">
              <span class="row-ico">${icon('bell', 17)}</span>
              <span class="row-main"><b>${x.title}</b><small>${x.body}</small></span>
              <span class="inbox-time">${ago(x.at)}</span>
            </button>`)}
          </div>
          ${items.some((x) => !x.read) ? html`<button class="btn btn-ghost btn-block" data-action="readAll">Mark all as read</button>` : ''}`
        : html`<p class="muted inbox-empty">Nothing yet. Release alerts, reminders and rewards will show up here.</p>`}`;
    },
    handlers: {
      open: (el, e, sh) => {
        const item = store.getState().inbox.find((x) => x.id === el.dataset.id);
        sh.close();
        if (item) openItem(item);
      },
      readAll: (el, e, sh) => { store.markAllRead(); sh.update(); },
      allow: async (el, e, sh) => { await enablePush(); sh.update(); },
    },
  });
}

/** Start listening for new notifications on this device. */
export function startNotifications() {
  // Notifications already there when the app opens aren't "new": only banner ones that arrive later.
  // The same goes for the inbox that arrives with a sign-in (it's someone's history, not news).
  let primed = store.getState().loaded;
  let primedFor = store.getState().user.id;
  store.getState().inbox.forEach((x) => seen.add(x.id));
  store.subscribe((s) => {
    if (!primed || s.user.id !== primedFor) {
      if (!s.loaded) return;
      primed = true;
      primedFor = s.user.id;
      s.inbox.forEach((x) => seen.add(x.id));
      updateBell();
      return;
    }
    for (const item of [...s.inbox].reverse()) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      // Only pop up ones that have just gone out (not older ones that appear after signing in).
      if (item.read || Date.now() - new Date(item.at).getTime() > 10 * 60000) continue;
      if (!item.quiet) showBanner(item);
      systemNotify(item);
    }
    updateBell();
    syncTags();
  });
  updateBell();
  store.onDeliver(pushOut);

  // Scheduled and automatic notifications.
  store.deliverDue();
  setInterval(() => store.deliverDue(), 60000);

  // Messages from the service worker: a push arrived, or a notification was tapped.
  navigator.serviceWorker?.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type === 'push') store.receiveRemote([d.message], { fromPush: true });
    if (d.type === 'open-notification') {
      if (d.message) store.receiveRemote([d.message], { fromPush: true });
      const item = findItem(d);
      if (item) openItem(item);
      else if (d.url) location.hash = `#${d.url}`;
    }
  });

  refreshSubscription();
  catchUp();
  // Every time the app comes back on screen: catch up, and make sure the server still has this phone.
  let lastRefresh = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    catchUp();
    if (Date.now() - lastRefresh > 60000) { lastRefresh = Date.now(); refreshSubscription(); }
  });
}
