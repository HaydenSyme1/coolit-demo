// Entry rules shown on event and ticket pages. Venues refuse entry without valid physical photo ID.
import { html, icon } from '../../ui.js';

export const ID_ACCEPTED = ['Passport', 'Driving licence (full or provisional)', 'National ID card', 'PASS card with hologram'];
export const ID_REFUSED = ['Student ID', 'Photos, screenshots or copies of ID'];

/** Full card for the ticket page. */
export function idCard() {
  return html`<section class="id-card glass-lite" aria-label="ID needed for entry">
    <div class="id-head">
      <span class="id-ico">${icon('idcard', 22)}</span>
      <div><b>Bring physical photo ID</b><small>18+ only. You'll be turned away without it, even with a ticket.</small></div>
    </div>
    <ul class="id-list">
      ${ID_ACCEPTED.map((x) => html`<li class="ok">${icon('check', 15)}${x}</li>`)}
      ${ID_REFUSED.map((x) => html`<li class="no">${icon('close', 15)}${x} not accepted</li>`)}
    </ul>
  </section>`;
}

/** One-line reminder for the event page and checkout. */
export function idLine() {
  return html`<p class="id-line">${icon('idcard', 16)}<span><b>18+ · physical photo ID required.</b> Passport, driving licence, national ID or PASS card. Student ID is not accepted.</span></p>`;
}
