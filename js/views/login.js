// Staff sign-in prompt and the manager access sheet. Staff access comes from the database.
import { html, icon, openSheet, toast } from '../ui.js';
import * as store from '../store.js';

/** Staff type the one-time code from their manager to turn on staff access. */
export function openStaffCode({ then = '' } = {}) {
  let error = '';
  let busy = false;
  let typed = '';
  return openSheet({
    size: 'sheet-sm',
    render: () => html`
      <h2 class="sheet-title">Enter your staff code</h2>
      <p class="muted">Your manager can make you a code on the Staff page. It works once, on the account with the email they added: <b>${store.getState().account?.email}</b>.</p>
      <form data-form="claim" autocomplete="off">
        <div class="field"><label for="sc-code">Staff code</label><input class="input" id="sc-code" name="code" value="${typed}" required maxlength="14" autocapitalize="characters" spellcheck="false" placeholder="ABCDE-FGHJK"></div>
        ${error ? html`<p class="pin-error" role="alert">${error}</p>` : ''}
        <button class="btn btn-primary btn-block btn-lg" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Turn on staff access'}</button>
      </form>`,
    handlers: {
      async claim(data, form, ev, sheet) {
        typed = data.code; busy = true; error = ''; sheet.update();
        try {
          const st = await store.claimStaffCode(data.code);
          sheet.close();
          toast(`You’re in${st?.name ? `, ${st.name.split(' ')[0]}` : ''}. Staff access is on.`);
          if (then) location.hash = `#${then}`;
        } catch (err) { busy = false; error = err.message; sheet.update(); }
      },
    },
  });
}

/** Staff sign in with their own account (door PINs are gone: the database needs to know who it is). */
export function openLogin({ then = '/scan' } = {}) {
  const signedIn = store.hasAccount();
  const email = store.getState().account?.email;
  return openSheet({
    size: 'sheet-sm',
    render: () => html`<div class="login">
      <div class="login-ico">${icon('scan', 26)}</div>
      <h2 class="sheet-title center">Staff sign in</h2>
      <p class="muted center">${signedIn
        ? html`<b>${email}</b> doesn’t have staff access yet. If your manager has added this email, enter the staff code they gave you.`
        : 'Door staff and managers sign in with their own account: the email your manager added on the Staff page.'}</p>
      ${signedIn ? html`<button class="btn btn-primary btn-lg btn-block" data-action="code" style="margin-top:1.2rem">Enter staff code</button>` : ''}
      <button class="btn ${signedIn ? 'btn-glass' : 'btn-primary btn-lg'} btn-block" data-action="signin" style="margin-top:${signedIn ? '.6rem' : '1.2rem'}">${signedIn ? 'Sign in with a different account' : 'Sign in'}</button>
    </div>`,
    handlers: {
      code: (el, e, sheet) => { sheet.close(); openStaffCode({ then }); },
      signin: async (el, e, sheet) => {
        sheet.close();
        if (signedIn) { const { signOutRemote } = await import('../auth.js'); await signOutRemote(); store.signOut(); }
        location.hash = `#/welcome?mode=signin&next=${encodeURIComponent(then)}`;
      },
    },
  });
}

/**
 * Shown when someone opens the manager dashboard without manager access.
 * Explains how to get in: sign in, do the one-time owner setup, or ask a manager.
 */
export function openManagerAccess({ then = '/admin' } = {}) {
  const s = store.getState();
  if (!store.hasAccount()) {
    return openSheet({
      size: 'sheet-sm',
      render: () => html`<div class="login">
        <div class="login-ico">${icon('chart', 26)}</div>
        <h2 class="sheet-title center">Manager dashboard</h2>
        <p class="muted center">Sign in with the account (Apple, Google or email) that’s on the team list as a manager.</p>
        <button class="btn btn-primary btn-lg btn-block" data-action="signin" style="margin-top:1.2rem">Sign in</button>
      </div>`,
      handlers: { signin: (el, e, sheet) => { sheet.close(); location.hash = `#/welcome?mode=signin&next=${encodeURIComponent(then)}`; } },
    });
  }
  return openSheet({
    size: 'sheet-sm',
    render: () => html`<div class="login">
      <div class="login-ico">${icon('lock', 26)}</div>
      <h2 class="sheet-title center">No manager access</h2>
      <p class="muted center"><b>${s.account.email}</b> doesn’t have manager access. If you’ve been added as a manager, enter the staff code you were given.</p>
      <button class="btn btn-primary btn-block" data-action="code" style="margin-top:1.2rem">Enter staff code</button>
      <button class="btn btn-glass btn-block" data-action="other" style="margin-top:.6rem">Sign in with a different account</button>
    </div>`,
    handlers: {
      code: (el, e, sheet) => { sheet.close(); openStaffCode({ then }); },
      other: async (el, e, sheet) => {
        const { signOutRemote } = await import('../auth.js');
        await signOutRemote();
        store.signOut();
        sheet.close();
        location.hash = `#/welcome?mode=signin&next=${encodeURIComponent(then)}`;
      },
    },
  });
}
