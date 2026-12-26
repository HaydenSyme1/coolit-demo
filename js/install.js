// "Add to Home Screen". Phones opening the site in a browser see a full-screen "Get the app"
// page first (views/get-app.js): one tap on Android Chrome, picture steps on iPhone, and a way
// out of Instagram / TikTok / Snapchat's built-in browsers (where installing is impossible).
import { html, icon } from './ui.js';

const DISMISS_KEY = 'coolit.installDismissed';
const SKIP_KEY = 'coolit.getAppSkipped';
let deferredPrompt = null;
let installedNow = false;
const listeners = new Set();
const changed = () => {
  listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
  // Cards already on screen: Chrome's install offer often arrives just after the page draws.
  document.querySelectorAll('[data-install-label]').forEach((el) => { el.textContent = deferredPrompt ? 'Install' : 'Show me'; });
};

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // we show our own button instead of Chrome's small banner
  deferredPrompt = e;
  changed();
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  installedNow = true;
  changed();
});

/** Run fn whenever the install options change. Returns an unsubscribe function. */
export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

const ua = () => navigator.userAgent || '';
export const isIOS = () => /iPad|iPhone|iPod/.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isAndroid = () => /Android/i.test(ua());
export const isPhone = () => isIOS() || isAndroid();
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const canOneTapInstall = () => !!deferredPrompt;
export const justInstalled = () => installedNow;
export const iosVersion = () => Number((ua().match(/OS (\d+)_/) || [])[1]) || 0;

/** The other browser iPhones can install from (Chrome, Firefox, Edge on iOS 16.4+). */
export const iosOtherBrowser = () => isIOS() && /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua());

/**
 * Opened inside another app's built-in browser (Instagram, TikTok, ...)? Those can't add to the
 * Home Screen, so people have to open the link in Safari / Chrome first. Returns the app's name.
 */
export function inAppBrowser() {
  const a = ua();
  if (/Instagram/i.test(a)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(a)) return /Messenger|FBAN\/Messenger|MessengerForiOS/i.test(a) ? 'Messenger' : 'Facebook';
  if (/musical_ly|TikTok|BytedanceWebview|trill/i.test(a)) return 'TikTok';
  if (/Snapchat/i.test(a)) return 'Snapchat';
  if (/LinkedInApp/i.test(a)) return 'LinkedIn';
  if (/Twitter|XApp/i.test(a)) return 'X';
  if (/WhatsApp/i.test(a)) return 'WhatsApp';
  if (/ Line\//i.test(a)) return 'LINE';
  if (isAndroid() && /; wv\)/.test(a)) return 'this app';
  if (isIOS() && !/Safari\//.test(a) && !iosOtherBrowser()) return 'this app';
  return '';
}

/** The web address for the page they're on, as a link that opens the same page again. */
export function appLink(route = location.hash.replace(/^#/, '') || '/') {
  const base = `${location.origin}${location.pathname}`;
  return route && route !== '/' ? `${base}?to=${encodeURIComponent(route)}` : base;
}

/** Android: a link that jumps out of an app's built-in browser into Chrome, on the same page. */
export function chromeLink(route) {
  const url = new URL(appLink(route));
  const fallback = encodeURIComponent(url.href);
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}

/** iPhone (iOS 17+): a link that opens the page in Safari from an app's built-in browser. */
export const safariLink = (route) => appLink(route).replace(/^https:\/\//, 'x-safari-https://');

/** Show the full-screen "Get the app" page? Phones in a browser, once per visit until installed. */
export function shouldShowGetApp() {
  if (!isPhone() || isStandalone()) return false;
  try { return !sessionStorage.getItem(SKIP_KEY); } catch { return true; }
}

export function skipGetApp() {
  try { sessionStorage.setItem(SKIP_KEY, '1'); } catch { /* ignore */ }
}

/** Show the small reminder card on phones that haven't installed the app (and haven't hidden it this week). */
export function shouldOfferInstall() {
  if (isStandalone() || !isPhone()) return false;
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at > 7 * 86400000;
  } catch { return true; }
}

export function dismissInstall() {
  try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
}

/** Card for the home, welcome and tickets screens. Uses data-action="install" / "installDismiss". */
export function installCard({ title = 'Add Cool It to your Home Screen', text = 'Opens like an app, keeps tickets offline and gets push alerts.', closable = true, always = false } = {}) {
  // always: show even if they hid the card this week (e.g. straight after buying a ticket).
  if (always ? (!isPhone() || isStandalone()) : !shouldOfferInstall()) return '';
  return html`<div class="install-card glass">
    <span class="install-ico"><img src="icons/icon-192.png" alt=""></span>
    <div class="install-text"><b>${title}</b><small>${text}</small></div>
    <button class="btn btn-primary btn-sm" data-action="install" data-install-label>${deferredPrompt ? 'Install' : 'Show me'}</button>
    ${closable ? html`<button class="install-x" data-action="installDismiss" aria-label="Hide">${icon('close', 14)}</button>` : ''}
  </div>`;
}

/** Android Chrome's own "Install app?" box. Returns true if they installed. */
export async function promptInstall() {
  const p = deferredPrompt;
  if (!p) return false;
  deferredPrompt = null;
  p.prompt();
  let accepted = false;
  try { accepted = (await p.userChoice)?.outcome === 'accepted'; } catch { /* closed */ }
  if (accepted) installedNow = true;
  changed();
  return accepted;
}

/** Install button: one tap where the browser allows it, otherwise the full "Get the app" page. */
export async function openInstallGuide() {
  if (deferredPrompt) { await promptInstall(); return; }
  const here = location.hash.replace(/^#/, '') || '/';
  const next = here.startsWith('/get-app') ? '/' : here;
  location.hash = `#/get-app?ask=1&next=${encodeURIComponent(next)}`;
}
