// Welcome / sign-in screen. New people: Apple, Google or email + password, then a short profile.
// Returning people sign in and go straight in once we find their profile.
import { crowdBackdrop } from '../photos.js';
import { html, icon, bindActions, toast } from '../ui.js';
import * as store from '../store.js';
import { liveAuth, signInWith, signUpWithPassword, signInWithPassword, pendingSignIn, clearPending, saveProfile, enabledProviders, MIN_PASSWORD, sessionUserId, hasSession, resumeSignIn, signOutRemote } from '../auth.js';
import { openSheet } from '../ui.js';
import { openInstallGuide, dismissInstall } from '../install.js';

const UNIS = ['University of Liverpool', 'Liverpool John Moores University', 'Liverpool Hope University', 'LIPA', 'Edge Hill University', 'Other university', 'Not a student'];

const APPLE = html`<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M16.37 12.6c-.02-2.13 1.74-3.15 1.82-3.2-1-1.45-2.54-1.65-3.09-1.67-1.31-.13-2.57.78-3.23.78-.67 0-1.69-.76-2.78-.74-1.43.02-2.75.83-3.49 2.11-1.49 2.58-.38 6.4 1.07 8.5.71 1.02 1.55 2.17 2.66 2.13 1.07-.04 1.47-.69 2.76-.69 1.29 0 1.65.69 2.78.67 1.15-.02 1.88-1.04 2.58-2.07.81-1.19 1.15-2.34 1.16-2.4-.03-.01-2.22-.85-2.24-3.38zM14.25 6.24c.59-.71.99-1.7.88-2.69-.85.03-1.88.57-2.49 1.28-.55.63-1.03 1.64-.9 2.61.95.07 1.92-.48 2.51-1.2z"/></svg>`;
const GOOGLE = html`<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81z"/><path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3.02c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.95H1.27v3.11A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28V6.61H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4-3.11z"/><path fill="#EA4335" d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.27 6.61l4 3.11C6.22 6.88 8.87 4.77 12 4.77z"/></svg>`;

const PROVIDER_NAMES = { apple: 'Apple', google: 'Google', email: 'email' };

function maxDob() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return d.toISOString().slice(0, 10);
}

export default function welcome(root, ctx) {
  const q = ctx.query;
  const next = q.get('next') || '/';
  let mode = q.get('mode') === 'signin' ? 'signin' : 'signup';
  let step = q.get('step') === 'profile' || q.get('step') === 'finish' ? 'profile' : q.get('mode') === 'signin' ? 'email' : 'start';
  let provider = 'email';
  let prefill = { name: '', email: '' };
  let error = q.get('error') || '';
  let notice = '';
  let busy = false;
  let showPassword = false;
  // Only offer Apple / Google once they're switched on in Supabase.
  let providers = { apple: !liveAuth(), google: !liveAuth(), email: true };
  let alive = true; // a late answer must never redraw a screen that's already been left
  enabledProviders().then((p) => { providers = p; if (alive && (step === 'start' || step === 'email')) render(); });

  // Just signed in: wait for their account to load (briefly) before moving on, so staff and
  // managers arrive with their access already known instead of being told they have none.
  const goNext = () => {
    const load = async () => {
      await store.refresh();
      // A refresh that started before they signed in doesn't count: load again for this account.
      if (store.getState().user.id !== sessionUserId()) await store.refresh();
    };
    return Promise.race([load(), new Promise((r) => setTimeout(r, 6000))])
      .then(() => { if (location.hash.startsWith('#/welcome')) ctx.navigate(next); });
  };

  /** Signed in with Supabase: go straight in if they already have a profile, else ask for one. */
  const finish = (pending) => {
    if (!pending) { step = 'start'; return false; }
    provider = pending.provider || 'email';
    prefill = { name: pending.name || '', email: pending.email || '' };
    const p = pending.profile;
    if (p) {
      try {
        store.createAccount({ provider, name: p.full_name, email: p.email || pending.email, uni: p.university || '', dob: p.date_of_birth, marketing: p.marketing_opt_in });
        clearPending();
        toast(`Welcome back, ${p.full_name.split(' ')[0]}!`);
        goNext();
        return true;
      } catch { /* odd saved profile: let them fix it below */ }
    }
    notice = mode === 'signin' ? 'You’re signed in, but your details are missing. Add them below to finish.' : '';
    step = 'profile';
    return false;
  };

  // Signed in already, but their details were never saved (closed the app on this screen, or
  // came back later): carry on from the details form instead of asking them to sign in again.
  let resuming = false;
  const resume = () => {
    resuming = true;
    step = 'profile';
    resumeSignIn()
      .then((p) => {
        resuming = false;
        if (!alive) return;
        if (!p) { step = 'start'; render(); return; }
        if (finish(p)) { alive = false; return; }
        notice = 'You’re signed in, but your details are missing. Add them below to finish.';
        render();
      })
      .catch(() => { resuming = false; if (alive) { step = 'start'; render(); } });
  };
  const signedInNoDetails = liveAuth() && hasSession() && !store.hasAccount();
  if (step === 'profile' || signedInNoDetails) {
    const pending = pendingSignIn();
    if (pending && pending.id === sessionUserId()) {
      if (finish(pending)) { alive = false; return () => {}; }
    } else if (signedInNoDetails) {
      resume();
    } else {
      step = mode === 'signin' ? 'email' : 'start';
    }
  }
  // Already signed in: nothing to do here.
  if (store.hasAccount() && step !== 'profile') { alive = false; ctx.navigate(next); return () => {}; }

  const reason = next.startsWith('/event/') ? 'Create an account or sign in to buy tickets.'
    : next.startsWith('/tickets') ? 'Sign in to see your tickets.'
      : next.startsWith('/rewards') ? 'Sign in to collect stamps and free entry.' : '';

  const ssoButtons = (verb) => html`
    ${providers.apple ? html`<button type="button" class="btn btn-lg btn-block sso apple" data-action="provider" data-p="apple">${APPLE}${verb} with Apple</button>` : ''}
    ${providers.google ? html`<button type="button" class="btn btn-lg btn-block sso google" data-action="provider" data-p="google">${GOOGLE}${verb} with Google</button>` : ''}`;

  const loyaltyLine = () => {
    const L = store.getState().loyalty;
    return L.enabled ? `free entry after ${L.stampsForFreeEntry} nights out,` : '';
  };

  const startStep = () => html`
    <div class="wl-hero">
      <img class="wl-logo" src="icons/logo.svg" alt="Cool It Events" width="220" height="143">
      <h1 class="wl-title">Liverpool’s student nights, in your pocket</h1>
      <p class="muted wl-sub">Tickets with no booking fees, ${loyaltyLine()} and deals near the venue.</p>
    </div>
    ${reason ? html`<p class="wl-reason">${icon('lock', 15)}${reason}</p>` : ''}
    ${error ? html`<p class="pin-error center">${error}</p>` : ''}
    <div class="wl-buttons">
      ${ssoButtons('Continue')}
      <button class="btn btn-lg btn-block ${providers.apple || providers.google ? 'btn-glass' : 'btn-primary'}" data-action="email">${icon('user', 18)}Create an account</button>
    </div>
    <p class="wl-signin">Already have an account? <button class="link-btn" data-action="signin">Sign in</button></p>
    <button class="btn btn-ghost btn-block wl-skip" data-action="skip">Look around first</button>
    <p class="wl-legal">By continuing you agree to the Terms of Sale and Privacy Policy. You must be 18 or over.</p>
    <button class="wl-staff" data-action="signin">${icon('lock', 13)} Staff? Sign in with your account</button>`;

  const emailStep = () => html`
    <button class="back-link" data-action="back">${icon('chevronLeft', 18)}Back</button>
    <h1 class="h1">${mode === 'signin' ? 'Sign in' : 'Create an account'}</h1>
    ${reason && mode === 'signin' ? html`<p class="wl-reason">${icon('lock', 15)}${reason}</p>` : ''}
    ${providers.apple || providers.google ? html`<div class="wl-buttons wl-alt">${ssoButtons(mode === 'signin' ? 'Sign in' : 'Continue')}<p class="wl-or">or use your email</p></div>` : ''}
    <form data-form="passwordSubmit" class="wl-form" autocomplete="on">
      <div class="field"><label for="wl-email">Email</label>
        <input class="input" id="wl-email" name="email" type="email" inputmode="email" autocomplete="${mode === 'signin' ? 'username' : 'email'}" required value="${prefill.email}" placeholder="you@student.ac.uk"></div>
      <div class="field"><label for="wl-pw">Password</label>
        <div class="pw-wrap">
          <input class="input" id="wl-pw" name="password" type="${showPassword ? 'text' : 'password'}" autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}" required minlength="${mode === 'signin' ? 1 : MIN_PASSWORD}" placeholder="${mode === 'signin' ? 'Your password' : `At least ${MIN_PASSWORD} characters`}">
          <button type="button" class="pw-toggle" data-action="togglePw" aria-label="${showPassword ? 'Hide password' : 'Show password'}">${showPassword ? 'Hide' : 'Show'}</button>
        </div></div>
      ${error ? html`<p class="pin-error">${error}${error.includes('Sign in instead') ? html` <button type="button" class="link-btn" data-action="signin">Sign in</button>` : ''}</p>` : ''}
      <button class="btn btn-primary btn-lg btn-block" ${busy ? 'disabled' : ''}>${busy ? (mode === 'signin' ? 'Signing in…' : 'Creating…') : mode === 'signin' ? 'Sign in' : 'Continue'}</button>
    </form>
    ${mode === 'signin' ? html`
      <button class="btn btn-ghost btn-block" data-action="forgot">Forgot your password?</button>
      <p class="wl-signin">New here? <button class="link-btn" data-action="signup">Create an account</button></p>`
      : html`<p class="wl-signin">Already have an account? <button class="link-btn" data-action="signin">Sign in</button></p>`}`;

  const profileStep = () => resuming ? html`
    <h1 class="h1">Nearly there</h1>
    <p class="muted">Loading your account…</p>` : html`
    ${provider === 'email' && !liveAuth() ? html`<button class="back-link" data-action="back">${icon('chevronLeft', 18)}Back</button>` : ''}
    <h1 class="h1">Nearly there</h1>
    ${notice ? html`<p class="wl-reason">${icon('user', 15)}${notice}</p>` : ''}
    <p class="muted">${provider !== 'email' ? `Signed in with ${PROVIDER_NAMES[provider] || provider}. ` : ''}Just a few details for your tickets.</p>
    ${!liveAuth() && provider !== 'email' ? html`<p class="hint wl-demo">${icon('alert', 13)} Demo mode: the real ${PROVIDER_NAMES[provider]} sign-in screen appears here once the app is connected to Supabase.</p>` : ''}
    <form data-form="create" class="wl-form" autocomplete="on">
      <div class="field"><label for="wl-name">Full name</label><input class="input" id="wl-name" name="name" autocomplete="name" required value="${prefill.name}" placeholder="As it appears on your ID"></div>
      <div class="field"><label for="wl-em">Email</label><input class="input" id="wl-em" name="email" type="email" autocomplete="email" required value="${prefill.email}" ${prefill.email && liveAuth() ? 'readonly' : ''}></div>
      <div class="field"><label for="wl-dob">Date of birth</label><input class="input" id="wl-dob" name="dob" type="date" required max="${maxDob()}" autocomplete="bday"><small class="hint">Our nights are 18+. You’ll still need physical photo ID at the door.</small></div>
      <div class="field"><label for="wl-uni">University</label>
        <select class="input" id="wl-uni" name="uni">${UNIS.map((u) => html`<option>${u}</option>`)}</select></div>
      <label class="check"><input type="checkbox" name="marketing"><span>Send me ticket releases and offers. You can turn this off any time.</span></label>
      <label class="check"><input type="checkbox" name="terms" required><span>I agree to the Terms of Sale and Privacy Policy.</span></label>
      ${error ? html`<p class="pin-error">${error}</p>` : ''}
      <button class="btn btn-primary btn-lg btn-block" ${busy ? 'disabled' : ''}>${busy ? 'Saving…' : 'Create account'}</button>
    </form>
    ${liveAuth() && hasSession() ? html`<p class="wl-signin">Not ${prefill.email || 'you'}? <button class="link-btn" data-action="signOutNew">Sign out</button></p>` : ''}`;

  const render = () => {
    root.innerHTML = String(html`${step === 'email' || step === 'profile' ? '' : crowdBackdrop()}<div class="welcome">${
      step === 'email' ? emailStep() : step === 'profile' ? profileStep() : startStep()
    }</div>`);
  };

  render();
  // Too young: say so in plain words instead of the phone's "Value must be … or earlier".
  const checkDob = (e) => {
    const el = e.target;
    if (el.id !== 'wl-dob') return;
    el.setCustomValidity(el.value && el.max && el.value > el.max ? 'You need to be 18 or over to use Cool It Events.' : '');
  };
  root.addEventListener('input', checkDob);
  root.addEventListener('change', checkDob);
  const unbind = bindActions(root, {
    provider: (el) => {
      provider = el.dataset.p;
      error = '';
      if (liveAuth()) { signInWith(provider, next); return; }
      step = 'profile';
      render();
    },
    email: () => { step = 'email'; mode = 'signup'; error = ''; render(); root.querySelector('#wl-email')?.focus(); },
    signin: () => { step = 'email'; mode = 'signin'; error = ''; render(); root.querySelector('#wl-email')?.focus(); },
    signup: () => { step = 'email'; mode = 'signup'; error = ''; render(); root.querySelector('#wl-email')?.focus(); },
    back: () => { step = 'start'; error = ''; render(); },
    togglePw: () => {
      const typed = root.querySelector('#wl-pw')?.value || '';
      prefill.email = root.querySelector('#wl-email')?.value || prefill.email;
      showPassword = !showPassword; render();
      const pw = root.querySelector('#wl-pw'); if (pw) { pw.value = typed; pw.focus(); }
    },
    forgot: () => openSheet({
      size: 'sheet-sm',
      render: () => html`<h2 class="sheet-title">Forgot your password?</h2>
        <p class="muted">Password resets by email are coming soon. For now, message Cool It Events and we’ll reset it for you.</p>`,
    }),
    passwordSubmit: async (data) => {
      prefill.email = data.email.trim().toLowerCase();
      error = '';
      if (!liveAuth()) { provider = 'email'; step = 'profile'; render(); return; }
      busy = true; render();
      try {
        const pending = mode === 'signin'
          ? await signInWithPassword(prefill.email, data.password)
          : await signUpWithPassword(prefill.email, data.password);
        busy = false;
        if (finish(pending)) return;
      } catch (err) { error = err.message; }
      busy = false; render();
      root.querySelector(step === 'profile' ? '#wl-name' : '#wl-pw')?.focus();
    },
    create: async (data) => {
      error = '';
      const profile = { provider, name: data.name, email: data.email, uni: data.uni, dob: data.dob, marketing: data.marketing === 'on' };
      busy = true; render();
      try {
        if (!data.name || data.name.trim().length < 2) throw new Error('Add your name.');
        if (store.ageFrom(data.dob) < 18) throw new Error('You need to be 18 or over to use Cool It Events.');
        // Save to the database first, so they're recognised next time on any device.
        if (liveAuth()) await saveProfile(profile);
        store.createAccount(profile);
        toast(`Welcome, ${data.name.trim().split(' ')[0]}!`);
        goNext();
        return;
      } catch (err) {
        error = err.message;
      }
      busy = false; render();
      root.querySelector('.pin-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
    signOutNew: async () => {
      await signOutRemote();
      store.signOut();
      step = 'start'; error = ''; notice = ''; prefill = { name: '', email: '' };
      render();
    },
    skip: () => { store.markWelcomeSeen(); ctx.navigate(next.startsWith('/tickets') || next.startsWith('/rewards') ? '/' : next); },
    install: () => openInstallGuide(),
    installDismiss: () => { dismissInstall(); render(); },
  });
  return () => {
    alive = false;
    unbind();
    root.removeEventListener('input', checkDob);
    root.removeEventListener('change', checkDob);
  };
}
