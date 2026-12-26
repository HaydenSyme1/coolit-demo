// Door scanner for staff: camera QR scanning, manual entry, door sales and the scan log.
// (Shifts live on their own Rota page, #/rota.)
import { html, icon, bindActions, toast, vibrate, fmtTime, relDay, money, count } from '../ui.js';
import * as store from '../store.js';
import * as door from '../door.js';
import { startScanner, decodeImageFile, cameraHelp } from '../qr.js';

const RESULT = {
  valid: { cls: 'ok', ico: 'check', title: 'Valid ticket' },
  voucher: { cls: 'ok', ico: 'drink', title: 'Voucher accepted' },
  used: { cls: 'warn', ico: 'alert', title: 'Already used' },
  'wrong-event': { cls: 'warn', ico: 'alert', title: 'Wrong night' },
  invalid: { cls: 'bad', ico: 'close', title: 'Invalid' },
  void: { cls: 'bad', ico: 'close', title: 'Cancelled ticket' },
  unknown: { cls: 'warn', ico: 'alert', title: 'Not on the saved list' },
};

// Opens the phone's own camera to take a photo of the QR. Works even when live video can't.
const photoButton = () => html`<label class="btn btn-glass vf-photo">${icon('camera', 18)}Scan from a photo
  <input type="file" accept="image/*" capture="environment" data-change="photo" hidden></label>`;

export default function scanner(root, ctx) {
  const events = store.upcomingEvents();
  let eventId = events[0]?.id;
  let tab = 'scan';
  let stopCam = null;
  let resultTimer = null;
  const isManager = store.getState().session.role === 'manager';
  const ticketsToo = store.canScanTickets(); // bar staff only scan drink vouchers

  root.innerHTML = String(html`
    <div class="scanner">
      <header class="scan-top glass">
        <a href="${isManager ? '#/admin' : '#/profile'}" class="icon-btn" aria-label="Back">${icon('chevronLeft', 18)}</a>
        <select class="input scan-event" data-change="event" aria-label="Event">
          ${events.map((e) => html`<option value="${e.id}">${e.title} · ${relDay(e.start)}</option>`)}
        </select>
        <div class="scan-count" id="scan-count"></div>
      </header>

      <p class="scan-net" id="scan-net" role="status" hidden></p>

      <div class="scan-tabs segmented">
        <button data-action="tab" data-tab="scan" class="active">Scan</button>
        <button data-action="tab" data-tab="log">Recent</button>
      </div>

      <section class="scan-pane" data-pane="scan">
        <div class="viewfinder">
          <video id="cam" muted playsinline></video>
          <div class="vf-frame"><i></i><i></i><i></i><i></i></div>
          <div class="vf-idle" id="vf-idle">
            ${icon('scan', 40)}
            <p id="vf-msg">${ticketsToo ? 'Point the camera at a ticket QR code' : 'Point the camera at a drink voucher'}</p>
            <button class="btn btn-primary" data-action="camera">${icon('bolt', 18)}Start camera</button>
            ${photoButton()}
          </div>
          <div class="vf-idle vf-error" id="vf-error" hidden>
            ${icon('alert', 36)}
            <h3 id="vf-err-title"></h3>
            <p id="vf-err-text"></p>
            <button class="btn btn-primary" data-action="camera">Try again</button>
            ${photoButton()}
          </div>
          <button class="vf-tap" id="vf-tap" data-action="resumeCam" hidden>${icon('bolt', 22)}<span>Tap to start the camera</span></button>
          <div class="scan-result" id="scan-result" aria-live="assertive"></div>
        </div>

        <form class="manual glass-lite" data-form="manual" autocomplete="off">
          ${icon('keyboard', 18, 'faint')}
          <input class="manual-input" name="code" placeholder="Type ticket code" maxlength="40" autocapitalize="characters" spellcheck="false" aria-label="Ticket code">
          <button class="btn btn-glass btn-sm">Check</button>
        </form>

        ${ticketsToo ? html`<div class="scan-actions">
          <button class="btn btn-glass" data-action="door">${icon('pound', 18)}Record a door sale</button>
        </div>` : ''}
      </section>

      <section class="scan-pane" data-pane="log" hidden><div id="scan-log"></div></section>
    </div>`);

  const $ = (sel) => root.querySelector(sel);

  // Tells staff when they're working without signal, and how many scans are still to send.
  let offline = false;
  const updateNet = () => {
    const el = $('#scan-net');
    if (!el || !ticketsToo) return;
    const n = door.waiting();
    const info = door.listInfo(eventId);
    const saved = info ? `Checking against the guest list saved at ${fmtTime(info.at)}` : 'The guest list isn’t on this phone yet';
    el.hidden = !offline && !n;
    el.textContent = offline ? `No signal. ${saved}.${n ? ` ${n} to send.` : ''}` : n ? `Sending ${n} saved ${n === 1 ? 'scan' : 'scans'}…` : '';
  };

  const updateStats = () => {
    const e = store.eventById(eventId);
    if (!e) { $('#scan-count').innerHTML = ''; return; }
    const sold = store.soldCount(e) + e.doorSales;
    updateNet();
    $('#scan-count').innerHTML = String(html`<b class="tabnum">${count(e.checkIns)}</b><small>of ${count(sold)} in</small>`);
  };

  const updateLog = () => {
    const log = store.getState().scanLog.filter((l) => l.eventId === eventId).slice(0, 30);
    $('#scan-log').innerHTML = String(log.length
      ? html`<div class="list glass">${log.map((l) => {
        const r = RESULT[l.status] || RESULT.invalid;
        return html`<div class="row"><span class="log-dot ${r.cls}">${icon(r.ico, 14)}</span><div class="row-main"><b>${l.holder || l.code}</b><small>${r.title} · ${l.code}</small></div><span class="faint tabnum">${fmtTime(l.at)}</span></div>`;
      })}</div>`
      : html`<p class="muted center" style="padding:2rem">No scans yet for this night.</p>`);
  };

  const showResult = (res) => {
    const r = RESULT[res.status] || RESULT.invalid;
    const t = res.ticket;
    const box = $('#scan-result');
    box.className = `scan-result show ${r.cls}`;
    box.innerHTML = String(html`
      <div class="sr-ico">${icon(r.ico, 44)}</div>
      <h2>${r.title}</h2>
      ${t ? html`<p class="sr-name">${t.holder}</p><p>${t.tierName}${t.price ? ` · ${money(t.price)}` : ''}</p>` : ''}
      ${res.voucher ? html`<p class="sr-name">${res.voucher.label}</p>` : ''}
      ${res.reason ? html`<p>${res.reason}</p>` : ''}
      ${r.cls === 'ok' && !res.voucher ? html`<p class="sr-sub">${/ \+\d+$/.test(t?.holder || '') ? 'Guest of the buyer. Check their ID for age.' : 'Check ID matches name'}</p>` : ''}
      ${res.offline ? html`<p class="sr-sub">Saved on this phone, no signal</p>` : ''}`);
    vibrate(r.cls === 'ok' ? 80 : [120, 60, 120]);
    clearTimeout(resultTimer);
    resultTimer = setTimeout(() => box.classList.remove('show'), r.cls === 'ok' ? 1800 : 3200);
  };

  const showChecking = () => {
    clearTimeout(resultTimer);
    const box = $('#scan-result');
    box.className = 'scan-result show wait';
    box.innerHTML = String(html`<span class="spinner"></span><h2>Checking…</h2>`);
  };

  let checking = false;
  const handleCode = async (text) => {
    if (!eventId) { toast('No event selected', 'error'); return; }
    if (checking) return;
    checking = true;
    showChecking();
    try {
      // Checked by the database, so the same ticket can't get in twice on two phones. Without
      // signal it's checked against the guest list saved on this phone.
      const res = await store.scan(text, eventId);
      if (['valid', 'used', 'unknown', 'void'].includes(res.status)) offline = !!res.offline || res.status === 'unknown' || (offline && res.status !== 'valid');
      showResult(res);
      updateNet();
    } catch (err) {
      $('#scan-result').classList.remove('show');
      toast(err.message, 'error', 6000);
    } finally {
      checking = false;
    }
  };

  const camIdle = (message) => {
    if (stopCam) { stopCam(); stopCam = null; }
    root.querySelector('.viewfinder').classList.remove('live');
    $('#vf-tap').hidden = true;
    $('#vf-error').hidden = true;
    $('#vf-idle').hidden = false;
    $('#vf-msg').textContent = message || 'Point the camera at a ticket QR code';
  };

  const camError = (err) => {
    camIdle();
    const help = cameraHelp(err);
    $('#vf-idle').hidden = true;
    $('#vf-error').hidden = false;
    $('#vf-err-title').textContent = help.title;
    $('#vf-err-text').textContent = help.text;
    console.warn('Camera error', err);
  };

  let starting = false;
  const startCamera = async () => {
    if (starting) return;
    starting = true;
    try {
      const cam = await startScanner($('#cam'), (text) => { if (checking) return false; handleCode(text); return true; }, { onEnded: () => camIdle('Camera paused. Tap Start camera to carry on scanning.') });
      stopCam = cam.stop;
      $('#vf-idle').hidden = true;
      $('#vf-error').hidden = true;
      root.querySelector('.viewfinder').classList.add('live');
      $('#vf-tap').hidden = !cam.needsTap;
      resumeCam = cam.resume;
    } catch (err) {
      camError(err);
    } finally {
      starting = false;
    }
  };
  let resumeCam = null;

  const scanPhoto = async (input) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const text = await decodeImageFile(file);
      if (text) handleCode(text);
      else toast('No QR code found in that photo. Try again closer, with the code filling the frame.', 'error', 4000);
    } catch (err) {
      toast(err.message || 'Couldn’t read that photo', 'error');
    }
  };

  // Coming back to the app after it was in the background: iOS has turned the camera off.
  const onVisible = () => {
    if (document.visibilityState === 'visible' && stopCam && !$('#cam').srcObject) camIdle('Camera paused. Tap Start camera to carry on scanning.');
  };
  document.addEventListener('visibilitychange', onVisible);

  const refresh = () => { updateStats(); updateLog(); };
  refresh();
  ctx.onChange(refresh);

  // Keep the guest list on this phone up to date, and send any scans saved without signal.
  let keepingUp = false;
  const keepUp = async () => {
    if (!ticketsToo || keepingUp) return; // one at a time, so a problem is only reported once
    keepingUp = true;
    try {
      const { sent, problems } = await door.sync();
      if (eventId) await door.downloadList(eventId);
      offline = false;
      if (sent) store.refresh();
      if (problems.length) {
        toast(`${problems.length} ${problems.length === 1 ? 'person was' : 'people were'} let in without signal on a ticket that had already been used or cancelled: ${problems.map((p) => p.holder || 'door sale').join(', ')}.`, 'error', 12000);
      }
    } catch (err) { if (door.isOffline(err)) offline = true; } finally { keepingUp = false; }
    if (root.querySelector('#scan-net')) updateNet();
  };
  keepUp();
  const keepUpTimer = setInterval(keepUp, 20000);
  window.addEventListener('online', keepUp);
  const offDoor = door.onDoorChange(updateNet);

  const unbind = bindActions(root, {
    camera: startCamera,
    resumeCam: async () => {
      try { await resumeCam?.(); $('#vf-tap').hidden = true; } catch (err) { camError(err); }
    },
    photo: (el) => scanPhoto(el),
    event: (el) => { eventId = el.value; refresh(); keepUp(); },
    tab: (el) => {
      tab = el.dataset.tab;
      root.querySelectorAll('[data-action="tab"]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
      root.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
    },
    manual: (data, form) => {
      if (!data.code.trim()) return;
      handleCode(data.code);
      form.reset();
    },
    door: async () => {
      const e = store.eventById(eventId);
      if (!e) return;
      const forEvent = eventId;
      try {
        const sale = await store.recordDoorSale(forEvent);
        if (sale.offline) offline = true;
        updateNet();
        // Tapped by mistake? Undo is on the message for a few seconds.
        toast(`Door sale recorded · ${money(store.doorTier(e)?.price || 0)}${sale.offline ? ' · saved, no signal' : ''}`, 'info', 6000, {
          label: 'Undo',
          run: async () => {
            try { await store.undoDoorSale(sale.ref, forEvent); toast('Door sale removed'); } catch (err) { toast(err.message, 'error', 5000); }
          },
        });
      } catch (err) { toast(err.message, 'error'); }
    },
  });

  return () => {
    unbind();
    clearTimeout(resultTimer);
    clearInterval(keepUpTimer);
    window.removeEventListener('online', keepUp);
    offDoor();
    document.removeEventListener('visibilitychange', onVisible);
    if (stopCam) stopCam();
  };
}
