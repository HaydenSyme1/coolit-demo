// Full-screen "Get the app" page, shown to phones opening the site in a browser before anything
// else (once per visit). Android Chrome installs in one tap; iPhones get picture steps; people in
// Instagram / TikTok / Snapchat's built-in browser are helped out to Safari or Chrome first.
// Everyone can still carry on in the browser.
import { crowdBackdrop } from '../photos.js';
import { html, icon, bindActions, toast } from '../ui.js';
import { hasSession } from '../auth.js';
import * as store from '../store.js';
import {
  isIOS, isAndroid, iosVersion, iosOtherBrowser, inAppBrowser, canOneTapInstall, justInstalled,
  promptInstall, onInstallChange, skipGetApp, chromeLink, safariLink, appLink,
} from '../install.js';

const SHARE = html`<svg class="ios-ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>`;
const ADD = html`<svg class="ios-ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>`;
const DOTS_V = html`<svg class="ios-ico" viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>`;
const DOTS_H = html`<svg class="ios-ico" viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>`;

const perks = () => {
  const L = store.getState().loyalty;
  return [
    ['ticket', 'Tickets ready at the door', 'Your QR codes work even with no signal'],
    L.enabled ? ['gift', `Free entry after ${L.stampsForFreeEntry} nights`, 'Every night out earns a stamp'] : null,
    ['bell', 'Release alerts', 'Know the second tickets drop, before they sell out'],
  ].filter(Boolean);
};

const step = (n, body) => html`<li><span class="step-n">${n}</span><span>${body}</span></li>`;

export default function getApp(root, ctx) {
  const next = ctx.query.get('next') || '/';
  const asked = ctx.query.get('ask') === '1'; // opened from an Install button, not on arrival
  const inApp = inAppBrowser();
  let showSteps = false;
  // Chrome's one-tap install offer can take a moment to arrive: only fall back to the menu
  // steps if it hasn't come after a couple of seconds (or they tap Install without it).
  let waited = false;

  const carryOn = () => { skipGetApp(); ctx.navigate(next); };

  const installedView = () => html`
    <div class="ga-done glass">
      <span class="ga-done-ico">${icon('check', 30)}</span>
      <h2 class="h2">Cool It is on your Home Screen</h2>
      <p class="muted">Open it from your Home Screen${hasSession() ? '' : ' and sign in there'}. You can close this page.</p>
    </div>`;

  // Instagram, TikTok etc.: installing only works from the phone's real browser.
  const inAppView = () => html`
    <div class="ga-box glass">
      <h2 class="h3">First, open this in ${isIOS() ? 'Safari' : 'Chrome'}</h2>
      <p class="muted">You’re in ${inApp}’s built-in browser, which can’t add apps to your Home Screen.</p>
      ${isAndroid() ? html`
        <a class="btn btn-primary btn-lg btn-block" href="${chromeLink(next)}">${icon('external', 18)}Open in Chrome</a>
        <ol class="install-steps">${step(1, html`Nothing happened? Tap the menu ${DOTS_V} at the top right.`)}${step(2, html`Tap <b>Open in Chrome</b> (or <b>Open in browser</b>).`)}</ol>`
      : html`
        ${iosVersion() >= 17 ? html`<a class="btn btn-primary btn-lg btn-block" href="${safariLink(next)}">${icon('external', 18)}Open in Safari</a>` : ''}
        <button class="btn ${iosVersion() >= 17 ? 'btn-glass' : 'btn-primary btn-lg'} btn-block" data-action="copy">${icon('copy', 18)}Copy link</button>
        <ol class="install-steps">
          ${step(1, html`Tap ${DOTS_H} or ${DOTS_V} at the top or bottom of the screen.`)}
          ${step(2, html`Tap <b>Open in external browser</b> (or <b>Open in Safari</b>).`)}
          ${step(3, html`No option? Copy the link above and paste it into Safari.`)}
        </ol>`}
    </div>`;

  const iosView = () => html`
    <div class="ga-box glass">
      <h2 class="h3">Add it in 3 taps</h2>
      <ol class="install-steps">
        ${iosOtherBrowser()
          ? step(1, html`Tap the <b>Share</b> button ${SHARE} in the address bar.`)
          : step(1, html`Tap the <b>Share</b> button ${SHARE} in Safari’s toolbar. (If you only see ${DOTS_H}, tap that first.)`)}
        ${step(2, html`Scroll down and tap <b>Add to Home Screen</b> ${ADD}`)}
        ${step(3, html`Tap <b>Add</b>, then open <b>Cool It</b> from your Home Screen.`)}
      </ol>
      ${hasSession() ? html`<p class="hint">${icon('alert', 13)} iPhones keep the app separate from Safari, so you’ll sign in once more inside the app.</p>`
        : html`<p class="hint">Sign in inside the app, so you only do it once.</p>`}
      <p class="hint">Can’t see “Add to Home Screen”? Scroll to the bottom of the share menu, tap <b>Edit Actions</b> and add it.</p>
    </div>`;
  // Points down at Safari's toolbar, below the page.
  const arrow = () => (isIOS() && !inApp && !iosOtherBrowser() && !justInstalled()
    ? html`<div class="ga-arrow" aria-hidden="true"><small>Share is in Safari’s toolbar below</small>${icon('chevronDown', 30)}</div>` : '');

  const androidView = () => html`
    <button class="btn btn-primary btn-lg btn-block ga-install" data-action="install">${icon('plus', 20)}Install the app</button>
    <p class="hint center">Free · takes a couple of seconds · no app store</p>
    ${showSteps || (waited && !canOneTapInstall()) ? html`
      <div class="ga-box glass">
        <ol class="install-steps">
          ${step(1, html`Tap the menu ${DOTS_V} at the top right of your browser.`)}
          ${step(2, html`Tap <b>Install app</b> or <b>Add to Home screen</b>.`)}
          ${step(3, html`Tap <b>Install</b>, then open <b>Cool It</b> from your Home Screen.`)}
        </ol>
        <p class="hint">Already installed? Open Cool It from your Home Screen or app drawer.</p>
      </div>` : ''}`;

  const render = () => {
    root.innerHTML = String(html`
      ${crowdBackdrop()}<div class="get-app">
        <div class="ga-hero">
          <img src="icons/icon-192.png" alt="" width="84" height="84">
          <h1 class="h1">Get the Cool It app</h1>
          <p class="muted">Add it to your Home Screen. It’s free and opens like any other app.</p>
        </div>
        ${justInstalled() ? installedView() : html`
          <ul class="ga-perks">${perks().map(([ic, b, s]) => html`<li><span class="ga-perk-ico">${icon(ic, 18)}</span><div><b>${b}</b><small>${s}</small></div></li>`)}</ul>
          ${inApp ? inAppView() : isIOS() ? iosView() : androidView()}`}
        <button class="link-btn ga-skip" data-action="skip">${asked ? 'Not now' : justInstalled() ? 'Carry on in the browser' : 'Continue in the browser for now'}</button>
        ${arrow()}
      </div>`);
  };

  render();
  const off = onInstallChange(render);
  const waitTimer = setTimeout(() => { waited = true; if (!canOneTapInstall()) render(); }, 2500);
  const unbind = bindActions(root, {
    install: async () => {
      if (canOneTapInstall()) {
        const ok = await promptInstall();
        if (!ok) { showSteps = true; render(); }
      } else {
        showSteps = true; render();
        root.querySelector('.ga-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    copy: async () => {
      const link = appLink(next);
      try { await navigator.clipboard.writeText(link); toast('Link copied. Paste it into Safari.'); }
      catch { window.prompt('Copy this link, then paste it into Safari:', link); }
    },
    skip: carryOn,
  });
  return () => { off(); unbind(); clearTimeout(waitTimer); };
}
