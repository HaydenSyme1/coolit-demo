// Door scanning that keeps working without signal.
// While there's signal, the phone downloads the night's guest list (codes are scrambled, so the
// list can check a ticket but can't make one). If the database can't be reached, tickets are
// checked against that list, and the scans are saved on the phone and sent when signal is back.
// Without signal, two phones can't see each other's scans, so any double entry shows up on sync.
import { db, hasSession } from './auth.js';

const LIST_KEY = 'coolit.door.list.v1';
const QUEUE_KEY = 'coolit.door.queue.v1';
const ANSWER_MS = 4000; // how long to wait for the database before using the saved list

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };

let list = read(LIST_KEY, null); // { eventId, at, tickets: [[hash, name, release, scannedAt, cancelled]] }
let queue = read(QUEUE_KEY, []); // [{ kind: 'ticket' | 'door', ref, eventId, code?, holder?, at }]
let syncing = null;
const listeners = new Set();
const changed = () => listeners.forEach((fn) => fn());
export const onDoorChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export const waiting = () => queue.length;
export const waitingFor = (eventId) => queue.filter((q) => q.eventId === eventId).length;
export const listInfo = (eventId) => (list?.eventId === eventId ? { at: list.at, count: list.tickets.length } : null);

export const newRef = () => crypto.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));

async function scramble(eventId, code) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${eventId}:${code}`));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/** No answer from the database (no signal, or too slow), rather than the database saying no. */
export const isOffline = (err) => err?.status == null || err.status >= 500;

/** Call the database, but give up after a few seconds. */
export async function dbQuick(path, body) {
  const stop = new AbortController();
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => { stop.abort(); reject(new Error('No answer in time')); }, ANSWER_MS); });
  try { return await Promise.race([db(path, { method: 'POST', body, signal: stop.signal }), late]); } finally { clearTimeout(timer); }
}

/** Download the guest list for a night (kept on the phone for when there's no signal). */
export async function downloadList(eventId) {
  if (!eventId || !hasSession()) return;
  const r = await db('rpc/door_list', { method: 'POST', body: { p_event: eventId } });
  list = { eventId, at: r.at, tickets: r.tickets };
  save(LIST_KEY, list);
  changed();
}

function enqueue(item) {
  queue.push(item);
  if (!save(QUEUE_KEY, queue)) { queue.pop(); throw new Error('This phone is out of storage, so it can’t save scans without signal.'); }
  changed();
}

/** Check a ticket against the saved list. Same shape of answer as the database gives. */
export async function scanOffline(code, eventId, ref) {
  if (list?.eventId !== eventId) throw new Error('No signal, and the guest list for this night isn’t on this phone yet. Get signal once with the scanner open to download it.');
  const hash = await scramble(eventId, code);
  const row = list.tickets.find((t) => t[0] === hash);
  if (!row) return { result: 'unknown', listAt: list.at };
  const [, holder, tier, scannedAt, cancelled] = row;
  if (cancelled) return { result: 'void', holder, tier };
  if (scannedAt) return { result: 'used', holder, tier, scanned_at: scannedAt };
  const at = new Date().toISOString();
  enqueue({ kind: 'ticket', ref, eventId, code, holder, at });
  row[3] = at;
  save(LIST_KEY, list);
  return { result: 'valid', holder, tier, offline: true };
}

/** Keep the saved list in step with scans the database has accepted from this phone. */
export async function markUsed(code, eventId) {
  if (list?.eventId !== eventId) return;
  const hash = await scramble(eventId, code);
  const row = list.tickets.find((t) => t[0] === hash);
  if (row && !row[3]) { row[3] = new Date().toISOString(); save(LIST_KEY, list); }
}

export function queueDoorSale(eventId, ref) { enqueue({ kind: 'door', ref, eventId, at: new Date().toISOString() }); }

/** Take back a door sale that hasn't been sent yet. False if it has already gone. */
export function unqueueDoorSale(ref) {
  const had = queue.length;
  queue = queue.filter((q) => q.ref !== ref);
  save(QUEUE_KEY, queue);
  changed();
  return queue.length < had;
}

/**
 * Send saved scans. Each carries its own id, so sending one twice is harmless.
 * Returns { sent, problems } where problems are people let in on a ticket already used elsewhere.
 */
export function sync() {
  if (syncing) return syncing;
  if (!queue.length || !hasSession()) return Promise.resolve({ sent: 0, problems: [] });
  syncing = (async () => {
    let sent = 0;
    const problems = [];
    for (const item of [...queue]) {
      if (!queue.includes(item)) continue; // undone while sending
      try {
        if (item.kind === 'door') {
          await dbQuick('rpc/record_door_sale', { p_event: item.eventId, p_ref: item.ref, p_at: item.at });
        } else {
          const r = await dbQuick('rpc/scan_ticket', { p_code: item.code, p_event: item.eventId, p_ref: item.ref, p_at: item.at });
          if (r.result !== 'valid') problems.push({ ...item, result: r.result });
        }
      } catch (err) {
        if (isOffline(err) || err.status === 401 || err.status === 403) break; // still no signal, or needs signing in: keep them
        problems.push({ ...item, result: err.message });
      }
      queue = queue.filter((q) => q !== item);
      save(QUEUE_KEY, queue);
      sent++;
    }
    changed();
    return { sent, problems };
  })().finally(() => { syncing = null; });
  return syncing;
}

/** Signed out: forget the guest list. Unsent scans are kept until someone signs in again. */
export function forgetList() {
  list = null;
  try { localStorage.removeItem(LIST_KEY); } catch { /* ignore */ }
}
