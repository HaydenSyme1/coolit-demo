// Loyalty: stamp card, membership level and rewards to redeem.
import { html, icon, bindActions, openSheet, toast, relDay, fmtTime, emptyState } from '../../ui.js';
import * as store from '../../store.js';

export default function rewards(root, ctx) {
  const render = () => {
    const s = store.getState();
    const L = s.loyalty;
    if (!L.enabled) {
      root.innerHTML = String(html`<h1 class="h1 page-title">Rewards</h1>${emptyState('gift', 'Rewards are coming soon', 'Our loyalty scheme is being set up. Keep an eye out!')}`);
      return;
    }
    const u = s.user;
    const target = L.stampsForFreeEntry;
    const filled = Math.min(u.stamps, target);
    const { current, next } = store.loyaltyLevel();
    const toNext = next ? next.minVisits - u.lifetimeVisits : 0;
    const levelPct = next ? (u.lifetimeVisits - current.minVisits) / (next.minVisits - current.minVisits) : 1;

    root.innerHTML = String(html`
      <h1 class="h1 page-title">Rewards</h1>

      <section class="card glass pad-lg stamp-card sheen">
        <div class="glow" style="--glow:radial-gradient(100% 80% at 100% 0%, rgba(191,90,242,.35), transparent 60%)"></div>
        <div class="sc-head">
          <div><span class="eyebrow">Stamp card</span><h2 class="h2">${u.stamps} stamp${u.stamps === 1 ? '' : 's'}</h2></div>
          <span class="badge tint" style="--c:var(--purple)">${icon('star', 12)}${current.name}</span>
        </div>
        <div class="stamps" style="--n:${target}">
          ${Array.from({ length: target }, (_, i) => html`<div class="stamp ${i < filled ? 'on' : ''}">${i < filled ? icon('check', 20) : i === target - 1 ? icon('gift', 18) : html`<span>${i + 1}</span>`}</div>`)}
        </div>
        <p class="muted">${u.stamps >= target ? 'You can redeem free entry now 🎉' : `${target - filled} more night${target - filled === 1 ? '' : 's'} until free entry. You get a stamp each time your ticket is scanned on the door.`}</p>
      </section>

      <div class="section-head"><h2 class="eyebrow">Your rewards</h2></div>
      <div class="reward-list">
        <div class="reward glass">
          <div class="reward-ico" style="--c:var(--blue)">${icon('ticket', 22)}</div>
          <div class="row-main"><b>Free entry</b><small>Any Cool It night · ${target} stamps</small></div>
          <button class="btn btn-primary btn-sm" data-action="entry" ${u.stamps < target ? 'disabled' : ''}>Redeem</button>
        </div>
        <div class="reward glass ${L.drinksEnabled ? '' : 'locked'}">
          <div class="reward-ico" style="--c:var(--teal)">${icon('drink', 22)}</div>
          <div class="row-main"><b>Free drink</b><small>${L.drinksEnabled ? `At the bar · ${L.stampsForDrink} stamps` : 'Coming soon to partner bars'}</small></div>
          ${L.drinksEnabled
            ? html`<button class="btn btn-primary btn-sm" data-action="drink" ${u.stamps < L.stampsForDrink ? 'disabled' : ''}>Redeem</button>`
            : html`<span class="badge">${icon('lock', 11)}Soon</span>`}
        </div>
      </div>

      <div class="section-head"><h2 class="eyebrow">Membership</h2></div>
      <div class="card glass">
        <div class="level-head">
          <div><b>${current.name}</b><small class="muted"> · ${u.lifetimeVisits} nights out</small></div>
          ${next ? html`<small class="muted">${toNext} to ${next.name}</small>` : html`<small class="muted">Top level</small>`}
        </div>
        <div class="progress blue"><i style="width:${Math.max(3, levelPct * 100)}%"></i></div>
        <div class="levels">
          ${L.levels.map((l) => html`<div class="level ${l === current ? 'current' : u.lifetimeVisits >= l.minVisits ? 'done' : ''}">
            <span class="level-dot">${u.lifetimeVisits >= l.minVisits ? icon('check', 12) : ''}</span>
            <div><b>${l.name}</b> <small class="faint">${l.minVisits}+ nights</small>${l.perk ? html`<p class="muted">${l.perk}</p>` : ''}</div>
          </div>`)}
        </div>
      </div>
    `);
  };

  const pickEvent = () => {
    openSheet({
      render: () => html`
        <h2 class="sheet-title">Choose a night</h2>
        <p class="muted">Your free entry ticket goes straight to your wallet.</p>
        <div class="list glass-lite" style="margin-top:1rem">
          ${store.upcomingEvents().filter((e) => store.currentTier(e)).map((e) => html`
            <button class="row tap" style="width:100%;text-align:left" data-action="choose" data-id="${e.id}">
              <span class="swatch" style="background:${e.color};width:12px;height:12px"></span>
              <div class="row-main"><b>${e.title}</b><small>${relDay(e.start)} · ${fmtTime(e.start)} · ${store.venue(e.venueId).name}</small></div>
              ${icon('chevronRight', 18, 'faint')}
            </button>`)}
        </div>`,
      handlers: {
        choose(el, e, sheet) { sheet.close(); confirmNight(el.dataset.id); },
      },
    });
  };

  // Stamps can't be given back, so check the night before spending them.
  const confirmNight = (id) => {
    const ev = store.eventById(id);
    if (!ev) return;
    const target = store.getState().loyalty.stampsForFreeEntry;
    openSheet({
      size: 'sheet-sm',
      render: () => html`
        <h2 class="sheet-title">Use free entry for ${ev.title}?</h2>
        <p class="muted">${relDay(ev.start)} · ${fmtTime(ev.start)} · ${store.venue(ev.venueId).name}</p>
        <p class="muted" style="margin-top:.6rem">This uses ${target} stamps. It can’t be moved to another night afterwards.</p>
        <div class="sheet-actions" style="display:flex;gap:.6rem;margin-top:1.2rem">
          <button class="btn btn-glass" style="flex:1" data-action="back">Pick another night</button>
          <button class="btn btn-primary" style="flex:1" data-action="yes">Use ${target} stamps</button>
        </div>`,
      handlers: {
        back(el, e, sheet) { sheet.close(); pickEvent(); },
        async yes(el, e, sheet) {
          el.disabled = true;
          try {
            const t = await store.redeemFreeEntry(id);
            sheet.close();
            toast('Free entry added to your wallet');
            ctx.navigate(`/tickets/${t.id}`);
          } catch (err) { el.disabled = false; toast(err.message, 'error'); }
        },
      },
    });
  };

  render();
  ctx.onChange(render);
  return bindActions(root, {
    entry: pickEvent,
    drink: async () => {
      try {
        const v = await store.redeemDrink();
        toast('Drink voucher added to your wallet');
        ctx.navigate(`/tickets/${v.id}`);
      } catch (err) { toast(err.message, 'error'); }
    },
  });
}
