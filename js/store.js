// App data, loaded from the Supabase database (the only source of truth).
// Screens read from `state` synchronously; every change is written to the database first and
// then re-loaded, so every device sees the same thing. The device keeps only a small offline
// copy (your tickets for the door, the nights, your profile) plus a few preferences.
import { db, dbCount, hasSession, sessionUserId, sessionProvider } from './auth.js';
import * as door from './door.js';
import { relDay } from './ui.js';
import { ARRIVAL_SLOTS } from './seed.js';
import { isStandalone } from './install.js';

const CACHE_KEY = 'coolit.cache.v3';
const DEVICE_KEY = 'coolit.device.v1';
// The old on-device data (demo staff, partners, sales…) is retired: wipe it.
try { ['coolit.state.v2', 'coolit.pushSync'].forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }

const DEFAULT_LEVELS = [
  { name: 'Fresher', minVisits: 0, perk: 'Collect a stamp every night you attend' },
  { name: 'Regular', minVisits: 10, perk: '' },
  { name: 'Legend', minVisits: 25, perk: '' },
];
const DEFAULT_AUTOMATIONS = { doorsOpen: true, lowStock: true, almostFree: true, freeUnlocked: true, shiftReminder: false };

function emptyState() {
  return {
    loaded: false,
    settings: { orgName: 'Cool It Events', city: 'Liverpool', competitorFeePct: 10, processorFeePct: 1.5, processorFeeFixed: 0.2, appFeePct: 5, appFeeMin: 0.25 },
    venues: [], events: [], history: [],
    tickets: [], vouchers: [],
    staff: [], shifts: [], partners: [],
    loyalty: { enabled: true, stampsForFreeEntry: 5, drinksEnabled: false, stampsForDrink: 3, levels: DEFAULT_LEVELS, members: 0, redemptions: 0 },
    user: { id: null, name: '', email: '', uni: '', dob: '', stamps: 0, lifetimeVisits: 0, joined: null, notify: true, marketingOptIn: false },
    account: null,
    needsProfile: false, // signed in, but hasn't filled in their details yet (no profile saved)
    session: { role: 'customer', staffId: null },
    scanLog: [],
    notifications: { optedIn: 0, automations: { ...DEFAULT_AUTOMATIONS }, sent: [] },
    inbox: [],
    installs: null, // managers: { active30, home30, ever } Home Screen app use (null until 0010 is run)
    teamRota: null, // everyone's upcoming shifts (names, roles, times) for staff; null until 0009 is run
    reps: [], repSettings: { enabled: true, type: 'percent', value: 10, linkDays: 7, onlyCheckedIn: false },
    repSales: [], repPayouts: [], repTotals: {}, repLeaderboard: [],
    nearFree: 0, // manager only: customers within 2 stamps of free entry
    welcomeSeen: false, repRef: null, linkDays: 7,
  };
}

const listeners = new Set();
let state = load();

function load() {
  const s = emptyState();
  try {
    const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cache) Object.assign(s, cache, { loaded: false });
    const device = JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null');
    if (device) Object.assign(s, device);
  } catch { /* start empty */ }
  return s;
}

/** Save the offline copy (only what's needed without signal) and device preferences. */
function persist() {
  try {
    const { settings, venues, events, tickets, vouchers, user, account, session, loyalty, partners, linkDays } = state;
    localStorage.setItem(CACHE_KEY, JSON.stringify({ settings, venues, events, tickets, vouchers, user, account, session, loyalty, partners, linkDays }));
    localStorage.setItem(DEVICE_KEY, JSON.stringify({ welcomeSeen: state.welcomeSeen, repRef: state.repRef }));
  } catch { /* storage full/blocked */ }
}

export const getState = () => state;
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
// The app reloads from the database every minute. Only redraw screens when something actually
// changed, so pages don't flicker or jump while people are reading them.
let lastCommitted = '';
function commit() {
  let snapshot = null;
  try { snapshot = JSON.stringify(state); } catch { /* can't compare: treat as changed */ }
  if (snapshot !== null && snapshot === lastCommitted) return;
  lastCommitted = snapshot ?? '';
  persist();
  listeners.forEach((fn) => fn(state));
}

/* ---------- Helpers ---------- */

const pence = (n) => Math.round((Number(n) || 0) * 100);
const pounds = (p) => (Number(p) || 0) / 100;
const sameEmail = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const enc = encodeURIComponent;
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

/** Turn database errors into plain English where we can. */
function friendly(err) {
  const m = String(err?.message || err);
  if (/violates foreign key/i.test(m)) return new Error('This is still used elsewhere (e.g. it has sold tickets), so it can’t be deleted. Unpublish or switch it off instead.');
  if (/duplicate key.*email/i.test(m)) return new Error('Someone else already uses that email.');
  if (/duplicate key.*shifts/i.test(m)) return new Error('That person is already on the rota for this night.');
  if (/duplicate key.*code/i.test(m)) return new Error('That code is already used.');
  if (/row-level security/i.test(m)) return new Error('You don’t have permission to do that.');
  if (/at least one active manager/i.test(m)) return new Error('There must always be at least one active manager with a sign-in email.');
  return err instanceof Error ? err : new Error(m);
}
async function write(fn) {
  try { return await fn(); } catch (err) { throw friendly(err); }
}

function arrivalSlot(date) {
  const d = new Date(date);
  const mins = d.getHours() * 60 + d.getMinutes();
  const rel = (mins < 12 * 60 ? mins + 24 * 60 : mins) - 22 * 60; // minutes after 22:00
  return Math.max(0, Math.min(ARRIVAL_SLOTS.length - 1, Math.floor(rel / 30)));
}

/* ---------- Mapping database rows to the app's shapes ---------- */

const toEvent = (r) => ({
  id: r.id, seriesKey: r.series_key, recurring: !!r.series_key, title: r.title, tag: r.tag || '', description: r.description || '',
  lineup: r.lineup || '', venueId: r.venue_id, start: r.starts_at, end: r.ends_at, capacity: r.capacity, color: r.color || '#0a84ff',
  status: r.status,
  tiers: [...(r.ticket_tiers || [])].sort((a, b) => a.position - b.position).map((t) => ({
    id: t.id, name: t.name, price: pounds(t.price_pence), allocation: t.allocation, sold: t.sold, door: t.door_only, position: t.position,
    left: t.left_count === undefined ? t.allocation - t.sold : t.left_count, // null = plenty (customers only see the last 50)
  })),
  checkIns: 0, doorSales: 0, rewardEntries: 0, onlinePaid: null, doorPaid: null, appFees: 0, tierPaid: null, arrivals: ARRIVAL_SLOTS.map(() => 0),
});

function toTicket(r, events = state.events) {
  const e = events.find((x) => x.id === r.event_id);
  const tier = e?.tiers.find((t) => t.id === r.tier_id);
  return {
    id: r.id, code: r.code, eventId: r.event_id, tierId: r.tier_id,
    tierName: r.kind === 'reward' ? 'Loyalty free entry' : tier?.name || r.ticket_tiers?.name || 'Ticket',
    price: r.kind === 'reward' ? 0 : r.orders?.quantity ? pounds(r.orders.total_pence / r.orders.quantity) : tier ? tier.price : pounds(r.ticket_tiers?.price_pence), // what they paid, even if the price changes later
    holder: r.holder_name, userId: 'me', purchasedAt: r.created_at, scannedAt: r.scanned_at, cancelled: r.voided_at ? r.void_reason || 'Cancelled' : '', kind: 'ticket', reward: r.kind === 'reward',
    eventTitle: e?.title || r.events?.title || '', eventStart: e?.start || r.events?.starts_at || null,
  };
}

const toStaff = (r) => ({ id: r.id, userId: r.user_id, name: r.name, role: r.role, email: r.email || '', phone: r.phone || '', hourlyRate: pounds(r.hourly_rate_pence), active: r.active, pin: '' });
const toShift = (r) => ({ id: r.id, eventId: r.event_id, staffId: r.staff_id, role: r.role, start: String(r.starts).slice(0, 5), end: String(r.ends).slice(0, 5), confirmed: r.confirmed });
const toPartner = (r, stats = {}, fee = 0) => ({
  id: r.id, name: r.name, category: r.category || '', emoji: r.emoji || '⭐', color: r.color || '#ff9f0a', offer: r.offer, code: r.code || '',
  details: r.details || '', address: r.address || '', walkMins: r.walk_minutes || 0, weeklyFee: pounds(fee), active: r.active,
  venueIds: r.venue_ids || [], placements: r.placements || [], impressions: stats.impression || 0, clicks: stats.click || 0,
});

/* ---------- Loading from the database ---------- */

let loading = null;
let lastFull = 0;
let ensuredNights = false;
let staffLinkTriedFor = null; // the login we last asked the database to link to the staff list

/** Load everything this person is allowed to see. Safe to call often. */
export function refresh() {
  if (loading) return loading;
  loading = (async () => {
    try { await loadAll(); } catch (err) { console.warn('Could not load from the database', err); }
    finally { loading = null; }
  })();
  return loading;
}

async function loadAll() {
  const uid = hasSession() ? sessionUserId() : null;
  const now = new Date().toISOString();

  // Public: settings, venues, nights, offers, loyalty rules.
  const [org, venues, events, partners, loyalty, linkDays] = await Promise.all([
    db('org_settings?select=*').catch(() => []),
    db('venues?select=*&order=name'),
    db(`events?select=*,ticket_tiers:release_status(*)&ends_at=gte.${enc(daysAgo(0.25))}&order=starts_at`),
    db('partners?select=*&order=name').catch(() => []),
    db('loyalty_settings?select=*').catch(() => []),
    db('rpc/rep_link_days', { method: 'POST', body: {} }).catch(() => 7),
  ]);
  const o = org[0];
  if (o) {
    state.settings = { ...state.settings, orgName: o.org_name, city: o.city, competitorFeePct: Number(o.competitor_fee_pct), processorFeePct: Number(o.processor_fee_pct), processorFeeFixed: pounds(o.processor_fee_fixed_pence) };
    state.notifications.automations = { ...DEFAULT_AUTOMATIONS, ...(o.notification_automations || {}) };
  }
  state.venues = venues.map((v) => ({ id: v.id, name: v.name, area: v.area || '', address: v.address || '', lat: Number(v.latitude), lng: Number(v.longitude) }));
  state.events = events.map(toEvent);
  // Keep the ad counts and fees from the last manager load (they come from a separate request).
  const adCounts = Object.fromEntries(state.partners.map((p) => [p.id, { impression: p.impressions, click: p.clicks }]));
  const adFees = Object.fromEntries(state.partners.map((p) => [p.id, pence(p.weeklyFee)]));
  state.partners = partners.map((p) => toPartner(p, adCounts[p.id], adFees[p.id]));
  const L = loyalty[0];
  if (L) Object.assign(state.loyalty, { enabled: L.enabled, stampsForFreeEntry: L.stamps_for_free_entry, drinksEnabled: L.drinks_enabled, stampsForDrink: L.stamps_for_drink, levels: L.levels?.length ? L.levels : DEFAULT_LEVELS });
  state.linkDays = Number(linkDays) || 0;

  if (!uid) {
    state.loaded = true;
    commit();
    return;
  }

  // Signed in: profile, stamps, my tickets and vouchers, staff role, notifications.
  const [profile, stamps, myTickets, myVouchers, myStaff, sent, opens] = await Promise.all([
    db(`profiles?select=*&id=eq.${uid}`),
    db(`stamp_balances?select=*&user_id=eq.${uid}`).catch(() => []),
    db(`tickets?select=*,ticket_tiers:release_status(name,price_pence),events(title,starts_at),orders(total_pence,quantity)&user_id=eq.${uid}&order=created_at.desc`),
    db(`vouchers?select=*&user_id=eq.${uid}&order=created_at.desc`).catch(() => []),
    db(`staff?select=*&user_id=eq.${uid}&active=is.true`).catch(() => []),
    db(`notifications?select=*&status=eq.sent&order=sent_at.desc&limit=60`).catch(() => []),
    db(`notification_opens?select=notification_id&user_id=eq.${uid}`).catch(() => []),
  ]);
  // The sign-in stopped working while loading: these answers came back without the account, so
  // they'd look empty. Keep what's on screen (the app is signing them out with a message).
  if (!hasSession() || sessionUserId() !== uid) return;
  const p = profile[0];
  const bal = stamps[0] || {};
  // Signed in but no saved details: the app asks them to finish (instead of acting signed out).
  state.needsProfile = !p;
  if (p && !state.account) state.account = { provider: sessionProvider(), email: p.email, createdAt: p.created_at };
  if (p) {
    state.user = { id: uid, name: p.full_name, email: p.email, uni: p.university || '', dob: p.date_of_birth, stamps: bal.stamps || 0, lifetimeVisits: bal.visits || 0, joined: p.created_at, notify: p.notifications_on, marketingOptIn: p.marketing_opt_in };
    if (state.account) state.account.email = p.email;
  }
  if (p) noteAppOpen();
  state.tickets = myTickets.map((r) => toTicket(r));
  state.vouchers = myVouchers.map((v) => ({ id: v.id, code: v.code, type: v.kind, label: 'Free drink', userId: 'me', createdAt: v.created_at, redeemedAt: v.redeemed_at }));
  // Not linked to the staff list yet? Ask the database to link this login by its sign-in email
  // (a manager may have added them before or after they made their account). Once per sign-in.
  if (!myStaff[0] && staffLinkTriedFor !== uid) {
    staffLinkTriedFor = uid;
    const linked = await db('rpc/link_my_staff', { method: 'POST', body: {} }).catch(() => []);
    if (Array.isArray(linked) && linked[0]) myStaff.push(linked[0]);
  }
  const me = myStaff[0] ? toStaff(myStaff[0]) : null;
  state.session = me ? { role: me.role === 'Manager' ? 'manager' : 'staff', staffId: me.id } : { role: 'customer', staffId: null };
  if (me && !state.staff.some((x) => x.id === me.id)) state.staff = [me];

  const read = new Set(opens.map((x) => x.notification_id));
  state.inbox = sent.filter((n) => includesMe(n.audience)).map((n) => ({
    id: n.id, nid: n.id, tag: n.auto_key || n.id, title: n.title, body: n.body, url: n.url, at: n.sent_at, read: read.has(n.id),
  }));

  if (me) await loadStaffData(me);
  else state.scanLog = [];
  if (state.session.role === 'manager' && Date.now() - lastFull > 20000) {
    lastFull = Date.now();
    await loadManagerData();
  }
  state.loaded = true;
  commit();
}

/** Door staff and reps: rota, door counts, scan log, their rep sales. */
async function loadStaffData(me) {
  const upcoming = state.events.map((e) => e.id);
  const ids = upcoming.length ? `(${upcoming.join(',')})` : '(00000000-0000-0000-0000-000000000000)';
  // Managers get the full rep figures from loadManagerData; loading a shorter list here as well
  // made the data flip back and forth on every refresh (and the dashboard redraw for nothing).
  const repsHere = state.session.role !== 'manager';
  const skip = Promise.resolve(null);
  const [tiers, repTotals, shifts, scans, stats, reps, repSettings, repSales, repPayouts, board, rota] = await Promise.all([
    db(`ticket_tiers?select=*&event_id=in.${ids}`).catch(() => null), // staff see exact sales; customers see a rounded version
    db('rpc/rep_totals', { method: 'POST', body: {} }).catch(() => null),
    db('shifts?select=*').catch(() => []),
    db('rpc/recent_scans', { method: 'POST', body: {} }).catch(() => []),
    db('rpc/event_stats', { method: 'POST', body: { p_since: daysAgo(1) } }).catch(() => []),
    repsHere ? db('reps?select=*').catch(() => []) : skip,
    repsHere ? db('rep_settings?select=*').catch(() => []) : skip,
    repsHere ? db('rep_sales?select=*&order=created_at.desc&limit=500').catch(() => []) : skip,
    repsHere ? db('rep_payouts?select=*&order=paid_at.desc').catch(() => []) : skip,
    db('rpc/rep_leaderboard', { method: 'POST', body: {} }).catch(() => []),
    db('rpc/team_rota', { method: 'POST', body: { p_days: 14 } }).catch(() => null),
  ]);
  if (tiers) for (const e of state.events) e.tiers = toEvent({ ticket_tiers: tiers.filter((t) => t.event_id === e.id) }).tiers;
  if (repTotals) state.repTotals = repTotals;
  state.shifts = shifts.map(toShift);
  state.teamRota = Array.isArray(rota) ? rota.map((r) => ({
    id: r.shift_id, eventId: r.event_id, staffId: r.staff_id, name: r.name, role: r.role,
    start: String(r.starts).slice(0, 5), end: String(r.ends).slice(0, 5), confirmed: r.confirmed, isMe: r.is_me,
  })) : null;
  applyEventStats(state.events, stats);
  state.scanLog = (scans || []).map((s) => ({ at: s.at, eventId: s.event_id, code: s.code, status: s.result, holder: s.holder || null }));
  if (repsHere) applyReps(reps, repSettings[0], repSales, repPayouts);
  state.repLeaderboard = board.map((b) => ({ name: b.name, tickets: Number(b.tickets) || 0 }));
  if (!state.staff.length) state.staff = [me];
}

function applyReps(reps, rs, sales, payouts) {
  state.reps = reps.map((r) => ({ staffId: r.staff_id, code: r.code, active: r.active, rate: r.commission_type ? { type: r.commission_type, value: Number(r.commission_value) } : null, createdAt: r.created_at }));
  if (rs) state.repSettings = { enabled: rs.enabled, type: rs.commission_type, value: Number(rs.commission_value), linkDays: rs.link_days, onlyCheckedIn: rs.only_checked_in };
  const codeOf = (id) => state.reps.find((r) => r.staffId === id)?.code || '';
  const allEvents = [...state.events, ...state.history];
  state.repSales = sales.map((x) => {
    const e = allEvents.find((ev) => ev.id === x.event_id);
    return {
      id: x.id, staffId: x.staff_id, code: codeOf(x.staff_id), eventId: x.event_id, eventTitle: e?.title || 'A Cool It night', start: e?.start,
      tierName: '', qty: x.quantity, price: x.quantity ? pounds(x.gross_pence) / x.quantity : 0, gross: pounds(x.gross_pence),
      commission: pounds(x.commission_pence), checkedIn: x.checked_in || 0, at: x.created_at,
    };
  });
  state.repPayouts = payouts.map((p) => ({ id: p.id, staffId: p.staff_id, amount: pounds(p.amount_pence), at: p.paid_at, note: p.note || '' }));
}

/** Put the database's per-night totals (check-ins, door sales, free entries, arrivals) onto events. */
function applyEventStats(events, stats) {
  const byId = Object.fromEntries((stats || []).map((x) => [x.id, x]));
  for (const e of events) {
    const x = byId[e.id];
    e.doorSales = x ? x.door_sales : 0;
    e.checkIns = x ? x.scans + x.door_sales : 0;
    e.rewardEntries = x ? x.reward_entries : 0;
    e.holders = x ? x.holders : 0;
    e.orders = x && x.orders != null ? Number(x.orders) : null; // online orders (null until 0008 is run)
    // What was actually paid (managers only). Changing a price later doesn't change these.
    e.onlinePaid = x?.online_pence != null ? pounds(x.online_pence) : null;
    e.doorPaid = x?.door_pence != null ? pounds(x.door_pence) : null;
    e.appFees = pounds(x?.app_fee_pence);
    e.tierPaid = x?.tier_pence || null;
    e.arrivals = x && Array.isArray(x.arrivals) ? x.arrivals : ARRIVAL_SLOTS.map(() => 0);
  }
}

/** Managers: the whole team, rota, partners, reps, notifications and the last 9 weeks of nights. */
/**
 * Note that this person opened the app, and whether from their Home Screen, for the dashboard's
 * install figure. At most every 3 hours, or straight away when they switch to the Home Screen app.
 */
const NOTE_KEY = 'coolit.openNoted';
function noteAppOpen() {
  const home = isStandalone();
  let last = null;
  try { last = JSON.parse(localStorage.getItem(NOTE_KEY) || 'null'); } catch { /* ignore */ }
  if (last && last.uid === sessionUserId() && last.home === home && Date.now() - last.at < 3 * 3600000) return;
  try { localStorage.setItem(NOTE_KEY, JSON.stringify({ uid: sessionUserId(), home, at: Date.now() })); } catch { /* ignore */ }
  db('rpc/note_app_open', { method: 'POST', body: { p_home_screen: home } }).catch(() => {});
}

async function loadManagerData() {
  if (!ensuredNights) {
    ensuredNights = true;
    const made = await db('rpc/ensure_upcoming_nights', { method: 'POST', body: { p_weeks: 4 } }).catch(() => 0);
    if (made) {
      const events = await db(`events?select=*,ticket_tiers(*)&ends_at=gte.${enc(daysAgo(0.25))}&order=starts_at`);
      state.events = events.map(toEvent);
    }
  }
  const since = daysAgo(63);
  const [appFee, partnerFees, staff, past, stats, totals, partnersAll, sent, members, optedIn, reps, repSettings, repSales, repPayouts, installs] = await Promise.all([
    db('platform_fee?select=*').catch(() => []),
    db('partner_fees?select=*').catch(() => []),
    db('staff?select=*&order=name'),
    db(`events?select=*,ticket_tiers(*)&ends_at=lt.${enc(daysAgo(0.25))}&starts_at=gte.${enc(since)}&order=starts_at`),
    db('rpc/event_stats', { method: 'POST', body: { p_since: since } }).catch(() => []),
    db('rpc/dashboard_stats', { method: 'POST', body: {} }).catch(() => ({})),
    db('partners?select=*&order=name'),
    db('notifications?select=*&order=created_at.desc&limit=100'),
    dbCount('profiles'),
    dbCount('profiles?notifications_on=is.true'),
    db('reps?select=*'),
    db('rep_settings?select=*'),
    db('rep_sales?select=*&order=created_at.desc&limit=1000'),
    db('rep_payouts?select=*&order=paid_at.desc'),
    db('rpc/install_stats', { method: 'POST', body: {} }).catch(() => null),
  ]);
  state.installs = installs && typeof installs === 'object' ? { active30: Number(installs.active30) || 0, home30: Number(installs.home30) || 0, ever: Number(installs.ever) || 0 } : null;
  if (appFee[0]) Object.assign(state.settings, { appFeePct: Number(appFee[0].pct), appFeeMin: pounds(appFee[0].min_pence) });
  state.staff = staff.map(toStaff);
  const pastEvents = past.filter((e) => e.status !== 'cancelled').map(toEvent);
  applyEventStats([...state.events, ...pastEvents], stats);
  state.history = pastEvents.map((e) => {
    const online = e.tiers.filter((t) => !t.door);
    return {
      id: e.id, seriesKey: e.seriesKey, title: e.title, venueId: e.venueId, color: e.color, start: e.start, capacity: e.capacity,
      ticketsSold: online.reduce((a, t) => a + t.sold, 0), doorSales: e.doorSales, orders: e.orders,
      onlineRevenue: onlineRevenueOf(e), revenue: revenueOf(e), appFees: e.appFees,
      checkIns: e.checkIns, rewardEntries: e.rewardEntries, tiers: online.map((t) => ({ name: t.name, price: t.price, sold: t.sold })), arrivals: e.arrivals,
    };
  });
  const adStats = totals.partners || {};
  const feeOf = Object.fromEntries(partnerFees.map((f) => [f.partner_id, f.weekly_fee_pence]));
  state.partners = partnersAll.map((p) => toPartner(p, adStats[p.id], feeOf[p.id]));
  const openCount = totals.opens || {};
  state.notifications.sent = sent.map((n) => ({
    id: n.id, title: n.title, body: n.body, url: n.url, audience: n.audience, audienceLabel: audienceLabel(n.audience),
    // Reach is counted when it's sent; people who get tickets later can still open it, so never show fewer reached than opened.
    recipients: Math.max(n.recipients || 0, openCount[n.id] || 0), status: n.status, createdAt: n.created_at, sendAt: n.send_at, sentAt: n.sent_at,
    auto: n.automation, tag: n.auto_key || n.id, opens: openCount[n.id] || 0,
    push: n.push_sent != null || n.push_failed != null ? { sent: n.push_sent || 0, failed: n.push_failed || 0 } : null,
  }));
  state.nearFree = Number(totals.near_free) || 0;
  state.ticketHolders = Object.fromEntries([...state.events, ...pastEvents].map((e) => [e.id, e.holders || 0]));
  state.loyalty.members = members;
  state.loyalty.redemptions = Number(totals.redemptions) || 0;
  state.notifications.optedIn = optedIn;
  applyReps(reps, repSettings[0], repSales, repPayouts);
}

/* ---------- Selectors ---------- */

export const venue = (id) => state.venues.find((v) => v.id === id) || { name: 'TBC', area: '', address: '' };
export const eventById = (id) => state.events.find((e) => e.id === id) || state.history.find((e) => e.id === id) || null;
export const staffById = (id) => state.staff.find((s) => s.id === id);

export const upcomingEvents = ({ includeDrafts = false } = {}) =>
  state.events
    .filter((e) => new Date(e.end) > new Date() && (includeDrafts || e.status === 'published'))
    .sort((a, b) => new Date(a.start) - new Date(b.start));

export const onlineTiers = (e) => e.tiers.filter((t) => !t.door);
export const doorTier = (e) => e.tiers.find((t) => t.door);
export const soldCount = (e) => onlineTiers(e).reduce((a, t) => a + t.sold, 0) + (e.rewardEntries || 0);
export const onlineAllocation = (e) => onlineTiers(e).reduce((a, t) => a + t.allocation, 0);
/** What a release has taken: the prices people paid, or today's price until that has loaded. */
export const tierRevenue = (e, t) => (e.tierPaid ? pounds(e.tierPaid[t.id]) : t.sold * t.price);
export const doorRevenueOf = (e) => e.doorPaid ?? (e.doorSales || 0) * (doorTier(e)?.price || 0);
export const onlineRevenueOf = (e) => e.onlinePaid ?? onlineTiers(e).reduce((a, t) => a + t.sold * t.price, 0);
export const revenueOf = (e) => onlineRevenueOf(e) + doorRevenueOf(e);
export const currentTier = (e) => (e ? onlineTiers(e).find((t) => t.sold < t.allocation) || null : null);
export const fromPrice = (e) => (currentTier(e) || doorTier(e) || e.tiers[0] || { price: 0 }).price;
export const remainingPct = (e) => {
  const alloc = onlineAllocation(e);
  return alloc ? Math.max(0, 1 - onlineTiers(e).reduce((a, t) => a + t.sold, 0) / alloc) : 0;
};

export const myTickets = () => state.tickets;
export const liveTickets = () => state.tickets.filter((t) => !t.cancelled);
/** Tickets bought together: the buyer's own ticket first, then "+1", "+2"… */
export const ticketOrder = (a, b) => new Date(a.purchasedAt) - new Date(b.purchasedAt)
  || String(a.holder || '').localeCompare(String(b.holder || ''), 'en', { numeric: true }) || String(a.id).localeCompare(String(b.id));
export const myVouchers = () => state.vouchers;

export function loyaltyLevel(visits = state.user.lifetimeVisits) {
  const levels = state.loyalty.levels;
  let current = levels[0];
  for (const l of levels) if (visits >= l.minVisits) current = l;
  const next = levels.find((l) => l.minVisits > visits) || null;
  return { current, next };
}

export function partnersFor(placement, venueId) {
  return state.partners.filter((p) => p.active && p.placements.includes(placement) && (!venueId || !p.venueIds.length || p.venueIds.includes(venueId)));
}

/** Everything it costs to sell here (card fees plus the app's fee) against another platform's fee. */
export function feeComparison(gross, orders, appFees = 0) {
  const s = state.settings;
  const competitor = gross * (s.competitorFeePct / 100);
  const card = gross * (s.processorFeePct / 100) + orders * s.processorFeeFixed;
  const ours = card + appFees;
  return { competitor, card, app: appFees, ours, saved: competitor - ours };
}

/* ---------- Ticket codes ---------- */
// QR payload: CIE1.<code>.<check>. The check catches typos and casual tampering; the real
// security is that the database only accepts codes it issued.

function check(code) {
  let h = 2166136261;
  for (const c of `coolit:${code}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36).slice(0, 4).toUpperCase();
}
export const ticketPayload = (t) => `CIE1.${t.code}.${check(t.code)}`;
export const voucherPayload = (v) => `CIV1.${v.code}.${check(v.code)}`;

/* ---------- Accounts ---------- */

export const hasAccount = () => !!state.account && hasSession();

export function ageFrom(dob) {
  const d = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 0;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age--;
  return age;
}

/** After signing in (profile already saved in the database): remember the account and load. */
export function createAccount({ provider, name, email, uni, dob, marketing }) {
  if (!name || name.trim().length < 2) throw new Error('Add your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) throw new Error('Add a valid email address.');
  if (ageFrom(dob) < 18) throw new Error('You need to be 18 or over to use Cool It Events.');
  state.account = { provider, email: email.trim().toLowerCase(), createdAt: new Date().toISOString() };
  Object.assign(state.user, { name: name.trim(), email: email.trim().toLowerCase(), uni: uni || '', dob, marketingOptIn: !!marketing });
  state.welcomeSeen = true;
  state.needsProfile = false;
  commit();
  lastFull = 0;
  refresh();
}

/** Signed out: forget everything that belongs to the account on this device. */
export function signOut() {
  door.forgetList();
  const keep = { settings: state.settings, venues: state.venues, events: state.events, partners: state.partners, loyalty: state.loyalty, welcomeSeen: state.welcomeSeen, repRef: state.repRef, linkDays: state.linkDays };
  state = Object.assign(emptyState(), keep, { loaded: true });
  commit();
}

export function markWelcomeSeen() {
  if (!state.welcomeSeen) { state.welcomeSeen = true; commit(); }
}

export async function updateUser(patch) {
  await write(() => db(`profiles?id=eq.${state.user.id}`, {
    method: 'PATCH',
    body: { full_name: patch.name ?? state.user.name, university: patch.uni ?? state.user.uni },
  }));
  Object.assign(state.user, patch);
  commit();
}

export async function setNotify(on) {
  await write(() => db(`profiles?id=eq.${state.user.id}`, { method: 'PATCH', body: { notifications_on: !!on } }));
  state.user.notify = !!on;
  commit();
}

/* ---------- Staff access (from the database's staff table) ---------- */

export const currentStaff = () => (state.session.staffId ? staffById(state.session.staffId) || null : null);
/** Who can open the scanner. Bar staff can scan drink vouchers; tickets are for the door team. */
export const canScanTickets = () => ['Manager', 'Door', 'Security'].includes(currentStaff()?.role);
export const canOpenScanner = () => canScanTickets() || currentStaff()?.role === 'Bar';
/** Staff: use the one-time code from a manager to turn on staff access for this account. */
export async function claimStaffCode(code) {
  const rows = await write(() => db('rpc/claim_staff_invite', { method: 'POST', body: { p_code: String(code || '') } }));
  lastFull = 0;
  if (loading) await loading; // a load that started before the code would miss it
  await refresh();
  return rows?.[0] || null;
}
/** Managers: a one-time code for someone who signs in with an email and password. */
export const createStaffCode = (staffId) => write(() => db('rpc/create_staff_invite', { method: 'POST', body: { p_staff: staffId } }));
export const isLiveMode = () => true;
export const ownerSetupNeeded = () => false;
export const claimOwner = () => 'The owner is set in the database. Ask a manager to add you on the Staff page.';
export const logout = () => {}; // staff access ends when the account signs out

/* ---------- Buying and rewards ---------- */

/** Buy tickets (test checkout in the database until Stripe). Returns the new tickets. */
export async function purchase(eventId, tierId, qty = 1) {
  if (!hasAccount()) throw new Error('Sign in to buy tickets.');
  const rep = activeRepRef();
  let rows;
  try {
    rows = await db('rpc/test_checkout', { method: 'POST', body: { p_tier: tierId, p_quantity: qty, p_rep_code: rep?.code || null } });
  } catch (err) {
    if (err.status === 404) throw new Error('The test checkout isn’t set up in Supabase yet (supabase/migrations/0002_test_checkout.sql).');
    throw friendly(err);
  }
  const created = rows.map((r) => toTicket(r));
  state.tickets = [...created, ...state.tickets.filter((t) => !created.some((c) => c.id === t.id))];
  commit();
  refresh();
  return created;
}

export async function redeemFreeEntry(eventId) {
  const t = await write(() => db('rpc/redeem_free_entry', { method: 'POST', body: { p_event: eventId } }));
  const ticket = toTicket(t);
  state.tickets = [ticket, ...state.tickets];
  state.user.stamps -= state.loyalty.stampsForFreeEntry;
  commit();
  refresh();
  return ticket;
}

export async function redeemDrink() {
  const v = await write(() => db('rpc/redeem_drink', { method: 'POST', body: {} }));
  const voucher = { id: v.id, code: v.code, type: v.kind, label: 'Free drink', userId: 'me', createdAt: v.created_at, redeemedAt: null };
  state.vouchers = [voucher, ...state.vouchers];
  state.user.stamps -= state.loyalty.stampsForDrink;
  commit();
  refresh();
  return voucher;
}

/** Partner ad views and taps (fire and forget; nothing personal is stored). */
export function trackPartner(id, kind) {
  db('partner_events', { method: 'POST', body: { partner_id: id, kind }, headers: { Prefer: 'return=minimal' } }).catch(() => {});
}

/* ---------- Door ---------- */

/**
 * Check a scanned code with the database (which marks it used, so it can't get in twice on
 * another phone). Returns { status: 'valid'|'used'|'wrong-event'|'invalid'|'voucher', ... }.
 */
export async function scan(payload, eventId) {
  const text = String(payload || '').trim().toUpperCase();
  const parts = text.split('.');
  let code = text;
  let type = 'CIE1';
  if (parts.length === 3) {
    [type, code] = parts;
    if (check(code) !== parts[2]) return logScan({ status: 'invalid', reason: 'Code failed security check' }, eventId, code);
  }
  const time = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  let result;
  if (type === 'CIV1') {
    const r = await write(() => door.dbQuick('rpc/scan_voucher', { p_code: code }).catch((err) => { throw door.isOffline(err) ? new Error('No signal. Drink vouchers need signal to check, so try again in a moment.') : err; }));
    result = r.result === 'voucher' ? { status: 'voucher', voucher: { label: r.label || 'Free drink' }, ticket: r.holder ? { holder: r.holder, tierName: '', price: 0 } : null }
      : r.result === 'used' ? { status: 'used', reason: `Voucher already used at ${time(r.redeemed_at)}` }
        : { status: 'invalid', reason: 'Voucher not recognised' };
  } else {
    const ref = door.newRef();
    let r;
    try {
      r = await door.dbQuick('rpc/scan_ticket', { p_code: code, p_event: eventId, p_ref: ref });
      if (r.result === 'valid' || r.result === 'used') door.markUsed(code, eventId);
    } catch (err) {
      if (!door.isOffline(err)) throw friendly(err);
      r = await door.scanOffline(code, eventId, ref);
    }
    const ticket = r.holder ? { holder: r.holder, tierName: r.tier || '', price: 0 } : null;
    result = {
      valid: { status: 'valid', ticket, offline: !!r.offline },
      void: { status: 'void', ticket, reason: r.reason || 'This ticket was refunded or cancelled' },
      unknown: { status: 'unknown', reason: `Not on the guest list saved at ${r.listAt ? time(r.listAt) : ''}. They may have bought since. Check again with signal.` },
      used: { status: 'used', ticket, reason: r.scanned_at ? `Already scanned at ${time(r.scanned_at)}` : 'Already scanned' },
      'wrong-event': { status: 'wrong-event', ticket, reason: 'This ticket is for another night' },
    }[r.result] || { status: 'invalid', reason: 'Ticket not found' };
    if (result.status === 'valid') {
      const e = eventById(eventId);
      if (e) { e.checkIns++; e.arrivals[arrivalSlot(new Date())]++; }
    }
  }
  return logScan(result, eventId, code);
}

function logScan(result, eventId, code) {
  state.scanLog.unshift({ at: new Date().toISOString(), eventId, code, status: result.status, holder: result.ticket?.holder || result.voucher?.label || null });
  state.scanLog = state.scanLog.slice(0, 50);
  commit();
  return result;
}

/** Record a door sale. The database sets the price. Returns an id for Undo. */
export async function recordDoorSale(eventId) {
  const e = eventById(eventId);
  const me = currentStaff();
  if (!me) throw new Error('Sign in with your staff account first.');
  const ref = door.newRef();
  let id = null;
  try { id = await door.dbQuick('rpc/record_door_sale', { p_event: eventId, p_ref: ref }); } catch (err) {
    if (!door.isOffline(err)) throw friendly(err);
    door.queueDoorSale(eventId, ref);
  }
  if (e) { e.doorSales++; e.checkIns++; e.arrivals[arrivalSlot(new Date())]++; }
  commit();
  return { ref, offline: id == null };
}

/** Take back a door sale tapped by mistake (the person who recorded it, within 10 minutes). */
export async function undoDoorSale(ref, eventId) {
  const at = new Date().toISOString();
  const rows = door.unqueueDoorSale(ref) ? [{ sold_at: at }]
    : await write(() => db(`door_sales?ref=eq.${ref}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } }));
  if (!rows?.length) throw new Error('Couldn’t undo that sale. Door sales can only be undone within 10 minutes, by whoever recorded them.');
  const e = eventById(eventId);
  if (e) {
    e.doorSales = Math.max(0, e.doorSales - 1);
    e.checkIns = Math.max(0, e.checkIns - 1);
    const slot = arrivalSlot(new Date(rows[0].sold_at));
    e.arrivals[slot] = Math.max(0, (e.arrivals[slot] || 0) - 1);
  }
  commit();
}

export async function confirmShift(id) {
  await write(() => db('rpc/confirm_shift', { method: 'POST', body: { p_shift: id } }));
  const s = state.shifts.find((x) => x.id === id);
  if (s) s.confirmed = true;
  const r = state.teamRota?.find((x) => x.id === id);
  if (r) r.confirmed = true;
  commit();
}

/* ---------- Manager: events ---------- */

const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));

/** Create or update a night and its releases. */
export async function saveEvent(data) {
  await write(async () => {
    const row = {};
    const map = { title: 'title', tag: 'tag', description: 'description', lineup: 'lineup', venueId: 'venue_id', start: 'starts_at', end: 'ends_at', capacity: 'capacity', color: 'color', status: 'status' };
    for (const [k, col] of Object.entries(map)) if (data[k] !== undefined) row[col] = data[k];
    let id = data.id && isUuid(data.id) ? data.id : null;
    if (id) await db(`events?id=eq.${id}`, { method: 'PATCH', body: row });
    else id = (await db('events', { method: 'POST', body: row, headers: { Prefer: 'return=representation' } }))[0].id;
    if (data.tiers) {
      const existing = eventById(id)?.tiers || [];
      const keep = new Set();
      for (const [i, t] of data.tiers.entries()) {
        const tr = { name: t.name, price_pence: pence(t.price), allocation: t.door ? 0 : Number(t.allocation) || 0, position: i, door_only: !!t.door };
        if (isUuid(t.id) && existing.some((x) => x.id === t.id)) { keep.add(t.id); await db(`ticket_tiers?id=eq.${t.id}`, { method: 'PATCH', body: tr }); }
        else await db('ticket_tiers', { method: 'POST', body: { ...tr, event_id: id }, headers: { Prefer: 'return=minimal' } });
      }
      for (const t of existing) if (!keep.has(t.id)) await db(`ticket_tiers?id=eq.${t.id}`, { method: 'DELETE' });
    }
  });
  lastFull = 0;
  await refresh();
}

/** Cancel a night: its tickets stop working and everyone with one is told. */
export async function cancelEvent(id, message = '') {
  const r = await write(() => db('rpc/cancel_event', { method: 'POST', body: { p_event: id, p_message: message || null } }));
  lastFull = 0;
  await refresh();
  await deliverDue();
  return r;
}

/** Take one week of a weekly night off (only when nobody has a ticket). */
export async function skipNight(id) {
  await write(() => db('rpc/skip_night', { method: 'POST', body: { p_event: id } }));
  state.events = state.events.filter((e) => e.id !== id);
  commit();
}

/** Use this night's details for every new week from now on. */
export const saveSeriesTemplate = (id) => write(() => db('rpc/save_series_template', { method: 'POST', body: { p_event: id } }));

export async function deleteEvent(id) {
  await write(() => db(`events?id=eq.${id}`, { method: 'DELETE' }));
  state.events = state.events.filter((e) => e.id !== id);
  commit();
}

/* ---------- Manager: staff and rota ---------- */

export async function saveStaff(data) {
  const email = (data.email || '').trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email doesn’t look right.');
  if (email && state.staff.some((x) => x.id !== data.id && sameEmail(x.email, email))) throw new Error('Someone else already uses that email.');
  if (data.role === 'Manager' && !email) throw new Error('Managers need a sign-in email. That’s how they get into the dashboard.');
  const row = { name: data.name, role: data.role, email: email || null, phone: data.phone || null, hourly_rate_pence: pence(data.hourlyRate), active: data.active !== false };
  await write(() => (data.id
    ? db(`staff?id=eq.${data.id}`, { method: 'PATCH', body: row })
    : db('staff', { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } })));
  lastFull = 0;
  await refresh();
}

/** Remove someone; if they have history (scans, rep sales) they're switched off instead. */
export async function removeStaff(id) {
  await write(async () => {
    try { await db(`staff?id=eq.${id}`, { method: 'DELETE' }); }
    catch (err) {
      if (/foreign key/i.test(err.message)) await db(`staff?id=eq.${id}`, { method: 'PATCH', body: { active: false } });
      else throw err;
    }
  });
  lastFull = 0;
  await refresh();
}

export function shiftHours(s) {
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  let a = toMin(s.start), b = toMin(s.end);
  if (a < 12 * 60) a += 24 * 60;
  if (b <= a) b += 24 * 60;
  return (b - a) / 60;
}

export function shiftConflicts(shift) {
  return state.shifts.filter((s) => s.id !== shift.id && s.staffId === shift.staffId && s.eventId === shift.eventId);
}

export async function saveShift(data) {
  const row = { event_id: data.eventId, staff_id: data.staffId, role: data.role, starts: data.start, ends: data.end };
  if (data.confirmed !== undefined) row.confirmed = data.confirmed;
  await write(() => (data.id
    ? db(`shifts?id=eq.${data.id}`, { method: 'PATCH', body: row })
    : db('shifts', { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } })));
  lastFull = 0;
  await refresh();
}

export async function removeShift(id) {
  await write(() => db(`shifts?id=eq.${id}`, { method: 'DELETE' }));
  state.shifts = state.shifts.filter((s) => s.id !== id);
  commit();
}

/* ---------- Manager: partners, loyalty, settings ---------- */

export async function savePartner(data) {
  const map = { name: 'name', category: 'category', emoji: 'emoji', color: 'color', offer: 'offer', code: 'code', walkMins: 'walk_minutes', active: 'active', venueIds: 'venue_ids', placements: 'placements', details: 'details', address: 'address' };
  const row = {};
  for (const [k, col] of Object.entries(map)) if (data[k] !== undefined) row[col] = data[k];
  await write(async () => {
    let { id } = data;
    if (id) await db(`partners?id=eq.${id}`, { method: 'PATCH', body: row });
    else id = (await db('partners', { method: 'POST', body: row, headers: { Prefer: 'return=representation' } }))[0].id;
    // Fees are kept apart from the offer, because offers are public.
    if (data.weeklyFee !== undefined) await db('partner_fees?on_conflict=partner_id', { method: 'POST', body: { partner_id: id, weekly_fee_pence: pence(data.weeklyFee) }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
  });
  lastFull = 0;
  await refresh();
}

export async function removePartner(id) {
  await write(() => db(`partners?id=eq.${id}`, { method: 'DELETE' }));
  state.partners = state.partners.filter((p) => p.id !== id);
  commit();
}

export async function saveLoyalty(patch) {
  const map = { enabled: 'enabled', drinksEnabled: 'drinks_enabled', stampsForFreeEntry: 'stamps_for_free_entry', stampsForDrink: 'stamps_for_drink', levels: 'levels' };
  const row = {};
  for (const [k, col] of Object.entries(map)) if (patch[k] !== undefined) row[col] = patch[k];
  await write(() => db('loyalty_settings?id=eq.true', { method: 'PATCH', body: row }));
  Object.assign(state.loyalty, patch);
  commit();
}

export async function saveSettings(patch) {
  const row = {};
  if (patch.orgName !== undefined) row.org_name = patch.orgName;
  if (patch.city !== undefined) row.city = patch.city;
  if (patch.competitorFeePct !== undefined) row.competitor_fee_pct = patch.competitorFeePct;
  if (patch.processorFeePct !== undefined) row.processor_fee_pct = patch.processorFeePct;
  if (patch.processorFeeFixed !== undefined) row.processor_fee_fixed_pence = pence(patch.processorFeeFixed);
  await write(() => db('org_settings?id=eq.true', { method: 'PATCH', body: row }));
  Object.assign(state.settings, patch);
  commit();
}

/* ---------- Reps ---------- */

const RS = () => state.repSettings;
const CODE_RE = /^[A-Z0-9]{3,12}$/;

export const repFor = (staffId) => state.reps.find((r) => r.staffId === staffId) || null;
export const repByCode = (code) => state.reps.find((r) => r.code === String(code || '').trim().toUpperCase()) || null;
export const myRep = () => { const st = currentStaff(); const rep = st && repFor(st.id); return rep && rep.active ? rep : null; };
export const repRate = (rep) => rep?.rate || { type: RS().type, value: RS().value };

export function commissionFor(rate, price, qty) {
  const gross = price * qty;
  const c = rate.type === 'percent' ? gross * rate.value / 100 : rate.value * qty;
  return Math.round(Math.max(0, Math.min(c, gross)) * 100) / 100;
}

export function suggestRepCode(name) {
  const b = String(name || '').split(' ')[0].toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'REP';
  let code = b.length >= 3 ? b : `${b}REP`;
  for (let n = 2; repByCode(code); n++) code = `${b}${n}`;
  return code;
}

export async function saveRep({ staffId, code, active = true, rate = null }) {
  const clean = String(code || '').trim().toUpperCase();
  if (!staffById(staffId)) throw new Error('Pick a staff member.');
  if (!CODE_RE.test(clean)) throw new Error('Codes are 3–12 letters or numbers, e.g. MEGAN.');
  const clash = repByCode(clean);
  if (clash && clash.staffId !== staffId) throw new Error('Another rep already uses that code.');
  if (rate && rate.type === 'percent' && rate.value > 50) throw new Error('Commission can’t be more than 50% of the ticket price.');
  if (rate && !(rate.value >= 0)) throw new Error('Commission can’t be negative.');
  await write(() => db('reps?on_conflict=staff_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: { staff_id: staffId, code: clean, active: !!active, commission_type: rate ? rate.type : null, commission_value: rate ? rate.value : null },
  }));
  lastFull = 0;
  await refresh();
}

export async function removeRep(staffId) {
  await write(() => db(`reps?staff_id=eq.${staffId}`, { method: 'DELETE' }));
  state.reps = state.reps.filter((r) => r.staffId !== staffId);
  commit();
}

export async function saveRepSettings(patch) {
  if (patch.type === 'percent' && patch.value > 50) throw new Error('Commission can’t be more than 50% of the ticket price.');
  if (patch.value != null && !(patch.value >= 0)) throw new Error('Commission can’t be negative.');
  const row = {};
  if (patch.enabled !== undefined) row.enabled = patch.enabled;
  if (patch.type !== undefined) row.commission_type = patch.type;
  if (patch.value !== undefined) row.commission_value = patch.value;
  if (patch.linkDays !== undefined) row.link_days = patch.linkDays;
  if (patch.onlyCheckedIn !== undefined) row.only_checked_in = patch.onlyCheckedIn;
  await write(() => db('rep_settings?id=eq.true', { method: 'PATCH', body: row }));
  Object.assign(state.repSettings, patch);
  commit();
}

/** Someone opened a rep link: remember the code on this phone if it's a real, active rep. */
export async function setRepRef(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!CODE_RE.test(clean)) return null;
  const staffId = await db('rpc/rep_for_code', { method: 'POST', body: { p_code: clean } }).catch(() => null);
  if (!staffId) return null;
  state.repRef = { code: clean, at: new Date().toISOString() };
  commit();
  return { code: clean };
}

/** The rep who'll be credited for a purchase on this phone (the database double-checks). */
export function activeRepRef() {
  const ref = state.repRef;
  const days = state.linkDays || 0;
  if (!ref || !days) return null;
  if (Date.now() - new Date(ref.at).getTime() > days * 86400000) return null;
  return { code: ref.code };
}

export const earnedOf = (sale) => (RS().onlyCheckedIn ? Math.round(sale.commission * (Math.min(sale.checkedIn || 0, sale.qty) / sale.qty) * 100) / 100 : sale.commission);

/**
 * A rep's totals (or everyone's), added up in the database from every sale, so they stay right
 * however many there are. days can be 7, 28 or null for all time.
 */
export function repStats(staffId = null, days = null) {
  const rows = staffId ? [state.repTotals[staffId] || {}] : Object.values(state.repTotals);
  const add = (label, field) => rows.reduce((a, r) => a + (Number(r[label]?.[field]) || 0), 0);
  const label = days ? String(days) : 'all';
  return {
    orders: add(label, 'orders'), tickets: add(label, 'tickets'), gross: pounds(add(label, 'gross')), earned: pounds(add(label, 'earned')),
    earnedAll: pounds(add('all', 'earned')), paid: pounds(rows.reduce((a, r) => a + (Number(r.paid) || 0), 0)),
    // Per person, so someone paid slightly too much doesn't hide what another rep is owed.
    owed: pounds(rows.reduce((a, r) => a + Math.max(0, (Number(r.all?.earned) || 0) - (Number(r.paid) || 0)), 0)),
  };
}

export async function payRep(staffId, amount, note = '') {
  const value = Math.round(Number(amount) * 100) / 100;
  if (!(value > 0)) throw new Error('Enter an amount to pay.');
  await write(() => db('rep_payouts', { method: 'POST', body: { staff_id: staffId, amount_pence: pence(value), note: note || null, recorded_by: currentStaff()?.id || null }, headers: { Prefer: 'return=minimal' } }));
  lastFull = 0;
  await refresh();
}

/* ---------- Notifications ---------- */

const N = () => state.notifications;

/** Audience keys: 'all', 'event:<id>', 'nearFree', 'staff', 'shift:<eventId>', 'user:<id>'. */
export function audienceSize(key) {
  if (key === 'all') return N().optedIn;
  if (key === 'staff') return state.staff.filter((s) => s.active).length;
  if (key === 'nearFree') return state.nearFree || 0;
  if (key.startsWith('user:') || key === 'me') return 1;
  const [kind, id] = key.split(':');
  if (kind === 'event') return state.ticketHolders?.[id] || 0;
  if (kind === 'shift') return state.shifts.filter((s) => s.eventId === id).length;
  return 0;
}

export function audienceLabel(key) {
  if (key === 'all') return 'Everyone with notifications on';
  if (key === 'nearFree') return 'Customers close to free entry';
  if (key === 'staff') return 'All staff';
  if (key.startsWith('user:') || key === 'me') return 'Individual customer';
  const [kind, id] = key.split(':');
  const e = eventById(id);
  if (kind === 'event') return `Ticket holders · ${e ? `${e.title} (${relDay(e.start)})` : 'past night'}`;
  if (kind === 'shift') return `Staff on shift · ${e ? e.title : 'past night'}`;
  if (kind === 'cancelled') return `Ticket holders · ${e ? `${e.title} (${relDay(e.start)})` : 'cancelled night'}`;
  return key;
}

/** Whether the signed-in person is in this audience. */
function includesMe(key) {
  const [kind, id] = String(key).split(':');
  if (kind === 'staff') return state.session.role !== 'customer';
  if (kind === 'shift') return state.shifts.some((s) => s.eventId === id && s.staffId === state.session.staffId);
  if (kind === 'user') return id === state.user.id;
  if (kind === 'cancelled') return state.tickets.some((t) => t.eventId === id); // always tell people their night is off
  if (!state.user.notify) return false;
  if (kind === 'all') return true;
  if (kind === 'event') return liveTickets().some((t) => t.eventId === id);
  if (kind === 'nearFree') return state.user.stamps >= state.loyalty.stampsForFreeEntry - 2;
  return false;
}

const deliverHooks = new Set();
/** Called with each notification as it goes out (used to push to phones). */
export const onDeliver = (fn) => { deliverHooks.add(fn); return () => deliverHooks.delete(fn); };
const runHooks = (n) => deliverHooks.forEach((fn) => { try { fn(n); } catch (err) { console.warn(err); } });

const toNote = (r) => ({ id: r.id, title: r.title, body: r.body, url: r.url, audience: r.audience, audienceLabel: audienceLabel(r.audience), recipients: r.recipients || 0, status: r.status, createdAt: r.created_at, sendAt: r.send_at, sentAt: r.sent_at, auto: r.automation, tag: r.auto_key || r.id, opens: 0, push: null });

/** Managers: send now, or schedule if sendAt is in the future. */
export async function sendNotification(data) {
  const title = String(data.title || '').trim();
  const body = String(data.body || '').trim();
  if (!title || !body) throw new Error('Add a title and a message.');
  const later = data.sendAt && new Date(data.sendAt).getTime() > Date.now() + 1000;
  if (data.sendAt && new Date(data.sendAt).getTime() < Date.now() - 60000) throw new Error('Pick a time in the future.');
  const audience = data.audience || 'all';
  const rows = await write(() => db('notifications', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: {
      title, body, url: data.url || '/', audience, status: later ? 'scheduled' : 'sent',
      send_at: later ? new Date(data.sendAt).toISOString() : new Date().toISOString(), sent_at: later ? null : new Date().toISOString(),
      recipients: audienceSize(audience), created_by: currentStaff()?.id || null,
    },
  }));
  const n = toNote(rows[0]);
  N().sent.unshift(n);
  commit();
  if (!later) runHooks(n);
  lastFull = 0;
  refresh();
  return n;
}

export async function cancelNotification(id) {
  await write(() => db(`notifications?id=eq.${id}`, { method: 'PATCH', body: { status: 'cancelled' } }));
  const n = N().sent.find((x) => x.id === id);
  if (n) n.status = 'cancelled';
  commit();
}

export const opensOf = (n) => n.opens || 0;

/** Phones that will get a lock-screen alert for this audience (managers only). Null if unknown. */
export async function pushPhonesFor(audience) {
  try { return Number(await db('rpc/push_target_count', { method: 'POST', body: { p_audience: audience } })) || 0; } catch { return null; }
}

export async function saveAutomations(patch) {
  const next = { ...N().automations, ...patch };
  await write(() => db('org_settings?id=eq.true', { method: 'PATCH', body: { notification_automations: next } }));
  N().automations = next;
  commit();
}

/** Push results for a notification (shown in the history). */
export function setPushResult(id, result) {
  const n = N().sent.find((x) => x.id === id);
  if (n) { n.push = result; commit(); }
  if (!result.error && !result.saved) db(`notifications?id=eq.${id}`, { method: 'PATCH', body: { push_sent: result.sent || 0, push_failed: result.failed || 0 } }).catch(() => {});
}

export async function openInboxItem(id) {
  const item = state.inbox.find((x) => x.id === id);
  if (!item) return null;
  if (!item.read) {
    item.read = true;
    commit();
    db('notification_opens', { method: 'POST', body: { notification_id: item.nid, user_id: state.user.id }, headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } }).catch(() => {});
  }
  return item;
}

export function markAllRead() {
  const unread = state.inbox.filter((x) => !x.read);
  unread.forEach((x) => { x.read = true; });
  commit();
  if (unread.length) {
    db('notification_opens', { method: 'POST', body: unread.map((x) => ({ notification_id: x.nid, user_id: state.user.id })), headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } }).catch(() => {});
  }
}

/** A push arrived: reload the inbox from the database. */
export function receiveRemote() { refresh(); return []; }

/** What the push server needs to know about this device to target it. */
export function pushTags() {
  return {
    notify: !!state.user.notify,
    events: [...new Set(liveTickets().map((t) => t.eventId))],
    nearFree: state.user.stamps >= state.loyalty.stampsForFreeEntry - 2,
    staff: state.session.role !== 'customer',
    shifts: state.session.staffId ? state.shifts.filter((x) => x.staffId === state.session.staffId).map((x) => x.eventId) : [],
  };
}

/**
 * Send scheduled and automatic notifications that are due. The database does this by itself every
 * minute; a manager's open app asks too, as a backup. Nothing is ever sent twice.
 */
export async function deliverDue() {
  if (state.session.role !== 'manager' || !hasSession()) return;
  try {
    const waiting = await db('rpc/run_due_notifications', { method: 'POST', body: {} });
    if (waiting) { runHooks(null); lastFull = 0; refresh(); }
  } catch (err) { console.warn('Notifications', err); }
}
