// Sign in with Apple, Google or email + password, through Supabase Auth. Everything happens
// inside the app, so it works in the iPhone Home Screen app. Returning people are recognised by
// their saved profile and go straight in; new people fill in a short profile.
// (Email codes are kept below for when the app has its own email service.)
// Until js/config.js has the Supabase details, the app runs in demo mode on this device only.
import { CONFIG } from './config.js';

const SESSION_KEY = 'coolit.session';
const NEXT_KEY = 'coolit.authNext';
const PENDING_KEY = 'coolit.authPending';

export const liveAuth = () => !!(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

const base = () => CONFIG.supabaseUrl.replace(/\/$/, '');
const authUrl = (path) => `${base()}/auth/v1${path}`;
const returnUrl = () => `${location.origin}${location.pathname}`;
const jsonHeaders = (token) => ({
  'Content-Type': 'application/json',
  apikey: CONFIG.supabaseAnonKey,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

/** Turn Supabase's error replies into something a customer can act on. */
async function authError(res, fallback) {
  let body = {};
  try { body = await res.json(); } catch { /* not JSON */ }
  const msg = String(body.msg || body.message || body.error_description || body.error || '');
  const code = String(body.error_code || body.code || '');
  if (res.status === 429 || /rate limit/i.test(msg)) return new Error('Too many codes asked for. Wait a minute, then try again.');
  if (/not.*authori[sz]ed/i.test(msg) || code === 'email_address_not_authorized') {
    return new Error('Email sign-in isn’t open to the public yet. For now it only works for the team’s own email addresses.');
  }
  if (/expired|invalid/i.test(msg) || code === 'otp_expired') return new Error('That code is wrong or has expired. Check the latest email, or send a new code.');
  if (/signups not allowed/i.test(msg)) return new Error('New sign-ups are switched off at the moment.');
  return new Error(msg || fallback);
}

/* ---------- Session (kept in this device's storage, refreshed when it runs out) ---------- */

function readSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
}

function saveSession(s) {
  const session = {
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    expires_at: s.expires_at || Math.floor(Date.now() / 1000) + Number(s.expires_in || 3600),
  };
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* ignore */ }
  return session;
}

export const hasSession = () => liveAuth() && !!readSession()?.refresh_token;

/** The signed-in Supabase user's id (from the session token), or null. */
export function sessionUserId() {
  const s = readSession();
  if (!s?.access_token) return null;
  try { return JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || null; } catch { return null; }
}

/** How the signed-in person logs in ('google', 'apple' or 'email'), from the session token. */
export function sessionProvider() {
  const s = readSession();
  try { return JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).app_metadata?.provider || 'email'; } catch { return 'email'; }
}

/** Count rows matching a REST query (e.g. 'profiles?notifications_on=eq.true'). */
export async function dbCount(path) {
  const token = await accessToken();
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${base()}/rest/v1/${path}${sep}select=id&limit=1`, { headers: { ...jsonHeaders(token), Prefer: 'count=exact' } });
  if (!res.ok) return 0;
  return Number((res.headers.get('content-range') || '').split('/')[1]) || 0;
}

/** Call the database's REST API as the signed-in person (or signed out if not). */
export async function db(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const token = await accessToken();
  const res = await fetch(`${base()}/rest/v1/${path}`, {
    method,
    headers: { ...jsonHeaders(token), ...headers },
    signal,
    body: body == null ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const e = new Error(String(err.message || err.msg || `Database error (${res.status})`));
    e.status = res.status;
    throw e;
  }
  // Saves often come back with an empty body (201/204): that's success, not an error.
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

/* The sign-in on this device stopped working (signed out elsewhere, password changed, account
 * removed). The app listens for this and signs the person out with a message, rather than
 * quietly carrying on without their account (which made their tickets disappear). */
const lostHooks = new Set();
export const onSessionLost = (fn) => { lostHooks.add(fn); return () => lostHooks.delete(fn); };

let refreshing = null; // one refresh at a time: the app often asks for several things at once

/** A valid access token, refreshing it first if it's about to run out. Null if signed out. */
export async function accessToken() {
  const s = readSession();
  if (!liveAuth() || !s) return null;
  if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${authUrl('/token')}?grant_type=refresh_token`, {
          method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ refresh_token: s.refresh_token }),
        });
        if (res.ok) return saveSession(await res.json()).access_token;
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          // Supabase refused this sign-in: it won't work again on this device.
          if (readSession()?.refresh_token === s.refresh_token) {
            try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
            lostHooks.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
          }
          return null;
        }
        return s.access_token; // Supabase busy: try the old one (fails safely, never signed out)
      } catch {
        return s.access_token; // offline: try the old one
      } finally {
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

/* ---------- Sign-in methods ---------- */

let providersPromise = null;
/** Which sign-in methods are switched on in Supabase. Returns { apple, google, email }. */
export function enabledProviders() {
  if (!liveAuth()) return Promise.resolve({ apple: true, google: true, email: true });
  if (!providersPromise) {
    providersPromise = fetch(authUrl('/settings'), { headers: { apikey: CONFIG.supabaseAnonKey } })
      .then((r) => r.json())
      .then((d) => ({ apple: !!d.external?.apple, google: !!d.external?.google, email: d.external?.email !== false }))
      .catch(() => ({ apple: false, google: false, email: true }));
  }
  return providersPromise;
}

/** Leave for Apple's or Google's sign-in page. Comes back to the app with a session. */
export function signInWith(provider, next = '/') {
  try { sessionStorage.setItem(NEXT_KEY, next); } catch { /* ignore */ }
  location.href = `${authUrl('/authorize')}?provider=${encodeURIComponent(provider)}&redirect_to=${encodeURIComponent(returnUrl())}`;
}

/* ---------- Email + password ----------
 * Needs "Confirm email" switched off in Supabase (Authentication → Sign In / Providers → Email)
 * until the app has its own email service; then email checks can be switched back on. */

export const MIN_PASSWORD = 8;

/** Create a login with email + password. Returns the sign-in details (see finishSignIn). */
export async function signUpWithPassword(email, password) {
  if (String(password).length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters for your password.`);
  const res = await fetch(authUrl('/signup'), { method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ email, password }) });
  if (!res.ok) {
    const body = await res.clone().json().catch(() => ({}));
    if (body.error_code === 'user_already_exists' || /already registered/i.test(body.msg || '')) {
      const e = new Error('There’s already an account with this email. Sign in instead.');
      e.code = 'exists';
      throw e;
    }
    if (body.error_code === 'weak_password') throw new Error(body.msg || 'Choose a stronger password.');
    throw await authError(res, 'Couldn’t create your account. Try again.');
  }
  const data = await res.json();
  if (!data.access_token) {
    throw new Error('Your account was made, but Supabase is still asking for email confirmation. Switch “Confirm email” off in Supabase (see SETUP-STEPS.md), then sign in.');
  }
  return finishSignIn(data);
}

/** Sign in with email + password. */
export async function signInWithPassword(email, password) {
  const res = await fetch(`${authUrl('/token')}?grant_type=password`, { method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ email, password }) });
  if (!res.ok) {
    const body = await res.clone().json().catch(() => ({}));
    if (body.error_code === 'invalid_credentials' || /invalid login/i.test(body.msg || '')) throw new Error('That email and password don’t match. Check them and try again.');
    if (body.error_code === 'email_not_confirmed') throw new Error('This account still needs email confirmation. Switch “Confirm email” off in Supabase, or confirm the email first.');
    throw await authError(res, 'Couldn’t sign in. Try again.');
  }
  return finishSignIn(await res.json());
}

/** Email a 6-digit sign-in code. Works for new and returning people alike (needs your own email service). */
export async function sendEmailCode(email, next = '/') {
  try { sessionStorage.setItem(NEXT_KEY, next); } catch { /* ignore */ }
  const res = await fetch(`${authUrl('/otp')}?redirect_to=${encodeURIComponent(returnUrl())}`, {
    method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ email, create_user: true }),
  });
  if (!res.ok) throw await authError(res, 'Couldn’t send the code. Check the email address and try again.');
}
export const sendEmailLink = sendEmailCode;

/** Check the code from the email. Returns the sign-in details (see finishSignIn). */
export async function verifyEmailCode(email, code) {
  const res = await fetch(authUrl('/verify'), {
    method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ type: 'email', email, token: String(code).trim() }),
  });
  if (!res.ok) throw await authError(res, 'That code didn’t work. Try again.');
  return finishSignIn(await res.json());
}

/** The saved profile for this login, or null if they haven't made one yet. */
async function fetchProfile(token, userId) {
  const res = await fetch(`${base()}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=full_name,email,university,date_of_birth,marketing_opt_in`, {
    headers: jsonHeaders(token),
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return rows[0] || null;
}

/**
 * After any sign-in: save the session, look up who it is and whether they already have a
 * profile. Returns { id, provider, email, name, profile } and keeps it for the welcome screen.
 */
async function finishSignIn(sessionData) {
  const session = saveSession(sessionData);
  return describeSignIn(session.access_token, sessionData.user);
}

/**
 * Already signed in on this device but never finished their details (e.g. they closed the app
 * on the "Nearly there" screen after Google sign-in): pick up where they left off.
 */
export async function resumeSignIn() {
  if (!hasSession()) return null;
  const token = await accessToken();
  return token ? describeSignIn(token) : null;
}

async function describeSignIn(token, knownUser) {
  let user = knownUser;
  if (!user) {
    user = await fetch(authUrl('/user'), { headers: jsonHeaders(token) }).then((r) => r.json()).catch(() => ({}));
  }
  const meta = user?.user_metadata || {};
  const pending = {
    id: user?.id,
    provider: user?.app_metadata?.provider || 'email',
    email: user?.email || '',
    name: meta.full_name || meta.name || '',
    profile: user?.id ? await fetchProfile(token, user.id).catch(() => null) : null,
  };
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending)); } catch { /* ignore */ }
  return pending;
}

/**
 * Run at start-up. If we've just come back from Apple/Google (or an email link opened in this
 * browser), finish signing in and hand over to the welcome screen. Returns true if it did.
 */
export async function handleAuthReturn() {
  const hash = location.hash.slice(1);
  if (!liveAuth() || !/(^|&)(access_token|error_description)=/.test(hash)) return false;
  const p = new URLSearchParams(hash);
  let next = '/';
  try { next = sessionStorage.getItem(NEXT_KEY) || '/'; } catch { /* ignore */ }
  if (p.get('error_description')) {
    history.replaceState(null, '', `${location.pathname}#/welcome?error=${encodeURIComponent(p.get('error_description'))}`);
    return true;
  }
  await finishSignIn({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: p.get('expires_in') });
  history.replaceState(null, '', `${location.pathname}#/welcome?step=finish&next=${encodeURIComponent(next)}`);
  return true;
}

/** Sign-in details waiting for the welcome screen. */
export function pendingSignIn() {
  try { return JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null'); } catch { return null; }
}

export function clearPending() {
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
}

/** Save a new person's profile to the database (profiles table). */
export async function saveProfile(profile) {
  const pending = pendingSignIn();
  const token = await accessToken();
  if (!liveAuth() || !token || !pending?.id) return;
  const res = await fetch(`${base()}/rest/v1/profiles`, {
    method: 'POST',
    headers: { ...jsonHeaders(token), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({
      id: pending.id, full_name: profile.name, email: profile.email, university: profile.uni || null,
      date_of_birth: profile.dob, marketing_opt_in: !!profile.marketing,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const msg = String(body.message || body.msg || '');
    throw new Error(/date_of_birth/.test(msg) ? 'You need to be 18 or over to use Cool It Events.'
      : `Couldn’t save your details${msg ? `: ${msg}` : ''}. Try again.`);
  }
  clearPending();
}

export async function signOutRemote() {
  const s = readSession();
  try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
  clearPending();
  if (!liveAuth() || !s) return;
  try { await fetch(authUrl('/logout'), { method: 'POST', headers: jsonHeaders(s.access_token) }); } catch { /* offline */ }
}
